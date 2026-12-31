// Native page connects to its supervised loopback backend via authenticated HTTP/SSE.
import type { ExtensionApi } from "@hanafubuki/extension-sdk";
import { computed, ref, shallowRef, watch } from "vue";
import type { Channel, DownloaderState, Package, PackagesAnswer, Source } from "./model";

export interface EnqueueOptions {
  key: string;
  filename: string;
  folder: string;
  autoExtract: boolean;
  deleteArchive: boolean;
}

export function useDownloader(api: ExtensionApi) {
  const state = shallowRef<DownloaderState | null>(null);
  const packages = shallowRef<Package[]>([]);
  const packagesLoaded = ref(false);
  const source = ref<Source>("modelscope");
  const channel = ref<Channel>("nightly");
  const error = ref<string | null>(null);
  // The application's language, which the host sends with the theme.
  const locale = ref(document.documentElement.lang || navigator.language);
  let controller: AbortController | undefined;
  let localeObserver: MutationObserver | undefined;
  const request = async (path: string, init: RequestInit = {}) => {
    const url = new URL(api.backend.url ?? "");
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw Error("Missing local downloader service");
    const token = api.meta.host?.bridgeToken;
    if (!token) throw Error("Missing host authorization");
    return api.backend.fetch(path, { ...init, redirect: "error", headers: { "Authorization": `Bearer ${token}`, "Content-Type": "application/json" }, cache: "no-store" });
  };
  async function rpc<T>(method: string, payload: unknown): Promise<T> {
    const r = await request("/rpc", { method: "POST", body: JSON.stringify({method,payload}) });
    const j = await r.json();
    if (!r.ok || j.error) throw Error(j.error || `HTTP ${r.status}`);
    return j.result;
  }
  let loaded = { source: "", revision: -1 };

  function receive(next: DownloaderState) {
    if (!state.value) {
      source.value = next.settings.source;
      channel.value = next.settings.channel;
    }
    state.value = next;
  }

  async function loadPackages() {
    const wanted = { source: source.value, revision: state.value?.catalog.revision ?? -1 };
    if (wanted.source === loaded.source && wanted.revision === loaded.revision) return;
    loaded = wanted;
    try {
      const answer = await rpc<PackagesAnswer>("catalog.packages", { source: wanted.source });
      if (answer.source !== source.value) return;
      packages.value = answer.packages;
      packagesLoaded.value = true;
      loaded.revision = answer.revision;
    } catch (failure) {
      loaded = { source: "", revision: -1 };
      error.value = message(failure);
    }
  }

  async function act<T>(method: string, params: unknown): Promise<T | undefined> {
    error.value = null;
    try {
      return await rpc<T>(method, params);
    } catch (failure) {
      error.value = message(failure);
      return undefined;
    }
  }

  function start() {
    controller?.abort();
    controller = new AbortController();
    const signal = controller.signal;
    localeObserver = new MutationObserver(() => { locale.value = document.documentElement.lang || navigator.language; });
    localeObserver.observe(document.documentElement, {attributes:true,attributeFilter:["lang"]});
    void (async () => {
      while (!signal.aborted) {
        try {
          const response = await request("/stream", { signal });
          if (!response.ok || !response.body) throw Error(`HTTP ${response.status}`);
          const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
          let pending = "";
          try { while (!signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            pending += value;
            for (let split; (split = pending.indexOf("\n\n")) !== -1;) {
              const event = pending.slice(0, split); pending = pending.slice(split+2);
              if (event.startsWith("data: ")) { receive(JSON.parse(event.slice(6))); }
            }
          }} finally { await reader.cancel().catch(() => undefined); }
        } catch (failure) { if (!signal.aborted) error.value = message(failure); }
        if (!signal.aborted) await new Promise(resolve => setTimeout(resolve, 1000));
      }
    })();
  }
  function stop() { controller?.abort(); localeObserver?.disconnect(); }

  watch(
    () => [state.value?.catalog.revision, source.value] as const,
    ([revision]) => {
      if (revision !== undefined) void loadPackages();
    },
  );

  return {
    state,
    packages,
    packagesLoaded,
    source,
    channel,
    error,
    locale,
    jobs: computed(() => state.value?.jobs ?? []),
    start,
    stop,
    refresh: () => act("catalog.refresh", {}),
    enqueue: (options: EnqueueOptions) =>
      act("jobs.enqueue", { ...options, source: source.value, channel: channel.value }),
    pause: (jobId: string) => act("jobs.pause", { jobId }),
    resume: (jobId: string) => act("jobs.resume", { jobId }),
    retry: (jobId: string) => act("jobs.retry", { jobId }),
    cancel: (jobId: string) => act("jobs.cancel", { jobId }),
    remove: (jobId: string) => act("jobs.remove", { jobId }),
    clearFinished: () => act("jobs.clearFinished", {}),
    openInstance: (instanceId: string) =>
      api.router.push(`/instances/${encodeURIComponent(instanceId)}`).catch((failure: unknown) => {
        error.value = message(failure);
      }),
  };
}

function message(failure: unknown): string {
  return failure instanceof Error ? failure.message : String(failure);
}
