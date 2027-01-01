"""Exercise the v2 HTTP entrypoint with the official SDK and a synthetic archive."""

from __future__ import annotations

import json
import os
import socket
import subprocess
import sys
import threading
import urllib.request
from http.server import BaseHTTPRequestHandler
from pathlib import Path

import requests
from hanafubuki_sdk import LoopbackThreadingHTTPServer
from main import LoopbackProxyHandler
from support import TOP_DIR, entry, make_tar_gz, portable_files, portable_list, wait_for


def test_backend_end_to_end(tmp_path, http_server):
    filename = "comfyui_cuda-test.tar.gz"
    url = http_server.serve(f"/files/{filename}", make_tar_gz(portable_files()))
    list_url = http_server.serve(
        "/list", json.dumps(portable_list({"nightly": [entry(filename, url)]})).encode()
    )
    folder = tmp_path / "packages"
    calls = []
    state = {"registered": False, "settings": {"downloadTool": "requests"}}
    token = "fixture-only-token"

    class Bridge(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_POST(self):
            assert self.path == "/v1/call"
            assert self.headers["Authorization"] == f"Bearer {token}"
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            method, payload = body["method"], body["payload"]
            calls.append((method, payload))
            if method == "host.info":
                result = {
                    "platform": "linux",
                    "preferences": {"locale": "zh", "instancesDir": str(folder)},
                }
            elif method == "extensions.settings.get":
                result = state["settings"]
            elif method == "instances.scan":
                assert payload == {"roots": [str(folder / TOP_DIR)]}
                state["registered"] = True
                result = {"operationId": "scan-1", "status": "running", "results": []}
            elif method == "instances.list":
                result = [
                    {
                        "instance": {
                            "id": "unrelated",
                            "name": "unrelated",
                            "installDir": str(tmp_path / "unrelated"),
                        }
                    }
                ]
                if state["registered"]:
                    result.append(
                        {
                            "instance": {
                                "id": "fixture",
                                "name": "Fixture",
                                "installDir": str(folder / TOP_DIR),
                            }
                        }
                    )
            else:
                assert method.startswith("tasks.")
                result = {}
            raw = json.dumps({"result": result}).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

    bridge = LoopbackThreadingHTTPServer(("127.0.0.1", 0), Bridge)
    thread = threading.Thread(target=bridge.serve_forever, daemon=True)
    thread.start()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    base = f"http://127.0.0.1:{port}"
    env = {
        **os.environ,
        "HANAFUBUKI_EXT_ID": "io.github.licyk.portable-downloader",
        "HANAFUBUKI_EXT_PORT": str(port),
        "HANAFUBUKI_EXT_DATA": str(tmp_path / "data"),
        "HANAFUBUKI_HOST_TOKEN": token,
        "HANAFUBUKI_HOST_URL": f"http://127.0.0.1:{bridge.server_port}",
        "PORTABLE_DOWNLOADER_LIST_URLS": list_url,
        # The synthetic archive is local; don't use the runner's public proxy.
        "NO_PROXY": "127.0.0.1,localhost,::1",
        "no_proxy": "127.0.0.1,localhost,::1",
    }
    headers = {"Authorization": f"Bearer {token}"}
    session = requests.Session()
    session.trust_env = False
    last_error = None

    def get_state():
        nonlocal last_error
        try:
            response = session.get(base + "/state", headers=headers, timeout=1)
            response.raise_for_status()
            last_error = None
            return response.json()
        except requests.RequestException as error:
            last_error = str(error)
            return {}

    def ready():
        assert process.poll() is None, f"backend exited early: {process.returncode}"
        state = get_state()
        catalogue = state.get("catalog", {})
        assert catalogue.get("status") != "failed", f"catalogue failed: {catalogue.get('error')}"
        return catalogue.get("status") == "ready"

    def rpc(method, payload):
        r = session.post(
            base + "/rpc", json={"method": method, "payload": payload}, headers=headers, timeout=3
        )
        r.raise_for_status()
        return r.json()["result"]

    root = Path(__file__).resolve().parent.parent
    output = tmp_path / "backend.log"
    with output.open("wb") as log:
        process = subprocess.Popen(
            [sys.executable, str(root / "backend/main.py")],
            env=env,
            cwd=root,
            stdout=log,
            stderr=subprocess.STDOUT,
        )
    try:
        try:
            wait_for(ready, timeout=45)
        except AssertionError as error:
            diagnostics = output.read_text(encoding="utf-8", errors="replace")
            raise AssertionError(
                f"{error}; last HTTP error={last_error}; backend log={diagnostics}"
            ) from error
        assert session.get(base + "/state", timeout=3).status_code == 403
        assert (
            session.post(base + "/rpc", json={"method": "jobs.enqueue"}, timeout=3).status_code
            == 403
        )
        with session.get(base + "/stream", headers=headers, stream=True, timeout=3) as stream:
            assert next(stream.iter_lines(chunk_size=1)).startswith(b"data: ")
        job = rpc("jobs.enqueue", {"key": "comfyui_cuda", "filename": filename})
        done = wait_for(
            lambda: next(
                (
                    j
                    for j in get_state().get("jobs", [])
                    if j["id"] == job["id"] and j["state"] in ("done", "failed")
                ),
                None,
            ),
            timeout=60,
        )
        assert done["state"] == "done", done["error"]
        assert done["instances"] == [{"id": "fixture", "name": "Fixture"}]
        assert (folder / TOP_DIR / "core/main.py").is_file()
        wait_for(lambda: any(m == "tasks.finish" and p["status"] == "completed" for m, p in calls))
        state["settings"]["channel"] = "stable"
        wait_for(lambda: get_state()["settings"]["channel"] == "stable")
    finally:
        process.terminate()
        process.wait(timeout=10)
        session.close()
        bridge.shutdown()
        bridge.server_close()


def test_only_literal_loopback_bypasses_the_normal_proxy_handler(monkeypatch):
    routed = []

    def forward(_self, req, proxy, scheme):
        routed.append(req.full_url)
        return "delegated"

    monkeypatch.setattr(urllib.request.ProxyHandler, "proxy_open", forward)
    proxy = "http://127.0.0.1:8080"
    handler = LoopbackProxyHandler({"http": proxy})
    for url in ("http://127.0.0.1:1234/v1/call", "http://[::1]:1234/v1/call"):
        assert handler.proxy_open(urllib.request.Request(url), proxy, "http") is None
    assert not routed
    for url in ("http://example.invalid/", "http://127.0.0.1.example.invalid/"):
        assert handler.proxy_open(urllib.request.Request(url), proxy, "http") == "delegated"
    assert routed == ["http://example.invalid/", "http://127.0.0.1.example.invalid/"]


def test_actual_sdk_bridge_and_local_catalogue_never_use_inherited_proxy(tmp_path, http_server):
    fixture_token = "test-only-bearer"
    calls = []
    proxy_called = threading.Event()
    list_url = http_server.serve("/list", json.dumps(portable_list({"nightly": []})).encode())

    class Bridge(BaseHTTPRequestHandler):
        def do_POST(self):
            assert self.path == "/v1/call"
            assert self.headers["Authorization"] == f"Bearer {fixture_token}"
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            method = body["method"]
            calls.append(method)
            assert method in ("host.info", "extensions.settings.get")
            result = (
                {"platform": "linux", "preferences": {"locale": "en"}}
                if method == "host.info"
                else {}
            )
            data = json.dumps({"result": result}).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

    class ProxyTrap(BaseHTTPRequestHandler):
        def do_POST(self):
            proxy_called.set()
            self.send_error(502)

        do_GET = do_POST

    bridge = LoopbackThreadingHTTPServer(("127.0.0.1", 0), Bridge)
    proxy = LoopbackThreadingHTTPServer(("127.0.0.1", 0), ProxyTrap)
    for server in (bridge, proxy):
        threading.Thread(target=server.serve_forever, daemon=True).start()
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    proxy_url = f"http://127.0.0.1:{proxy.server_port}"
    output = tmp_path / "backend-with-proxy.log"
    process = None
    try:
        root = Path(__file__).resolve().parent.parent
        with output.open("wb") as log:
            process = subprocess.Popen(
                [sys.executable, str(root / "backend/main.py")],
                cwd=root,
                stdout=log,
                stderr=subprocess.STDOUT,
                env={
                    **os.environ,
                    "HANAFUBUKI_EXT_ID": "io.github.licyk.portable-downloader",
                    "HANAFUBUKI_EXT_DATA": str(tmp_path / "data"),
                    "HANAFUBUKI_EXT_PORT": str(port),
                    "HANAFUBUKI_HOST_URL": f"http://127.0.0.1:{bridge.server_port}",
                    "HANAFUBUKI_HOST_TOKEN": fixture_token,
                    "PORTABLE_DOWNLOADER_LIST_URLS": list_url,
                    "HTTP_PROXY": proxy_url,
                    "http_proxy": proxy_url,
                    "HTTPS_PROXY": proxy_url,
                    "https_proxy": proxy_url,
                    "ALL_PROXY": proxy_url,
                    "all_proxy": proxy_url,
                    "NO_PROXY": "",
                    "no_proxy": "",
                },
            )
        with requests.Session() as session:
            session.trust_env = False

            def check():
                assert not proxy_called.is_set(), "loopback request was forwarded to proxy"
                assert process.poll() is None, output.read_text(encoding="utf-8", errors="replace")
                try:
                    response = session.get(
                        f"http://127.0.0.1:{port}/state",
                        headers={"Authorization": f"Bearer {fixture_token}"},
                        timeout=1,
                    )
                    state = response.json()
                    return state.get("catalog", {}).get("status") == "ready"
                except requests.RequestException:
                    return False

            wait_for(check, timeout=45)
            assert "host.info" in calls and "extensions.settings.get" in calls
            assert not proxy_called.is_set()
    finally:
        if process is not None and process.poll() is None:
            process.terminate()
            process.wait(timeout=10)
        for server in (bridge, proxy):
            server.shutdown()
            server.server_close()
