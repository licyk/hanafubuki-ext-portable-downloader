"""Supervised Hanafubuki v2 loopback HTTP backend."""

from __future__ import annotations

import hmac
import json
from contextlib import suppress

from hanafubuki_sdk import ExtensionApp, HostClient

from .app import Backend


class DownloaderApp(ExtensionApp):
    def __init__(self, backend: Backend, host: HostClient | None = None):
        super().__init__(host)
        self.backend = backend
        self.on_start(backend.activate)
        self.route("/state", "GET")(lambda _p, _h: backend.state())
        self.route("/configure")(lambda _p, _h: backend.reload_settings())
        for wire, action in {
            "catalog.packages": "packages",
            "catalog.refresh": "refresh",
            "jobs.enqueue": "enqueue",
            "jobs.cancel": "cancel",
            "jobs.pause": "pause",
            "jobs.resume": "resume",
            "jobs.retry": "retry",
            "jobs.remove": "remove",
            "jobs.clearFinished": "clearFinished",
        }.items():
            self.rpc(wire)(lambda p, _h, action=action: backend.dispatch(action, p))

    def create_server(self, port: int | None = None):
        server = super().create_server(port)
        app = self
        base = server.RequestHandlerClass

        class Handler(base):
            # Keep the existing close-delimited SSE transport and discard
            # unread bodies after rejected POSTs; SDK 0.5.4 defaults to HTTP/1.1.
            protocol_version = "HTTP/1.0"

            def authorized(self):
                auth = self.headers.get("Authorization", "")
                if app.host.host_token and hmac.compare_digest(
                    auth, f"Bearer {app.host.host_token}"
                ):
                    return True
                self._send_json(403, {"error": "forbidden"})
                return False

            def do_GET(self):
                path = self.path.split("?", 1)[0]
                if path == "/health":
                    super().do_GET()
                elif self.authorized():
                    if path == "/stream":
                        self.stream()
                    else:
                        super().do_GET()

            def do_POST(self):
                if self.authorized():
                    try:
                        length = int(self.headers.get("Content-Length", "0"))
                        if not 0 <= length <= 65536:
                            self._send_json(413, {"error": "invalid request length"})
                            return
                        super().do_POST()
                    except (ValueError, TypeError, AttributeError):
                        self._send_json(400, {"error": "invalid JSON request"})

            def stream(self):
                self.send_response(200)
                self.send_header("Content-Type", "text/event-stream; charset=utf-8")
                self.send_header("Cache-Control", "no-store")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.connection.settimeout(4)
                revision = -1
                backend = app.backend
                with suppress(OSError):
                    while not backend._closed.is_set():
                        with backend.changed:
                            changed = backend.changed.wait_for(
                                lambda revision=revision: (
                                    revision != backend.revision or backend._closed.is_set()
                                ),
                                timeout=10,
                            )
                            if backend._closed.is_set():
                                break
                            revision = backend.revision
                        event = (
                            f"data: {json.dumps(backend.state(), separators=(',', ':'))}\n\n"
                            if changed
                            else ": heartbeat\n\n"
                        )
                        self.wfile.write(event.encode("utf-8"))
                        self.wfile.flush()

        server.RequestHandlerClass = Handler
        return server

    def run(self, port: int | None = None):
        try:
            super().run(port)
        finally:
            self.backend.shutdown(self.host)
