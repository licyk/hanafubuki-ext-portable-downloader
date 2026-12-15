import { describe, expect, it, vi } from "vitest";
import type { Client } from "./client";
import type { DownloaderState, Job, Source } from "./contracts";
import { downloader } from "./page";

const initial: DownloaderState = {
  platform: "linux",
  locale: "zh",
  instancesDir: "/instances",
  settings: {
    source: "modelscope",
    channel: "nightly",
    downloadTool: "aria2",
    defaultFolder: "",
    autoExtract: true,
    deleteArchive: true,
  },
  gpu: { detected: true, vendors: ["nvidia"] },
  catalog: {
    status: "ready",
    updateTime: null,
    refreshedAt: null,
    fromCache: false,
    revision: 1,
    error: null,
  },
  jobs: [],
};
const packages = (source: Source, revision = 1, name = "comfyui") => {
  const entry = (filename: string) => ({
    filename,
    version: null,
    buildDate: null,
    size: null,
  });
  return {
    source,
    revision,
    platform: "linux",
    packages: [
      {
        key: name,
        displayName: name,
        description: "",
        gpu: "cuda",
        compatibility: "supported",
        nightly: [entry(source + ".zip"), entry("other.zip")],
        stable: [entry("stable.zip")],
      },
    ],
  };
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((pass) => (resolve = pass));
  return { resolve, promise };
}
function setup() {
  let accept!: (state: DownloaderState) => void;
  let first: Promise<DownloaderState> = Promise.resolve(initial);
  const handlers: Record<string, (params: any) => unknown> = {
    packages: (params) => packages(params.source),
  };
  const call = vi.fn(async (method: string, params?: unknown) =>
    handlers[method]?.(params),
  );
  const stop = vi.fn();
  const client: Client = {
    call: call as Client["call"],
    state: <T>() => first as Promise<T>,
    ready() {},
    onState(listener) {
      accept = listener as typeof accept;
      return stop;
    },
    onLocale: () => stop,
    onBackend: () => stop,
    onLayout: () => stop,
    async navigateInstance() {},
  };
  const page = downloader(client, "en");
  return {
    page,
    handlers,
    call,
    stop,
    push: (value: DownloaderState) => accept(value),
    start: async (state?: Promise<DownloaderState>) => {
      if (state) first = state;
      page.start();
      await vi.waitFor(() => expect(accept).toBeDefined());
      if (!state)
        await vi.waitFor(() => expect(page.list.view.loaded).toBe(true));
    },
  };
}
describe("portable packages", () => {
  it("subscribes first, ignores the older initial snapshot and keeps progress out of catalogue requests", async () => {
    const { page, start, push, call, stop } = setup();
    const old = deferred<DownloaderState>();
    await start(old.promise);
    push({ ...initial, catalog: { ...initial.catalog, revision: 2 } });
    old.resolve(initial);
    await vi.waitFor(() => expect(page.list.view.loaded).toBe(true));
    for (let i = 0; i < 25; i++)
      push({
        ...initial,
        catalog: { ...initial.catalog, revision: 2 },
        jobs: [{ state: "downloading", downloaded: i } as Job],
      });
    expect(page.active[0].downloaded).toBe(24);
    expect(call).toHaveBeenCalledTimes(1);
    page.close();
    expect(stop).toHaveBeenCalledTimes(4);
  });
  it("rejects late answers even after switching back to the same source", async () => {
    const { page, handlers, start } = setup();
    await start();
    const old = deferred<ReturnType<typeof packages>>();
    let read = 0;
    handlers.packages = ({ source }) =>
      ++read === 1 ? old.promise : packages(source, 1, "current");
    page.source("huggingface");
    expect(page.options.request).toBeNull();
    page.source("modelscope");
    page.source("huggingface");
    await vi.waitFor(() => expect(page.list.selected?.key).toBe("current"));
    old.resolve(packages("huggingface", 1, "obsolete"));
    await old.promise;
    expect(page.list.selected?.key).toBe("current");
  });
  it("uses a fresh file after a channel switch and keeps edited fields on settings changes", async () => {
    const { page, push, start, call } = setup();
    await start();
    expect(page.options.folder).toBe("/instances");
    page.list.view.filename = "other.zip";
    page.options.edit.defaultFolder = "/tmp/downloads";
    page.options.edit.autoExtract = false;
    page.options.edit.downloadTool = "requests";
    page.list.view.switchChannel("stable");
    push({
      ...initial,
      settings: { ...initial.settings, defaultFolder: "/elsewhere" },
    });
    await page.enqueue();
    expect(call).toHaveBeenCalledWith("enqueue", {
      key: "comfyui",
      filename: "stable.zip",
      source: "modelscope",
      channel: "stable",
      folder: "/tmp/downloads",
      autoExtract: false,
      deleteArchive: false,
      downloadTool: "requests",
    });
    expect(page.display.queueExpanded).toBe(true);
    page.list.view.query = "does-not-exist";
    expect(page.options.request).toBeNull();
  });
  it("blocks duplicate requests, keeps completed records out of the active list and retries with the original parameters", async () => {
    const { page, push, start, call } = setup();
    await start();
    const item = {
      ...page.options.request,
      id: "one",
      state: "downloading",
    } as Job;
    const failed = {
      ...item,
      id: "two",
      state: "failed",
      folder: "/other",
      downloadTool: "requests",
    } as Job;
    push({ ...initial, jobs: [failed, item] });
    expect(page.options.queued).toBe(true);
    expect(await page.enqueue()).toBe(false);
    page.remove(item);
    page.cancel(failed);
    expect(call).toHaveBeenCalledTimes(1);
    expect(page.active).toEqual([item]);
    expect(page.finished).toEqual([failed]);
    await page.retry(failed);
    expect(call).toHaveBeenCalledWith(
      "enqueue",
      expect.objectContaining({ folder: "/other", downloadTool: "requests" }),
    );
  });
  it("recovers after a failed list request without retrying on each progress event", async () => {
    const { page, handlers, start, push, call } = setup();
    await start();
    handlers.packages = () => {
      throw new Error("offline");
    };
    const revised = {
      ...initial,
      catalog: { ...initial.catalog, revision: 2 },
    };
    push(revised);
    await vi.waitFor(() => expect(page.list.view.error).toBe("offline"));
    push(revised);
    expect(call).toHaveBeenCalledTimes(2);
    expect(page.list.selected?.key).toBe("comfyui");
    expect(page.options.request).toBeNull();
    handlers.packages = () => packages("modelscope", 2, "recovered");
    await page.refresh();
    expect(page.options.request?.key).toBe("recovered");
  });
});
