"""Exercise the v2 HTTP entrypoint with the official SDK and a synthetic archive."""

from __future__ import annotations

import json
import os
import subprocess
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import requests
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

    bridge = ThreadingHTTPServer(("127.0.0.1", 0), Bridge)
    thread = threading.Thread(target=bridge.serve_forever, daemon=True)
    thread.start()
    import socket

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
    }
    headers = {"Authorization": f"Bearer {token}"}

    def get_state():
        try:
            return requests.get(base + "/state", headers=headers, timeout=1).json()
        except requests.RequestException:
            return {}

    def rpc(method, payload):
        r = requests.post(
            base + "/rpc", json={"method": method, "payload": payload}, headers=headers, timeout=3
        )
        r.raise_for_status()
        return r.json()["result"]

    root = Path(__file__).resolve().parent.parent
    process = subprocess.Popen([sys.executable, str(root / "backend/main.py")], env=env, cwd=root)
    try:
        wait_for(lambda: get_state().get("catalog", {}).get("status") == "ready")
        assert requests.get(base + "/state", timeout=3).status_code == 403
        assert (
            requests.post(base + "/rpc", json={"method": "jobs.enqueue"}, timeout=3).status_code
            == 403
        )
        with requests.get(base + "/stream", headers=headers, stream=True, timeout=3) as stream:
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
        bridge.shutdown()
        bridge.server_close()
