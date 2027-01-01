import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decodeAbiParameters, getContractAddress, keccak256, parseAbiParameters, toHex, type Address } from "viem";
import { blobsHash, MODULES, presetChange, SEALED_TERMS, sealedBlobs, sealedPreset } from "./openfour-modules.ts";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
const of = JSON.parse(read("../contracts/deployments/bsc-testnet.json")).openfour;
const launcher = "0x5358B50B6cC1448A979932B2472091Bc3AF5f26C" as Address;

test("each module is registered under the tag its contract reports, in the slot the Registry expects", () => {
  for (const [name, file] of [["trade", "CipherRaiseTradeModule"], ["customData", "CipherRaiseCustomData"]] as const) {
    const tag = read(`../contracts/src/adapters/openfour-modules/${file}.sol`).match(/string public constant TAG = "([^"]+)"/)?.[1];
    assert.equal(MODULES[name].tag, tag);
    assert.equal(MODULES[name].key, keccak256(toHex(tag!)));
  }
  assert.equal(MODULES.trade.kind, 3);
  assert.equal(MODULES.customData.kind, 5);
});

test("the sealed blobs name the launcher and factory, and every other blob stays empty", () => {
  const b = sealedBlobs(launcher, of.launcherFactory);
  assert.deepEqual(decodeAbiParameters(parseAbiParameters("address"), b.tradeParams), [launcher]);
  assert.deepEqual(decodeAbiParameters(parseAbiParameters("address, address"), b.customDataParams), [launcher, of.launcherFactory]);
  assert.deepEqual([b.tokenParams, b.vaultParams, b.curveParams, b.migrateParams], ["0x", "0x", "0x", "0x"]);
});

test("the blobs hash is the one the launcher checks", () => {
  const empty = { tokenParams: "0x", vaultParams: "0x", curveParams: "0x", tradeParams: "0x", migrateParams: "0x", customDataParams: "0x" } as const;
  assert.equal(blobsHash(empty), JSON.parse(read("../apps/web/src/data/openfour-template.json")).paramsHash);
  assert.notEqual(blobsHash(sealedBlobs(launcher, of.launcherFactory)), blobsHash(empty));
});

test("the factory's addresses follow its nonce, so a launcher's address is known before it exists", () => {
  assert.equal(getContractAddress({ from: of.launcherFactory, nonce: 1n }), of.launcherImplementation);
});

const ours = "0x1111111111111111111111111111111111111111" as Address;
const base = { id: 1n, name: "Bonding V1", description: "d", version: "1.0.0", active: true, createEnabled: true, validator: launcher,
  tokenModuleId: "0x01", vaultModuleId: "0x02", curveModuleId: "0x03", tradeModuleId: "0x04", migrateModuleId: "0x05",
  tokenImplId: "0x06", customDataId: "0x00", author: launcher } as const;

test("the sealed preset changes only its identity, the two module slots and the validator", () => {
  const p = sealedPreset(base, ours);
  const changed = Object.keys(base).filter((k) => p[k as keyof typeof base] !== base[k as keyof typeof base]).sort();
  assert.deepEqual(changed, ["customDataId", "description", "id", "name", "tradeModuleId", "validator"]);
  assert.equal(p.tradeModuleId, MODULES.trade.key);
  assert.equal(p.customDataId, MODULES.customData.key);
  assert.equal(p.validator, ours);
});

test("a registered preset may only move from the Bonding V1 validator to ours", () => {
  const wanted = sealedPreset(base, ours);
  const before = sealedPreset(base, base.validator);
  assert.equal(presetChange(wanted, wanted, base.validator), "none");
  assert.equal(presetChange(before, wanted, base.validator), "validator");
  assert.equal(presetChange({ ...before, validator: before.validator.toLowerCase() as Address }, wanted, base.validator), "validator");
  // Anything else in that slot is not ours to overwrite.
  assert.equal(presetChange({ ...before, validator: "0x2222222222222222222222222222222222222222" }, wanted, base.validator), "taken");
  assert.equal(presetChange({ ...before, tradeModuleId: "0x04" }, wanted, base.validator), "taken");
  assert.equal(presetChange({ ...wanted, active: false }, wanted, base.validator), "taken");
});

test("the sealed terms obey the minimum-crowd rule", () => {
  const t = SEALED_TERMS;
  assert.ok(BigInt(t.minContributors - 1) * t.walletCap < t.hardCap);
  assert.ok(t.contribution.lo * 3n >= t.minRaise && t.contribution.hi * 3n <= t.hardCap && t.contribution.hi < t.walletCap);
  assert.ok(t.contribution.lo >= t.minRaise / BigInt(t.minContributors * 4));
});
