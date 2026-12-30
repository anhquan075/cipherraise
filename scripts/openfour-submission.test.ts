import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

const doc = read("docs/openfour-submission.md");
const deployments = JSON.parse(read("contracts/deployments/bsc-testnet.json"));
const tradeMod = read("contracts/src/adapters/openfour-modules/CipherRaiseTradeModule.sol");
const customData = read("contracts/src/adapters/openfour-modules/CipherRaiseCustomData.sol");
const openFourCrowd = read("contracts/src/adapters/OpenFourCrowdLauncher.sol");
const openFourPrice = read("contracts/src/adapters/OpenFourPriceLauncher.sol");

test("submission brief cites the exact deployed OpenFour fork addresses and presetId", () => {
  const of = deployments.openfour;
  for (const addr of [
    of.core,
    of.registry,
    of.launcherFactory,
    of.launcherImplementation,
    of.confidentialWbnbToken,
    of.wbnbQuoteAdapter,
    of.nativeModules.tradeModuleImpl,
    of.nativeModules.customDataImpl,
  ]) {
    assert.ok(doc.includes(addr), `missing address ${addr} in docs/openfour-submission.md`);
  }
  assert.ok(doc.includes(of.sealedPreset.presetId), "missing sealedPreset.presetId");
});

test("submission brief cites official Four.meme Testnet and Mainnet Core and Registry addresses", () => {
  const forkTest = read("contracts/test/fork/OpenFourPriceOfficialCore.fork.t.sol");
  for (const addr of [
    "0xd6DAC7815A3B007822E0829bcDB3f193041285Db",
    "0xE5014c0616e528B0ABF7CC120A58032c1FbE7060",
    "0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3",
    "0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94",
  ]) {
    assert.ok(doc.includes(addr), `missing official address ${addr} in doc`);
    assert.ok(forkTest.includes(addr), `missing official address ${addr} in fork test`);
  }
});

test("module tags, functions, errors, and launcher versions match Solidity sources", () => {
  assert.ok(tradeMod.includes("module.trade.cipherraise_sealed_v1") && doc.includes("module.trade.cipherraise_sealed_v1"));
  assert.ok(customData.includes("module.data.cipherraise_sealed_v1") && doc.includes("module.data.cipherraise_sealed_v1"));
  for (const sym of ["evaluate", "descriptor", "moduleEncodeSchema", "OnlyLinkedLauncher"]) {
    assert.ok(tradeMod.includes(sym) && doc.includes(sym), `trade module symbol ${sym}`);
  }
  for (const sym of ["afterHook", "onMigrate", "OnlyFourCore", "WrongToken"]) {
    assert.ok(customData.includes(sym) && doc.includes(sym), `custom data symbol ${sym}`);
  }
  assert.ok(openFourCrowd.includes('"openfour-v1.5.0"') && doc.includes("openfour-v1.5.0"));
  assert.ok(openFourPrice.includes('"openfour-price-v0.1.0"') && doc.includes("openfour-price-v0.1.0"));
});

test("who-can-see-what table clearly states wallet addresses are public and auditor cannot read maxLevel", () => {
  assert.match(doc, /## Who Can See What/);
  assert.match(doc, /Public \/ Chain Explorer \| Yes \(public sender\)/);
  assert.match(doc, /Named `auditor`.*`maxLevel` never granted to auditor/);
  assert.match(doc, /Neither launcher is registered or endorsed by Four\.meme/);
  assert.doesNotMatch(doc, /\b(?:is|are) (?:officially )?(?:endorsed|approved) by Four\.meme/i);
});
