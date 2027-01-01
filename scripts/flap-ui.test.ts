import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEPLOYMENTS, LAUNCHER_ABI } from "../apps/web/src/lib/contracts.ts";

const read = (name: string) => readFileSync(new URL(`../flap-ui/launcher-detail/${name}`, import.meta.url), "utf8");
const readVault = (name: string) => readFileSync(new URL(`../flap-ui/vault-detail/${name}`, import.meta.url), "utf8");
const readVaultBuf = (name: string) => readFileSync(new URL(`../flap-ui/vault-detail/${name}`, import.meta.url));
const readVaultSol = () => readFileSync(new URL("../contracts/src/vault/CrowdTaxVault.sol", import.meta.url), "utf8");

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

const readPanel = (name: string) => readFileSync(new URL(`../flap-ui/cipherraise-dividends/${name}`, import.meta.url), "utf8");

test("the dividend panel is bound to our vault factory and to a token we launched", () => {
  const { artifactId, match, i18n } = JSON.parse(readPanel("manifest.json"));
  assert.match(artifactId, /^vaultui_cipherraise-dividends_[0-9A-HJKMNP-TV-Z]{26}$/);
  assert.equal(match.bindings.length, 1);
  const [binding] = match.bindings;
  assert.equal(binding.chainId, 97);
  assert.equal(binding.factoryAddress, DEPLOYMENTS.cipherraise.crowdTaxVaultFactory);
  assert.deepEqual(binding.tokenAddresses, ["0x7eedc7d0Ff112Fe2D076FF1D00d59cE127F67777"]);
  assert.deepEqual(i18n, ["en", "zh"]);
});

test("the dividend panel calls only functions our vault has, and claim is the only one that sends anything", () => {
  const vault = readFileSync(new URL("../contracts/src/vault/CrowdTaxVault.sol", import.meta.url), "utf8");
  const signatures = [...readPanel("VaultABI.ts").matchAll(/"function (\w+)\([^"]*"/g)];
  assert.ok(signatures.length > 0);
  for (const [line, name] of signatures) {
    assert.match(vault, new RegExp(`function ${name}\\(|public (constant )?${name};`), name);
    assert.equal(!/ view /.test(line), name === "claim", name);
  }
  const source = readPanel("Component.tsx");
  const sent = [...source.matchAll(/simulateContract\(\{[^}]*?functionName: "(\w+)"/g)].map(match => match[1]);
  assert.deepEqual(sent, ["claim"]);
});

test("the dividend panel has every message in both languages and uses each one", () => {
  const messages = JSON.parse(readPanel("i18n.json")) as Record<string, Record<string, string>>;
  assert.deepEqual(Object.keys(messages).sort(), ["en", "zh"]);
  const keys = Object.keys(messages.en).sort();
  assert.deepEqual(Object.keys(messages.zh).sort(), keys);
  const source = readPanel("Component.tsx");
  for (const key of keys) assert.ok(source.includes(`"${key}"`), key);
});

test("the dividend panel says who has a share, what stays public, and nothing it cannot prove", () => {
  const text = Object.values(JSON.parse(readPanel("i18n.json")).en).join("\n");
  assert.doesNotMatch(text, /anonym|untraceable|approved|audited|endorsed|token holders? (earn|receive|get)/i);
  assert.match(text, /only wallets that joined the raise/i);
  assert.match(text, /encrypted zero/i);
  assert.match(text, /addresses are public/i);
});

test("vault-detail Format-6 manifest binds CrowdTaxVaultFactory and Run 23 token on chain 97", () => {
  const manifest = JSON.parse(readVault("manifest.json"));
  assert.match(manifest.artifactId, /^vaultui_cipherraise-crowd-tax-vault_/);
  assert.deepEqual(manifest.i18n, ["en", "zh", "ko"]);
  const binding = manifest.match?.bindings?.[0];
  assert.ok(binding, "missing binding");
  assert.equal(binding.chainId, 97);
  assert.equal(binding.factoryAddress.toLowerCase(), DEPLOYMENTS.cipherraise.crowdTaxVaultFactory.toLowerCase());
  assert.ok(binding.tokenAddresses.some((a: string) => a.toLowerCase() === "0x7eedc7d0ff112fe2d076ff1d00d59ce127f67777"));
});

test("vault-detail VaultABI signatures exist on CrowdTaxVault.sol", () => {
  const abiSource = readVault("VaultABI.ts");
  const sol = readVaultSol();
  const fnNames = [...abiSource.matchAll(/"function (\w+)\(/g)].map(m => m[1]);
  assert.ok(fnNames.length >= 8);
  for (const fn of fnNames) {
    const isStateGetter = new RegExp(`\\bpublic\\s+${fn}\\s*;`).test(sol);
    const isFunction = new RegExp(`\\bfunction\\s+${fn}\\s*\\(`).test(sol);
    assert.ok(isStateGetter || isFunction, `CrowdTaxVault.sol missing ${fn}`);
  }
});

test("vault-detail i18n has en/zh/ko parity and honest privacy/non-approval copy", () => {
  const messages = JSON.parse(readVault("i18n.json")) as Record<string, Record<string, string>>;
  assert.deepEqual(Object.keys(messages).sort(), ["en", "ko", "zh"]);
  const keys = Object.keys(messages.en).sort();
  for (const [lang, dict] of Object.entries(messages)) {
    assert.deepEqual(Object.keys(dict).sort(), keys, lang);
    for (const [k, v] of Object.entries(dict)) assert.ok(v.trim(), `${lang}.${k}`);
  }
  const enText = Object.values(messages.en).join("\n");
  assert.doesNotMatch(enText, /anonym|untraceable|approved|audited|verified by|endorsed/i);
  assert.match(enText, /wallet addresses are public/i);
});

test("vault-detail Format-6 ZIP exists and matches SHA-256 recorded in README", () => {
  const zip = readVaultBuf("dist/cipherraise-crowd-tax-vault.zip");
  assert.ok(zip.byteLength > 5_000, "unexpectedly small ZIP");
  const actual = createHash("sha256").update(zip).digest("hex");
  const readme = readVault("README.md");
  assert.match(readme, new RegExp(actual));
});
