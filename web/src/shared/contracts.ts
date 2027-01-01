// What the backend's state and actions answer (backend/portable_downloader/app.py),
// and the page's pure logic over it.

export type Source = "modelscope" | "huggingface";
export type DownloadTool = "aria2" | "requests";
export type Channel = "nightly" | "stable";
export type Compatibility = "supported" | "unsupported" | "unknown";
export type JobState =
  | "queued"
  | "paused"
  | "downloading"
  | "extracting"
  | "registering"
  | "done"
  | "failed"
  | "cancelled";

export interface Settings {
  source: Source;
  channel: Channel;
  downloadTool: DownloadTool;
  autoExtract: boolean;
  deleteArchive: boolean;
  defaultFolder: string;
}

export interface Catalog {
  status: "loading" | "ready" | "failed";
  updateTime: string | null;
  fromCache: boolean;
  refreshedAt: string | null;
  error: string | null;
  revision: number;
}

export interface Job {
  id: string;
  key: string;
  displayName: string;
  source: Source;
  channel: Channel;
  filename: string;
  version: string | null;
  buildDate: string | null;
  folder: string;
  downloadTool: DownloadTool;
  autoExtract: boolean;
  deleteArchive: boolean;
  state: JobState;
  cancelling: boolean;
  downloaded: number;
  total: number | null;
  speed: number;
  extracted: number;
  extractTotal: number | null;
  archivePath: string | null;
  packagePath: string | null;
  instances: { id: string; name: string }[];
  warnings: string[];
  error: string | null;
}

export interface DownloaderState {
  platform: string;
  locale: string;
  instancesDir: string | null;
  settings: Settings;
  gpu: { detected: boolean; vendors: string[] };
  catalog: Catalog;
  jobs: Job[];
}

export interface Entry {
  filename: string;
  version: string | null;
  buildDate: string | null;
  size: number | null;
}

export interface Package {
  key: string;
  displayName: string;
  description: string;
  gpu: string | null;
  compatibility: Compatibility;
  stable: Entry[];
  nightly: Entry[];
}

export interface PackagesAnswer {
  source: Source;
  platform: string;
  revision: number;
  packages: Package[];
}

export type Request = Pick<
  Job,
  | "key"
  | "source"
  | "channel"
  | "filename"
  | "folder"
  | "autoExtract"
  | "deleteArchive"
  | "downloadTool"
>;
