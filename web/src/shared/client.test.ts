import { describe, expect, it, vi } from "vitest";
import type { ExtensionApi } from "@hanafubuki/extension-sdk";
import { nativeClient } from "./client";

function setup(url = "http://127.0.0.1:12345") {
  const fetch = vi.fn(async (_path: string, _init?: RequestInit) =>
    new Response(JSON.stringify({ result: { retried: true } }), { status: 200 })
  );
  const push = vi.fn(async (_path: string) => undefined);
  const api = { backend: {url, fetch}, meta: {host:{bridgeToken:"fixture"}}, router:{push} } as unknown as ExtensionApi;
  return { client: nativeClient(api, () => undefined), fetch, push };
}

describe("native HTTP client", () => {
  it("uses only the supervisor origin and maps original business actions to v2 RPC", async () => {
    const { client, fetch, push } = setup();
    await client.call("retry", {jobId:"x"});
    expect(fetch).toHaveBeenCalledWith("/rpc", expect.objectContaining({
      method: "POST",
      body: JSON.stringify({method:"jobs.retry",payload:{jobId:"x"}}),
      redirect: "error", credentials:"omit", cache:"no-store",
      headers:{Authorization:"Bearer fixture","Content-Type":"application/json"}
    }));
    await client.navigateInstance("a/b");
    expect(push).toHaveBeenCalledWith("/instances/a%2Fb");
    for (const url of ["https://127.0.0.1:1234","http://example.test:1234","http://127.0.0.1:1234/path","http://user@127.0.0.1:1234"]) {
      const bad = setup(url);
      await expect(bad.client.call("packages", {})).rejects.toThrow("Missing local");
      expect(bad.fetch).not.toHaveBeenCalled();
    }
  });
  it("streams split events and aborts when the page unmounts", async () => {
    const {client, fetch} = setup();
    const encoder = new TextEncoder();
    const listener = vi.fn();
    const status = vi.fn();
    let signal: AbortSignal | null | undefined;
    fetch.mockImplementationOnce(async (_path, init) => {
      signal = init?.signal;
      return new Response(new ReadableStream({
        start(c) {
          c.enqueue(encoder.encode('data: {"jobs":'));
          c.enqueue(encoder.encode('[]}\n\n: heartbeat\n\n'));
        }
      }));
    });
    const close = client.onState(listener);
    client.onBackend(status);
    client.ready();
    await vi.waitFor(() => expect(listener).toHaveBeenCalledWith({jobs:[]}));
    expect(status).toHaveBeenCalledWith({state:"active"});
    close();
    expect(signal?.aborted).toBe(true);
  });
});
