"""The backend as the application runs it: ``backend/main.py`` over stdin and stdout.

The test plays the application: it answers the backend's host calls, and checks that
every byte on stdout is a protocol frame, through a real download, extraction (in
the child process) and registration.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import threading
import zipfile
from pathlib import Path
from typing import Any

from pykardia.hmr import GuestCommand, GuestProcess, ProcessGuest, Spawner
from pykardia.hmr.guest import CallControl, Export, GuestHost
from support import (
    TOP_DIR,
    HttpServer,
    entry,
    make_tar_gz,
    portable_files,
    portable_list,
    wait_for,
)

from scripts.package import build


class BackendProcess(Spawner):
    def __init__(self, process: subprocess.Popen[bytes]) -> None:
        self.process = process

    def spawn(self, command: GuestCommand) -> GuestProcess:
        return GuestProcess.from_child(self.process)


class Application(GuestHost):
    """A real Kardia host serving the application's extension methods."""

    def __init__(self, process: subprocess.Popen[bytes], answers: dict[str, Any]) -> None:
        super().__init__(None, None)
        self.answers = answers
        self.requests: list[tuple[str, Any]] = []
        self.lock = threading.Lock()
        self.guest = ProcessGuest(
            GuestCommand(""), BackendProcess(process), timeout=15
        ).instantiate(self)

    def provide(self, key: str, value: Any) -> None:
        assert key == "extension"

    async def invoke_async(self, key: str, method: str, args: Any) -> Any:
        assert key == "hanafubuki.host"
        if method == "$notify":
            method, args = args["method"], args["params"]
        with self.lock:
            self.requests.append((method, args))
        return {"result": self.answers.get(method, {})}

    def call(self, method: str, params: Any = None) -> Any:
        payload = {"key": "extension", "method": method, "args": params or {}}
        reply = json.loads(
            self.guest.call(Export.CALL, json.dumps(payload).encode(), CallControl())
        )
        assert "result" in reply, reply
        return reply["result"]

    def pushed(self) -> list[Any]:
        return [params["state"] for params in self.requested("ui.emit")]

    def requested(self, method: str) -> list[Any]:
        with self.lock:
            return [params for name, params in self.requests if name == method]


def test_the_backend_speaks_the_protocol_through_a_whole_job(
    tmp_path: Path, http_server: HttpServer
) -> None:
    filename = "comfyui_cuda-licyk-linux-20261109-nightly.tar.gz"
    url = http_server.serve(f"/files/{filename}", make_tar_gz(portable_files()))
    list_url = http_server.serve(
        "/portable_list.json",
        json.dumps(portable_list({"nightly": [entry(filename, url)]})).encode(),
    )
    data_dir, folder = tmp_path / "data", tmp_path / "packages"
    tool = "aria2" if shutil.which("aria2c") else "requests"
    env = {
        "PATH": os.environ.get("PATH", ""),
        "HOME": str(tmp_path),
        "PYTHONPATH": os.environ.get("PYTHONPATH", ""),
        "PYTHONUNBUFFERED": "1",
        "PYTHONDONTWRITEBYTECODE": "1",
        "HANAFUBUKI_EXTENSION_ID": "io.github.licyk.portable-downloader",
        "HANAFUBUKI_EXTENSION_DATA": str(data_dir),
        "PORTABLE_DOWNLOADER_LIST_URLS": list_url,
    }
    package = tmp_path / "installed"
    with zipfile.ZipFile(build(tmp_path)) as archive:
        archive.extractall(package)
    stderr = (tmp_path / "backend.log").open("wb")
    process = subprocess.Popen(
        [sys.executable, str(package / "backend" / "main.py")],
        cwd=package,
        env=env,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=stderr,
    )
    app = Application(
        process,
        {
            "host.info": {
                "version": "0.4.51",
                "protocolVersion": 2,
                "locale": "zh",
                "platform": "linux",
                "instancesDir": str(folder),
            },
            "settings.get": {"values": {"downloadTool": tool}},
            "events.subscribe": {"topics": ["settings"]},
            "instances.scan": {"attached": ["comfyui-1"], "warnings": []},
            "instances.get": {"id": "comfyui-1", "name": "ComfyUI 1"},
        },
    )
    try:
        meta = json.loads(app.guest.call(Export.META, b"", CallControl()))
        assert meta["plugin"]["provide"] == ["extension"]
        assert meta["plugin"]["inject"] == ["hanafubuki.host"]
        app.guest.call(
            Export.APPLY, b'{"config":{},"imports":{"hanafubuki.host":{}}}', CallControl()
        )
        initialized = app.call(
            "initialize",
            {
                "protocolVersion": 2,
                "extension": {"id": "io.github.licyk.portable-downloader", "version": "0.4.0"},
                "permissions": {"instances": "read", "registerInstances": True},
                "host": {"version": "0.4.51"},
                "dataDir": str(data_dir),
                "locale": "zh",
            },
        )
        assert initialized["protocolVersion"] == 2
        assert {"activate", "deactivate", "ui"} <= set(initialized["hooks"])
        app.call("activate")
        state = wait_for(
            lambda: (
                (s := app.call("ui.state", {"context": {}}))["catalog"]["status"] == "ready" and s
            )
        )
        assert state["locale"] == "zh"
        assert state["settings"]["defaultFolder"] == str(folder)

        job = app.call(
            "ui.frame.call",
            {
                "frame": "downloader",
                "method": "enqueue",
                "params": {"key": "comfyui_cuda", "filename": filename},
                "context": {},
            },
        )
        done = wait_for(
            lambda: next(
                (
                    j
                    for s in app.pushed()
                    for j in s["jobs"]
                    if j["id"] == job["id"] and j["state"] in ("done", "failed")
                ),
                None,
            ),
            timeout=60,
        )

        assert done["state"] == "done", done["error"]
        assert done["instances"] == [{"id": "comfyui-1", "name": "ComfyUI 1"}]
        assert app.requested("instances.scan") == [{"path": str(folder / TOP_DIR)}]
        assert wait_for(lambda: app.requested("ui.notify"))[-1]["message"].startswith("ComfyUI")
        app.guest.emit("event", {"topic": "settings", "data": {"values": {"channel": "stable"}}})
        wait_for(lambda: app.call("ui.state")["settings"]["channel"] == "stable")
        app.call("deactivate")
        assert app.call("shutdown") == {}
        app.guest.call(Export.DISPOSE, b"", CallControl())
        assert process.wait(timeout=10) == 0
    finally:
        app.guest.close()
        stderr.close()

    log = (tmp_path / "backend.log").read_text(encoding="utf-8", errors="replace")
    assert filename in log  # the library's own log lines went to stderr, not the protocol
