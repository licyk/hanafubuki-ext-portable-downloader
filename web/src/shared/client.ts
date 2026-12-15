import type * as Frame from "@hanafubuki/extension-sdk/frame";
import type { DownloaderState } from "./contracts";
export type Client = Pick<
  typeof Frame,
  | "call"
  | "state"
  | "ready"
  | "onLocale"
  | "onLayout"
  | "onBackend"
  | "onState"
  | "navigateInstance"
>;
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
