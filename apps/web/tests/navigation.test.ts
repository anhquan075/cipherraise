import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isCurrent, MAIN_PAGES, MORE_PAGES } from "../src/lib/navigation.ts";

const all = [...MAIN_PAGES, ...MORE_PAGES.flatMap(({ pages }) => pages)];

test("every public page is in the menu once", () => {
  const routes = [...readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8").matchAll(/path="\/([a-z-]+)/g)].map(([, name]) => `/${name}`);
  // Home is the logo, a single raise belongs to Raises, a shared amount is opened from its own link, and /team is ours.
  const unlisted = ["/raise", "/shared", "/team"];
  assert.deepEqual(all.map(({ path }) => path).sort(), [...new Set(routes)].filter((route) => !unlisted.includes(route)).sort());
  assert.ok(MAIN_PAGES.length <= 5);
});

test("each page lights up exactly one link", () => {
  const lit = (path: string) => all.filter((page) => isCurrent(page, path)).map(({ label }) => label);
  assert.deepEqual(lit("/raises"), ["Raises"]);
  assert.deepEqual(lit("/raise/0xabc"), ["Raises"]);
  assert.deepEqual(lit("/auditor/0xabc"), ["Auditor view"]);
  assert.deepEqual(lit("/flap/dividends"), ["Pages for Flap"]);
  assert.deepEqual(lit("/guest"), ["Try a raise"]);
  assert.deepEqual(lit("/"), []);
});
