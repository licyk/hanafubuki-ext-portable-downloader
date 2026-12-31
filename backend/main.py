"""Run the downloader with the supervised SDK v2 HTTP transport."""

from __future__ import annotations

import os
import sys

sys.dont_write_bytecode = True

from portable_downloader.app import Backend  # noqa: E402
from portable_downloader.catalog import LIST_URLS  # noqa: E402
from portable_downloader.server import DownloaderApp  # noqa: E402

if __name__ == "__main__":
    override = os.environ.get("PORTABLE_DOWNLOADER_LIST_URLS", "")
    urls = [url for url in override.split(",") if url] or list(LIST_URLS)
    DownloaderApp(Backend(list_urls=urls)).run()
