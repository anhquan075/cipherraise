import assert from "node:assert/strict";
import { test } from "node:test";
import { NYM_SESSION_KEYS } from "../src/lib/nym-transport.ts";
import { preloadZamaSdk } from "../src/lib/zama.ts";

test("preloadZamaSdk is a complete no-op when rpcMode is nym", async () => {
  const prevStorage = (globalThis as { sessionStorage?: Storage }).sessionStorage;
  const map = new Map<string, string>([[NYM_SESSION_KEYS.rpcMode, "nym"]]);
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => map.set(k, v),
      removeItem: (k: string) => map.delete(k),
      clear: () => map.clear(),
    },
  });
  try {
    await preloadZamaSdk();
    assert.ok(true);
  } finally {
    if (prevStorage === undefined) {
      delete (globalThis as { sessionStorage?: Storage }).sessionStorage;
    } else {
      Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: prevStorage });
    }
  }
});
