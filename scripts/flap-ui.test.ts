import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DEPLOYMENTS, LAUNCHER_ABI, PRICE_LAUNCHER_ABI } from "../apps/web/src/lib/contracts.ts";
import { FLAP_RAISE_CONFIG } from "../apps/web/src/lib/create-request.ts";
import { requiredMinimumRaise } from "../apps/web/src/lib/creation-floor.ts";

const read = (name: string) => readFileSync(new URL(`../flap-ui/launcher/${name}`, import.meta.url), "utf8");
const readVault = (name: string) => readFileSync(new URL(`../flap-ui/vault-detail/${name}`, import.meta.url), "utf8");
const readVaultBuf = (name: string) => readFileSync(new URL(`../flap-ui/vault-detail/${name}`, import.meta.url));
const readVaultSol = () => readFileSync(new URL("../contracts/src/vault/CrowdTaxVault.sol", import.meta.url), "utf8");

const contract = readFileSync(new URL("../contracts/src/ConfidentialCrowdLauncher.sol", import.meta.url), "utf8");
const launcherAbi = [...LAUNCHER_ABI, ...PRICE_LAUNCHER_ABI.filter(({ name }) => name === "hasContributed")];
/** `const NAME = …;` in the component, with the underscores taken out of its numbers. */
const constant = (name: string) => {
  const found = read("Component.tsx").match(new RegExp(`const ${name}(?:: [^=]+)? = ([^;]+);`));
  assert.ok(found, name);
  return found[1].replace(/(?<=\d)_(?=\d)/g, "");
};

test("the package creates raises from the factory new raises use, on testnet", () => {
  const manifest = JSON.parse(read("manifest.json"));
  assert.equal(manifest.chainId, 97);
  assert.equal(manifest.factoryAddress.toLowerCase(), DEPLOYMENTS.cipherraise.launcherFactory.toLowerCase());
  assert.equal(manifest.configContract, "launcher-config-preview/v1");
  assert.deepEqual(manifest.surfaces, ["launcher-config", "launcher-ui"]);
  assert.equal(manifest.transactions.create, true);
});

test("every value it reads is a public getter of our launcher, and Flap allows at most sixteen", () => {
  const reads = Object.values(JSON.parse(read("manifest.json")).reads) as { functionName: string; returns: string; account?: true }[];
  assert.ok(reads.length <= 16);
  for (const { functionName, returns, account } of reads) {
    const getter = launcherAbi.find(item => item.type === "function" && item.name === functionName);
    assert.ok(getter && getter.type === "function", functionName);
    assert.deepEqual(getter.inputs.map(({ type }) => type), account ? ["address"] : [], functionName);
    assert.equal(getter.outputs.length, 1, functionName);
    assert.equal(getter.outputs[0].type.replace(/^uint\d+$/, "uint256"), returns, functionName);
  }
});

test("every button sends a function of our launcher that takes nothing and no money, and none is left without a button", () => {
  const { actions } = JSON.parse(read("manifest.json")).transactions as { actions: Record<string, string> };
  assert.deepEqual(Object.keys(actions).sort(), ["abortLaunch", "abortStalledClose", "claim", "close", "launch", "refund"]);
  for (const [name, mutability] of Object.entries(actions)) {
    const call = LAUNCHER_ABI.find(item => item.type === "function" && item.name === name);
    assert.ok(call && call.type === "function", name);
    assert.equal(call.inputs.length, 0, name);
    assert.equal(call.stateMutability, mutability, name);
  }
  const offered = constant("ACTIONS").match(/\w+/g)!.filter(word => word !== "as" && word !== "const");
  assert.deepEqual(offered.sort(), Object.keys(actions).sort());
});

test("the form sends the fields the contract reads, in its order", () => {
  const fields = [...constant("RAISE_CONFIG").matchAll(/name: "(\w+)", type: "(\w+)"/g)].map(([, name, type]) => ({ name, type }));
  const [config] = FLAP_RAISE_CONFIG as unknown as [{ components: { name: string; type: string }[] }];
  assert.deepEqual(fields.slice(1), config.components.map(({ name, type }) => ({ name, type })));
  assert.equal(fields[0].type, "tuple");
});

test("the form's limits and waiting times are the contract's", () => {
  const unit: Record<string, number> = { hours: 3600, days: 86_400 };
  const inContract = (name: string) => {
    const [, value, size] = contract.match(new RegExp(`constant ${name} = ([\\d_ *]+?) ?(hours|days)?;`))!;
    return value.replaceAll("_", "").split("*").reduce((total, part) => total * Number(part), 1) * (unit[size] ?? 1);
  };
  for (const name of ["MIN_SALE_DURATION", "MAX_SALE_DURATION", "MAX_NAME_LENGTH", "MAX_SYMBOL_LENGTH", "CLOSE_TIMEOUT",
    "ABORT_LAUNCH_DELAY", "MAX_CREATOR_BPS", "MIN_VESTING_DURATION", "MAX_VESTING_DURATION"]) {
    const here = constant(name).split("*").reduce((total, part) => total * Number(part), 1);
    assert.equal(here, inContract(name), name);
  }
});

test("the form uses the live addresses and the same smallest raise as our own Create page", () => {
  const { erc20QuoteAdapter, nativeQuoteAdapter, crowdTaxVaultFactory } = DEPLOYMENTS.cipherraise;
  assert.ok(constant("CURRENCIES").includes(erc20QuoteAdapter));
  assert.ok(constant("CURRENCIES").includes(nativeQuoteAdapter));
  assert.equal(constant("VAULT_FACTORY"), `"${crowdTaxVaultFactory}"`);
  assert.equal(constant("SMALLEST_USD_RAISE"), `${requiredMinimumRaise(10_000)}n`);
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
  for (const [, key] of source.matchAll(/\bmessages\.(\w+)/g)) assert.ok(keys.includes(key), key);
});

test("the text does not promise anonymity or claim a review by Flap", () => {
  const { en } = JSON.parse(read("i18n.json"));
  const text = Object.values(en).join("\n");
  assert.doesNotMatch(text, /anonym|untraceable|approved|audited|verified by|endorsed/i);
  assert.match(text, /addresses are public/i);
  assert.match(text, /your browser encrypts the amount/i);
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

test("the dividend claim asks for more gas than any past claim used, because the node's own estimate can fall short", () => {
  const limit = readPanel("Component.tsx").match(/const CLAIM_GAS = ([\d_]+)n;/)?.[1];
  assert.ok(limit, "no fixed limit");
  assert.ok(Number(limit.replaceAll("_", "")) >= 2_000_000);
  assert.match(readPanel("Component.tsx"), /functionName: "claim",\s*args: \[\],\s*gas: CLAIM_GAS,/);
});

test("our site shows the dividend panel with the exact Flap toolkit version we compared with Flap's source", () => {
  const { dependencies } = JSON.parse(readFileSync(new URL("../apps/web/package.json", import.meta.url), "utf8"));
  assert.equal(dependencies["@flapsdk/vault-runtime"], "0.1.58");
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

test("the sync panel is written for people who trade the token, without contract function names", () => {
  const { en } = JSON.parse(readVault("i18n.json"));
  const text = Object.values(en).join("\n");
  assert.doesNotMatch(text, /\(\)|cQUOTE|accRevenue|1e9|EIP-712|permissionless|telemetry|RPC|fixture|6 dec|Simulation/i);
});
