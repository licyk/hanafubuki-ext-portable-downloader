"""Run the downloader with the supervised SDK v2 HTTP transport."""

from __future__ import annotations

import ipaddress
import os
import sys
import urllib.request
from typing import Any
from urllib.parse import urlsplit

sys.dont_write_bytecode = True

from portable_downloader.app import Backend  # noqa: E402
from portable_downloader.catalog import LIST_URLS  # noqa: E402
from portable_downloader.server import DownloaderApp  # noqa: E402


class LoopbackProxyHandler(urllib.request.ProxyHandler):
    """Use a direct transport for the SDK's literal loopback Host Bridge."""

    def proxy_open(self, req: urllib.request.Request, proxy: str, scheme: str) -> Any:
        try:
            hostname = urlsplit(req.full_url).hostname
            if hostname is not None and ipaddress.ip_address(hostname).is_loopback:
                return None
        except ValueError:
            pass
        return super().proxy_open(req, proxy, scheme)


if __name__ == "__main__":
    # SDK HostClient uses the default urllib opener. In this supervised
    # process never forward its loopback bearer (or local catalogue) via an
    # environment/system proxy. Public mirrors still use normal proxy
    # discovery; AIO's own download tool and environment are unchanged.
    urllib.request.install_opener(urllib.request.build_opener(LoopbackProxyHandler()))
    override = os.environ.get("PORTABLE_DOWNLOADER_LIST_URLS", "")
    urls = [url for url in override.split(",") if url] or list(LIST_URLS)
    DownloaderApp(Backend(list_urls=urls)).run()
