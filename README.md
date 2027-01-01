# Portable package downloader for Hanafubuki v2

Version **0.5.0** requires Hanafubuki **0.5.4 or newer**. It is an incompatible migration from the old stdio/frame extension. The settings keys and existing package/cache files stay unchanged.

- Native home page with separate catalogue, download options and queue history. Select ModelScope/Hugging Face, stable/nightly, view GPU hints and per-package versions, and see when the published catalogue was last refreshed.
- Select the downloader, extraction and archive retention per job without changing global defaults. Serial queue with Task Center reporting; cancel at any step, pause/resume during downloads, retry failures. Partial archives resume via the underlying downloader; existing extracted files are not overwritten. Completed records show only retained archive and extracted paths; clear history without deleting files.
- AIO extraction and 7-Zip fallback remain unchanged. After extraction, only the newly extracted directory is passed as an explicit discovery root. The v2 Host Bridge starts an asynchronous scan; the downloader checks matching instance paths, with bounded waiting and a warning when no instance is confirmed. Open navigates to the registered instance.
- Settings page keeps the existing source, channel, download tool, extraction, delete-archive and folder preferences. The Python backend receives settings from the host, runs with the host's supervised Python + AIO (`sdWebuiAllInOne: true`), and exposes a bearer-authenticated loopback HTTP RPC/SSE service; the frontend shares the native host Vue runtime. Literal loopback Host Bridge requests bypass inherited proxies to keep the bridge bearer local; public catalogue mirrors and AIO download tools retain their normal proxy behavior.
- On Windows, py7zr is installed when supported (<3.15); otherwise 7-Zip from PATH or a verified standalone 7za download handles .7z. Other extraction routes use AIO unchanged.

## Home workflow

1. Open **Portable packages** on Home. Search by package name and GPU, choose a source/channel, and select a build. On a narrow window, the card shifts focus to **Download options**.
2. Review the filename and destination. Use the directory picker or edit the path; per-job edits remain when the host settings refresh. Expand **Extraction and downloader** to select a tool and archive retention.
3. Add to queue, then leave the page if desired. Pause/resume or cancel active downloads; open History to retry the same job, inspect warnings, open registered instances or clear finished records without deleting files.

## Build and test

Install `requirements.txt`, pytest, jsonschema, ruff and the host-pinned SD WebUI All In One source (2.6.33, commit `8fd34b22dfac49aa5ca58f492baf3f9e37ecd31f` for CI). Run `npm ci` in `web/`, followed by `bun run check`, `bun run test`, `bun run build`, and `bun run test:bundle`. Run `python -m pytest tests`, `ruff check backend tests`, and `ruff format --check backend tests` at the repository root. Tests use synthetic local archives and a mock Host Bridge; they do not download real portable packages or inspect user instances.

`python scripts/package.py --out dist/release` builds the ZIP and SHA256 `latest.json`. CI validates the manifest and package; a matching `vX.Y.Z` tag triggers publishing. Source development needs the official npm SDK 0.5.4; do not generate or commit a fake lock with a local SDK path.

## 中文说明

0.5.0 版本迁移至 Hanafubuki Extension v2，需要宿主 0.5.4 或更新版本。旧版 stdio 和 iframe 不再使用；保留原设置键、下载与解压逻辑和已存在的文件。

首页提供整合包搜索、下载源、稳定/每日构建及显卡匹配提示。串行下载队列同时显示于任务中心，支持取消、下载阶段暂停与继续、失败重试。解压成功后仅扫描本次解压目录，确认已注册的实例方可跳转。宿主提供的 AIO 与托管 Python 负责下载、解压；尚未准备好的运行环境会阻止该功能，不会扫描全盘。设置页可自定义下载源、通道、工具、是否解压和删除压缩包，以及下载目录。

前端使用官方 SDK 单一原生 ESM 与宿主共享 Vue，后端使用带 Bearer 鉴权的回环 HTTP/RPC/SSE。上面的构建和测试命令使用本地合成压缩包与模拟宿主，不进行真实整合包下载。发布通过 Git tag 触发 CI，产出 ZIP 和最新版本更新源。
