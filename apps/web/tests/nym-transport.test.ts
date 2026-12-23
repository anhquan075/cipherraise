import assert from "node:assert/strict";
import test from "node:test";
import {
  adaptRequestForMixFetch,
  createBrowserDeadExitHandler,
  createDefaultRouteTable,
  createDynamicRpcTransport,
  createRoutedFetch,
  FlowLog,
  getRecordingTimeoutMs,
  getRpcTimeoutMs,
  MAX_DEAD_EXIT_RELOADS,
  MixnetBypassError,
  MixnetUnavailableError,
  NYM_SESSION_KEYS,
  registerMixFetchAdapter,
} from "../src/lib/nym-transport.ts";

test("routedFetch routes allowlisted RPC hosts, allows clearnet list, and blocks unknown hosts fail-closed", async () => {
  const flowLog = new FlowLog();
  const routes = createDefaultRouteTable("https://cipherraise.vercel.app");
  let adapterCalls = 0;
  let clearnetCalls = 0;

  const routed = createRoutedFetch({
    routes,
    flowLog,
    getAdapter: () => ({
      fetch: async () => {
        adapterCalls += 1;
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      },
    }),
    nativeFetch: async () => {
      clearnetCalls += 1;
      return new Response("ok", { status: 200 });
    },
  });

  await routed("https://bsc-testnet-rpc.publicnode.com", { method: "POST", body: "{}" });
  assert.equal(adapterCalls, 1);

  await routed("https://relayer.testnet.zama.org/v1/health");
  assert.equal(clearnetCalls, 1);

  await assert.rejects(
    () => routed("https://evil-tracker.example/ping"),
    (err: unknown) => err instanceof MixnetBypassError,
  );
  assert.equal(flowLog.summary().blocked, 1);
  assert.equal(flowLog.summary().routed, 1);
  assert.equal(flowLog.summary().clearnetAllowed, 1);
});

test("routedFetch fails closed when no Nym adapter is registered (no clearnet fallback)", async () => {
  const flowLog = new FlowLog();
  let clearnetCalls = 0;
  const routed = createRoutedFetch({
    routes: createDefaultRouteTable(),
    flowLog,
    getAdapter: () => null,
    nativeFetch: async () => {
      clearnetCalls += 1;
      return new Response("should-not-happen");
    },
  });

  await assert.rejects(
    () => routed("https://bsc-testnet-rpc.publicnode.com", { method: "POST" }),
    (err: unknown) => err instanceof MixnetUnavailableError,
  );
  assert.equal(clearnetCalls, 0);
  assert.equal(flowLog.summary().errors, 1);
});

test("adaptRequestForMixFetch strips AbortSignal and forces identity encoding", () => {
  const ac = new AbortController();
  const { cleanInit, signal } = adaptRequestForMixFetch({
    method: "POST",
    body: "{}",
    signal: ac.signal,
    headers: { "content-type": "application/json" },
  });
  assert.equal(signal, ac.signal);
  assert.equal("signal" in cleanInit, false);
  assert.equal(new Headers(cleanInit.headers).get("accept-encoding"), "identity");
});

test("dead-exit reload handler caps reloads at MAX_DEAD_EXIT_RELOADS", () => {
  const data = new Map<string, string>();
  const storage = {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    length: 0,
  } as Storage;
  let reloads = 0;
  const handler = createBrowserDeadExitHandler(storage, () => {
    reloads += 1;
  });

  for (let i = 1; i <= MAX_DEAD_EXIT_RELOADS; i++) {
    const res = handler.handleDeadExit(`exit-${i}`);
    assert.equal(res.reloaded, true);
    assert.equal(res.attempts, i);
  }
  const capped = handler.handleDeadExit("exit-4");
  assert.equal(capped.reloaded, false);
  assert.equal(reloads, MAX_DEAD_EXIT_RELOADS);
});

/** Runs `body` with Nym mode switched on, the way the app stores it. */
async function inNymMode(body: () => Promise<void>) {
  const store = new Map([[NYM_SESSION_KEYS.rpcMode as string, "nym"]]);
  Object.assign(globalThis, { sessionStorage: { getItem: (k: string) => store.get(k) ?? null } });
  try {
    await body();
  } finally {
    registerMixFetchAdapter(null);
    delete (globalThis as { sessionStorage?: unknown }).sessionStorage;
  }
}

test("a read the app cancels itself is counted as cancelled, not as a mixnet error", async () => {
  const flowLog = new FlowLog();
  const routed = createRoutedFetch({
    routes: createDefaultRouteTable(),
    flowLog,
    getAdapter: () => ({ fetch: () => new Promise<Response>(() => {}) }),
    nativeFetch: async () => assert.fail("no clearnet"),
  });
  const controller = new AbortController();
  const read = routed("https://bsc-testnet-rpc.publicnode.com", { method: "POST", body: "{}", signal: controller.signal });
  controller.abort();
  await assert.rejects(read, { name: "AbortError" });
  const gone = routed("https://bsc-testnet-rpc.publicnode.com", { method: "POST", body: "{}", signal: controller.signal });
  await assert.rejects(gone, { name: "AbortError" }, "a signal that had already fired cancels too");
  assert.equal(flowLog.summary().cancelled, 2);
  assert.equal(flowLog.summary().errors, 0);
});

test("over Nym, reads made together travel in one mixnet request", async () => {
  await inNymMode(async () => {
    let requests = 0;
    registerMixFetchAdapter({
      fetch: async (_url, init) => {
        requests += 1;
        const calls = JSON.parse(String(init.body)) as { id: number }[];
        return new Response(JSON.stringify(calls.map(({ id }) => ({ jsonrpc: "2.0", id, result: `0x${id}` }))), {
          headers: { "content-type": "application/json" },
        });
      },
    });
    const { request } = createDynamicRpcTransport("https://bsc-testnet-rpc.publicnode.com")({});
    const results = await Promise.all(Array.from({ length: 23 }, () => request({ method: "eth_blockNumber" })));
    assert.equal(results.length, 23);
    assert.equal(requests, 1);
  });
});

test("over Nym, a whole check gets longer than one read; the direct limit does not change", async () => {
  assert.equal(getRecordingTimeoutMs(), 8_000);
  await inNymMode(async () => assert.ok(getRecordingTimeoutMs() >= 4 * getRpcTimeoutMs()));
});

test("over Nym, a read that is too slow is an error: the mixnet limit fires before viem's own", async () => {
  await inNymMode(async () => {
    assert.ok(createDynamicRpcTransport("https://bsc-testnet-rpc.publicnode.com")({}).config.timeout! > getRpcTimeoutMs());
    assert.ok(createDynamicRpcTransport("https://bsc-testnet-rpc.publicnode.com", { timeout: 4_000 })({}).config.timeout! > getRpcTimeoutMs());
  });
});
