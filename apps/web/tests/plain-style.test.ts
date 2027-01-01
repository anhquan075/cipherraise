import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

const styles = new URL("../src/styles/", import.meta.url);
const css = readdirSync(styles)
  .filter((name) => name.endsWith(".css"))
  .map((name) => ({ name, text: readFileSync(new URL(name, styles), "utf8").replace(/\/\*[\s\S]*?\*\//g, "") }));

const sources = ["pages", "components"].flatMap((folder) => {
  const at = new URL(`../src/${folder}/`, import.meta.url);
  return readdirSync(at).filter((name) => name.endsWith(".tsx")).map((name) => ({ name, text: readFileSync(new URL(name, at), "utf8") }));
});

/** Ornament that says nothing about the raise. Each was on the site once. */
const ORNAMENT: [string, RegExp][] = [
  ["stripes", /repeating-(linear|radial)-gradient/],
  ["a dot grid", /radial-gradient\([^;]*?\b(0\.\d|1)px, transparent 1/],
  ["corner brackets", /left top \/ [^;]*no-repeat|top left \/ [^;]*no-repeat/],
  ["a bar down one side", /inset [2-9]px 0 0|border(-inline-start|-left|-top): [2-9]px solid(?! transparent)/],
  ["a coloured glow", /filter: drop-shadow\([^;]*accent/],
];

for (const [what, pattern] of ORNAMENT) {
  test(`no stylesheet draws ${what}`, () => {
    assert.deepEqual(css.filter(({ text }) => pattern.test(text)).map(({ name }) => name), []);
  });
}

test("steps are counted without a leading zero", () => {
  assert.deepEqual(sources.filter(({ text }) => />0\{/.test(text)).map(({ name }) => name), []);
});
