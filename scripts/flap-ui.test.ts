import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEPLOYMENTS, LAUNCHER_ABI } from "../apps/web/src/lib/contracts.ts";

const read = (name: string) => readFileSync(new URL(`../flap-ui/launcher-detail/${name}`, import.meta.url), "utf8");

test("the package is bound to the factory new raises use, on testnet", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.chainId, 97);
  assert.equal(manifest.factoryAddress.toLowerCase(), DEPLOYMENTS.cipherraise.launcherFactory.toLowerCase());
  assert.equal(manifest.configContract, "launcher-detail/v1");
});

test("every value it reads is a public getter of our launcher, and Flap allows at most eight", () => {
  const reads = Object.values(JSON.parse(read("manifest.json")).reads) as { functionName: string; returns: string }[];
  assert.ok(reads.length <= 8);
  for (const { functionName, returns } of reads) {
    const getter = LAUNCHER_ABI.find(item => item.type === "function" && item.name === functionName);
    assert.ok(getter && getter.type === "function", functionName);
    assert.equal(getter.inputs.length, 0, functionName);
    assert.equal(getter.outputs.length, 1, functionName);
    assert.equal(getter.outputs[0].type.replace(/^uint\d+$/, "uint256"), returns, functionName);
  }
});

test("the three languages have the same messages, and the component uses each one", () => {
  const messages = JSON.parse(read("i18n.json")) as Record<string, Record<string, string>>;
  assert.deepEqual(Object.keys(messages).sort(), ["en", "ko", "zh"]);
  const keys = Object.keys(messages.en).sort();
  const source = read("Component.tsx");
  for (const [language, texts] of Object.entries(messages)) {
    assert.deepEqual(Object.keys(texts).sort(), keys, language);
    for (const [key, text] of Object.entries(texts)) assert.ok(text.trim(), `${language}.${key}`);
  }
  for (const key of keys) assert.match(source, new RegExp(`\\bmessages\\.${key}\\b`), key);
});

test("the text does not promise anonymity or claim a review by Flap", () => {
  const { en } = JSON.parse(read("i18n.json"));
  const text = Object.values(en).join("\n");
  assert.doesNotMatch(text, /anonym|untraceable|approved|audited|verified by|endorsed/i);
  assert.match(text, /addresses are public/i);
});
