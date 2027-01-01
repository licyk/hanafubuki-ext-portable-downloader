import type { ExtensionApi } from "@hanafubuki/extension-sdk";
import type { DownloaderState } from "./contracts";

export interface Client {
  call<T>(method: string, params: unknown): Promise<T>;
  state<T>(): Promise<T>;
  ready(): void;
  onLocale(listener: (locale: string) => void): () => void;
  onLayout(listener: (box: {width: number}) => void): () => void;
  onBackend(listener: (status: {state: "active" | "inactive"; reason?: string}) => void): () => void;
  onState<T>(listener: (value: T) => void): () => void;
  navigateInstance(id: string): Promise<unknown>;
}

const RPC_METHODS = {
  packages: "catalog.packages",
  refresh: "catalog.refresh",
  enqueue: "jobs.enqueue",
  pause: "jobs.pause",
  resume: "jobs.resume",
  retry: "jobs.retry",
  cancel: "jobs.cancel",
  remove: "jobs.remove",
  clearFinished: "jobs.clearFinished",
} as const;

// Native contribution: only use the supervisor-assigned loopback backend and
// never send the host bearer to an arbitrary URL or a redirected response.
export function nativeClient(api: ExtensionApi, root: () => HTMLElement | undefined): Client {
  let stateListener: ((value: DownloaderState) => void) | undefined;
  let backendListener: Parameters<Client["onBackend"]>[0] | undefined;
  let controller: AbortController | undefined;
  const request = async (path: string, init: RequestInit = {}) => {
    const url = new URL(api.backend.url ?? "");
    if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" || !url.port || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
      throw Error("Missing local downloader service");
    const token = api.meta.host?.bridgeToken;
    if (!token) throw Error("Missing host authorization");
    return api.backend.fetch(path, { ...init, redirect: "error", credentials: "omit", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, cache: "no-store" });
  };
  async function rpc<T>(method: string, params: unknown): Promise<T> {
    if (!Object.hasOwn(RPC_METHODS, method)) throw Error("Unknown downloader action");
    const wire = RPC_METHODS[method as keyof typeof RPC_METHODS];
    const response = await request("/rpc", { method: "POST", body: JSON.stringify({method: wire, payload: params}) });
    const data = await response.json();
    if (!response.ok || data.error) throw Error(data.error || `HTTP ${response.status}`);
    const result = data.result;
    if (method === "retry" && result?.retried === false) throw Error("Retry was not accepted");
    return result;
  }
  async function stream(signal: AbortSignal) {
    while (!signal.aborted) {
      try {
        const response = await request("/stream", { signal });
        if (!response.ok || !response.body) throw Error(`HTTP ${response.status}`);
        backendListener?.({state:"active"});
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let pending = "";
        try {
          while (!signal.aborted) {
            const { value, done } = await reader.read();
            if (done) break;
            pending += value;
            for (let split; (split = pending.indexOf("\n\n")) !== -1;) {
              const event = pending.slice(0, split);
              pending = pending.slice(split + 2);
              if (!signal.aborted && event.startsWith("data: ")) stateListener?.(JSON.parse(event.slice(6)));
            }
          }
        } finally { await reader.cancel().catch(() => undefined); }
        if (!signal.aborted) backendListener?.({state:"inactive",reason:""});
      } catch (failure) {
        if (!signal.aborted) backendListener?.({state:"inactive",reason:message(failure)});
      }
      if (!signal.aborted) await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  return {
    call: rpc,
    async state<T>() {
      const response = await request("/state");
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      return await response.json() as T;
    },
    ready() {
      controller?.abort();
      controller = new AbortController();
      void stream(controller.signal);
    },
    onState<T>(listener: (value: T) => void) {
      stateListener = listener as (value: DownloaderState) => void;
      return () => { controller?.abort(); stateListener = undefined; };
    },
    onBackend(listener) {
      backendListener = listener;
      return () => { backendListener = undefined; };
    },
    onLocale(listener) {
      const notify = () => listener(document.documentElement.lang || navigator.language);
      const observer = new MutationObserver(notify);
      observer.observe(document.documentElement, { attributes:true, attributeFilter:["lang"] });
      notify();
      return () => observer.disconnect();
    },
    onLayout(listener) {
      const element = root();
      if (!element) return () => {};
      const notify = () => listener({width:element.getBoundingClientRect().width});
      const observer = new ResizeObserver(notify);
      observer.observe(element);
      notify();
      return () => observer.disconnect();
    },
    navigateInstance: id => api.router.push(`/instances/${encodeURIComponent(id)}`),
  };
}
export const message = (failure: unknown) =>
  failure instanceof Error ? failure.message : String(failure);

export function subscribe(
  client: Client,
  handlers: {
    state: (value: DownloaderState) => void;
    disconnected: (reason: string) => void;
    locale: (value: string) => void;
    compact: (value: boolean) => void;
  },
) {
  let generation = 0;
  let connected = true;
  const accept = (value: DownloaderState) => {
    generation++;
    handlers.state(value);
  };
  async function read() {
    const request = ++generation;
    try {
      const state = await client.state<DownloaderState>();
      if (request === generation) accept(state);
    } catch (error) {
      if (request === generation) handlers.disconnected(message(error));
    }
  }
  const off = [
    client.onState<DownloaderState>(accept),
    client.onLocale(handlers.locale),
    client.onLayout((box) => handlers.compact(box.width < 820)),
    client.onBackend((status) => {
      const active = status.state === "active";
      if (active === connected) return;
      connected = active;
      if (active) void read();
      else {
        generation++;
        handlers.disconnected(status.reason || "");
      }
    }),
  ];
  client.ready();
  if (connected) void read();
  return {
    read,
    close() {
      generation++;
      off.forEach((stop) => stop());
    },
  };
}
