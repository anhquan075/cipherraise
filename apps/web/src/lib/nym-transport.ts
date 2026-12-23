import { http, type Transport } from "viem";

/**
 * Self-contained browser subset of `@mixpool/mix-transport` adapted for CipherRaise.
 *
 * Honest scope boundary:
 * - Covers app-originated RPC reads (`wagmiConfig`, `public-reads.ts`, `PortalTelemetry.tsx`,
 *   and main-thread `zama.ts` reads).
 * - Injected browser wallet extensions (`MetaMask`/`Rabby`) broadcast `writeContract()` calls
 *   through the wallet's own clearnet RPC, outside page `fetch` and `FlowLog`.
 * - Plugs into `@nymproject/mix-fetch@3.1.2` via `registerMixFetchAdapter()` when bundled.
 * - Fails closed when Nym mode is active: never falls back to clearnet on mixnet errors.
 */

export type RpcMode = "direct" | "nym";

export type FlowOutcome = "routed" | "clearnet-allowed" | "blocked" | "cancelled" | "error";

export interface FlowEntry {
  at: string;
  host: string;
  method: string;
  outcome: FlowOutcome;
  latencyMs?: number;
  reason?: string;
}

export interface MixFetchAdapter {
  fetch: (input: string, init: RequestInit) => Promise<Response>;
  exitRedacted?: string;
  setupMs?: number;
}

export class MixnetBypassError extends Error {
  readonly host: string;
  constructor(host: string, reason = "Blocked non-allowlisted outbound request while Nym mode is active") {
    super(`${reason}: ${host}`);
    this.name = "MixnetBypassError";
    this.host = host;
  }
}

export class MixnetUnavailableError extends Error {
  constructor(message = "Nym Mixnet transport is not initialized in this build (fail-closed; no clearnet fallback).") {
    super(message);
    this.name = "MixnetUnavailableError";
  }
}

export const NYM_SESSION_KEYS = {
  rpcMode: "cipherraise.rpcMode",
  reloadAttempts: "cipherraise.nym.reloadAttempts",
  avoidExit: "cipherraise.nym.avoidExit",
} as const;

export const MAX_DEAD_EXIT_RELOADS = 3;

export const DEFAULT_NYM_ROUTED_HOSTS = [
  "bsc-testnet-rpc.publicnode.com",
  "data-seed-prebsc-1-s1.bnbchain.org",
  "data-seed-prebsc-1-s1.bnbchain.org:8545",
  "bsc-rpc.publicnode.com",
] as const;

export const DEFAULT_NYM_CLEARNET_HOSTS = [
  "validator.nymtech.net",
  // Verified separately in Vite spike; if Zama relayer blocks Nym exits it must stay disclosed here.
  "relayer.testnet.zama.org",
] as const;

export class FlowLog {
  private readonly entries: FlowEntry[] = [];
  private readonly maxEntries: number;

  constructor(maxEntries = 200) {
    this.maxEntries = maxEntries;
  }

  record(entry: Omit<FlowEntry, "at">): void {
    this.entries.push({ ...entry, at: new Date().toISOString() });
    if (this.entries.length > this.maxEntries) {
      this.entries.splice(0, this.entries.length - this.maxEntries);
    }
  }

  list(): readonly FlowEntry[] {
    return this.entries;
  }

  summary() {
    let routed = 0;
    let clearnetAllowed = 0;
    let blocked = 0;
    let cancelled = 0;
    let errors = 0;
    for (const e of this.entries) {
      if (e.outcome === "routed") routed += 1;
      else if (e.outcome === "clearnet-allowed") clearnetAllowed += 1;
      else if (e.outcome === "blocked") blocked += 1;
      else if (e.outcome === "cancelled") cancelled += 1;
      else errors += 1;
    }
    return { routed, clearnetAllowed, blocked, cancelled, errors, total: this.entries.length };
  }

  toJSON() {
    return {
      scope: "app-originated RPC reads only (wallet-extension writeContract broadcasts use wallet RPC)",
      summary: this.summary(),
      entries: [...this.entries],
    };
  }
}

export interface RouteTable {
  routedHosts: Set<string>;
  clearnetHosts: Set<string>;
}

export function createDefaultRouteTable(appOrigin?: string): RouteTable {
  const clearnetHosts = new Set<string>(DEFAULT_NYM_CLEARNET_HOSTS);
  if (appOrigin) {
    try {
      clearnetHosts.add(new URL(appOrigin).host);
    } catch {
      /* ignore malformed origin */
    }
  }
  return {
    routedHosts: new Set<string>(DEFAULT_NYM_ROUTED_HOSTS),
    clearnetHosts,
  };
}

/** Strips `AbortSignal` / credentials / cache so `@nymproject/mix-fetch@3.1.2` structured cloning succeeds. */
export function adaptRequestForMixFetch(init?: RequestInit): { cleanInit: RequestInit; signal?: AbortSignal } {
  const headers = new Headers(init?.headers);
  headers.set("accept-encoding", "identity");
  const cleanInit: RequestInit = {
    method: init?.method ?? "GET",
    headers,
    body: init?.body ?? undefined,
    redirect: init?.redirect ?? "follow",
  };
  return { cleanInit, signal: init?.signal ?? undefined };
}

export function createRoutedFetch(opts: {
  routes: RouteTable;
  flowLog: FlowLog;
  getAdapter: () => MixFetchAdapter | null;
  nativeFetch?: typeof fetch;
  timeoutMs?: number;
}): typeof fetch {
  const native = opts.nativeFetch ?? globalThis.fetch.bind(globalThis);
  const timeoutMs = opts.timeoutMs ?? 30_000;

  return async function routedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
    const urlStr = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    let host = "";
    let hostname = "";
    try {
      const parsed = new URL(urlStr);
      host = parsed.host;
      hostname = parsed.hostname;
    } catch {
      opts.flowLog.record({ host: "invalid-url", method: init?.method ?? "GET", outcome: "blocked", reason: "Malformed URL" });
      throw new MixnetBypassError("invalid-url", "Malformed URL");
    }
    const method = init?.method ?? (typeof input === "object" && "method" in input ? input.method : "GET");

    if (opts.routes.clearnetHosts.has(host) || opts.routes.clearnetHosts.has(hostname)) {
      const start = Date.now();
      const res = await native(input, init);
      opts.flowLog.record({ host, method, outcome: "clearnet-allowed", latencyMs: Date.now() - start });
      return res;
    }

    if (!opts.routes.routedHosts.has(host) && !opts.routes.routedHosts.has(hostname)) {
      opts.flowLog.record({ host, method, outcome: "blocked", reason: "Host not in Nym route allowlist" });
      throw new MixnetBypassError(host);
    }

    const adapter = opts.getAdapter();
    if (!adapter) {
      opts.flowLog.record({ host, method, outcome: "error", reason: "No Nym mix-fetch adapter registered" });
      throw new MixnetUnavailableError();
    }

    const { cleanInit, signal } = adaptRequestForMixFetch(init);
    const start = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const race = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Nym mixnet request timed out after ${timeoutMs}ms`)), timeoutMs);
        const cancel = () => reject(new DOMException("Aborted", "AbortError"));
        if (signal?.aborted) cancel();
        signal?.addEventListener("abort", cancel, { once: true });
      });
      const res = await Promise.race([adapter.fetch(urlStr, cleanInit), race]);
      opts.flowLog.record({ host, method, outcome: "routed", latencyMs: Date.now() - start });
      return res;
    } catch (err) {
      opts.flowLog.record({
        host,
        method,
        // The caller gave up on this read (a page was left, or its check ran out of time). The mixnet did not fail it.
        outcome: signal?.aborted ? "cancelled" : "error",
        latencyMs: Date.now() - start,
        reason: err instanceof Error ? err.message : String(err),
      });
      throw err;
    } finally {
      if (timer) clearTimeout(timer);
    }
  };
}

/** Browser dead-exit recovery mirroring `@mixpool/mix-transport/session.ts` (one-shot `smolmix-wasm` reload, capped at 3). */
export function createBrowserDeadExitHandler(storage?: Storage, reload?: () => void) {
  const store = storage ?? (typeof sessionStorage !== "undefined" ? sessionStorage : undefined);
  const doReload = reload ?? (() => globalThis.location?.reload());
  return {
    handleDeadExit(avoidExit?: string): { reloaded: boolean; attempts: number } {
      const raw = Number(store?.getItem(NYM_SESSION_KEYS.reloadAttempts) ?? "0");
      const attempts = Number.isFinite(raw) ? raw : 0;
      if (attempts >= MAX_DEAD_EXIT_RELOADS) {
        return { reloaded: false, attempts };
      }
      store?.setItem(NYM_SESSION_KEYS.reloadAttempts, String(attempts + 1));
      if (avoidExit) store?.setItem(NYM_SESSION_KEYS.avoidExit, avoidExit);
      doReload();
      return { reloaded: true, attempts: attempts + 1 };
    },
    resetAttempts(): void {
      store?.removeItem(NYM_SESSION_KEYS.reloadAttempts);
    },
  };
}

// --- Singleton app-level mode & flow log ---

export const appFlowLog = new FlowLog();
let registeredAdapter: MixFetchAdapter | null = null;

export function registerMixFetchAdapter(adapter: MixFetchAdapter | null): void {
  registeredAdapter = adapter;
}

let initPromise: Promise<MixFetchAdapter | null> | null = null;

/**
 * Lazily initializes `@nymproject/mix-fetch@3.1.2` only when Nym mode is active.
 * Fails closed: errors are recorded in `appFlowLog` and never fall back to clearnet.
 */
export function initNymMixFetch(): Promise<MixFetchAdapter | null> {
  if (getRpcMode() !== "nym") return Promise.resolve(null);
  if (registeredAdapter) return Promise.resolve(registeredAdapter);
  if (initPromise) return initPromise;
  initPromise = (async () => {
    const start = Date.now();
    try {
      const mod = await import("@nymproject/mix-fetch");
      const avoidExit = typeof sessionStorage !== "undefined" ? sessionStorage.getItem(NYM_SESSION_KEYS.avoidExit) : null;
      await mod.setupMixTunnel(avoidExit ? { ignoreGateway: avoidExit } as never : undefined);
      const adapter: MixFetchAdapter = {
        fetch: (input: string, init: RequestInit) => mod.mixFetch(input, init),
        setupMs: Date.now() - start,
      };
      registerMixFetchAdapter(adapter);
      createBrowserDeadExitHandler().resetAttempts();
      return adapter;
    } catch (err) {
      appFlowLog.record({
        host: "nym-tunnel",
        method: "SETUP",
        outcome: "error",
        latencyMs: Date.now() - start,
        reason: err instanceof Error ? err.message : String(err),
      });
      initPromise = null;
      return null;
    }
  })();
  return initPromise;
}

export function getMixFetchAdapter(): MixFetchAdapter | null {
  return registeredAdapter;
}

export function getRpcMode(): RpcMode {
  if (typeof sessionStorage === "undefined") return "direct";
  return sessionStorage.getItem(NYM_SESSION_KEYS.rpcMode) === "nym" ? "nym" : "direct";
}

/**
 * Persists RPC mode in `sessionStorage` and reloads the page so `smolmix-wasm` starts cleanly
 * without tearing down an active session or leaving stale cached clients bound to the old mode.
 */
export function setRpcModeWithReload(mode: RpcMode): void {
  if (typeof sessionStorage === "undefined") return;
  if (mode === "nym") sessionStorage.setItem(NYM_SESSION_KEYS.rpcMode, "nym");
  else {
    sessionStorage.removeItem(NYM_SESSION_KEYS.rpcMode);
    sessionStorage.removeItem(NYM_SESSION_KEYS.reloadAttempts);
  }
  globalThis.location?.reload();
}

export function getRpcTimeoutMs(): number {
  return getRpcMode() === "nym" ? 60_000 : 8_000;
}

/** Limit for a check made of many reads. Over the mixnet one read can take half a minute, and they queue. */
export function getRecordingTimeoutMs(): number {
  return getRpcMode() === "nym" ? 300_000 : 8_000;
}

export function createAppRoutedFetch(nativeFetch?: typeof fetch): typeof fetch {
  const origin = typeof globalThis.location !== "undefined" ? globalThis.location.origin : undefined;
  return createRoutedFetch({
    routes: createDefaultRouteTable(origin),
    flowLog: appFlowLog,
    getAdapter: getMixFetchAdapter,
    nativeFetch,
    // Mixnet reads took up to ~22 s each in a live run, so the routed fetch must not time out
    // before the transport's own Nym-mode timeout does.
    timeoutMs: getRpcTimeoutMs(),
  });
}

/** Returns a viem transport that routes through Nym (fail-closed) when Nym mode is active, else direct HTTP. */
export function createDynamicRpcTransport(url: string, opts?: { batch?: boolean; retryCount?: number; timeout?: number; signal?: AbortSignal }): Transport {
  const mode = getRpcMode();
  const routedFetch = mode === "nym" ? createAppRoutedFetch() : undefined;
  return http(url, {
    // Each mixnet request takes seconds, so reads made together share one.
    batch: opts?.batch ?? (mode === "nym" ? { batchSize: 25, wait: 50 } : undefined),
    retryCount: mode === "nym" ? 0 : opts?.retryCount,
    // Over Nym the routed fetch times out first, so a slow read is logged as an error and not as a cancelled one.
    timeout: mode === "nym" ? getRpcTimeoutMs() + 5_000 : (opts?.timeout ?? 8_000),
    fetchOptions: opts?.signal ? { signal: opts.signal } : undefined,
    fetchFn: routedFetch,
  });
}

export function buildRoutingReport(input: {
  directIpHash?: string;
  exitIpRedacted?: string;
  setupMs?: number;
}) {
  const mode = getRpcMode();
  const summary = appFlowLog.summary();
  return {
    schema: "cipherraise-routing-report/v1",
    generatedAt: new Date().toISOString(),
    mode,
    scope: "app-originated RPC reads only",
    parts: {
      1: {
        name: "Exit path & transport",
        transport: mode === "nym" ? "@nymproject/mix-fetch@3.1.2" : "direct-https",
        adapterConnected: registeredAdapter !== null,
        directIpSha256: input.directIpHash ?? "not-probed",
        exitIpRedacted: input.exitIpRedacted ?? (registeredAdapter?.exitRedacted ?? "not-probed"),
        setupMs: input.setupMs ?? registeredAdapter?.setupMs ?? null,
      },
      2: {
        name: "Allowlist & bypass guard",
        routedHosts: [...DEFAULT_NYM_ROUTED_HOSTS],
        clearnetAllowedHosts: [...DEFAULT_NYM_CLEARNET_HOSTS],
        // Counts requests the routed fetch refused. A request that never reaches it is invisible to the
        // page, so the strict-CSP Playwright spec is the check for those.
        blockedCount: summary.blocked,
      },
      3: {
        name: "Flow summary (redacted)",
        ...summary,
        recent: appFlowLog.list().slice(-25),
      },
      4: {
        name: "Honest limitations",
        notes: [
          "Wallet-extension writeContract() broadcasts use MetaMask/Rabby's configured RPC over clearnet unless pointed at a Nym proxy.",
          "Zama relayer (relayer.testnet.zama.org) is explicitly listed as clearnet until verified over Nym exits.",
          "The flow summary only counts requests that pass through the routed fetch; it cannot observe a request that skips it.",
          "In browsers, smolmix-wasm is one-shot per page load; switching RPC mode or recovering a dead exit reloads the tab (max 3 attempts).",
        ],
      },
    },
  };
}
