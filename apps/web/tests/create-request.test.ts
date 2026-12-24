import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { decodeAbiParameters, encodeAbiParameters, keccak256, parseAbiParameters, type Hex } from "viem";
import {
  DEPLOYMENTS, LAUNCHER_FACTORY_ADDRESS, PORTAL_ADDRESS, TOKEN_IMPL_ADDRESS, VAULT_FACTORY_ADDRESS, VERIFIED_E2E_RUN1, WBNB_ADDRESS,
} from "../src/lib/contracts.ts";
import runTwentyTwo from "../src/data/openfour-run-22.json" with { type: "json" };
import snapshot from "../src/data/preset-checks.json" with { type: "json" };
import { FLAP_DEFAULTS, FLAP_PRESETS, OF_DEFAULTS, OF_PRESETS, flapRequest, openFourRequest, sealedOpenFourRequest } from "../src/lib/create-request.ts";
import { tokenPredictor } from "../src/lib/flap-token.ts";
import { OPENFOUR_FACTORY_ADDRESS, OPENFOUR_QUOTE_ADAPTER_ADDRESS, OPENFOUR_TEMPLATE, SEALED_PRESET_ID, blobsHash, launchPreset, sealedBlobs, templateIssue } from "../src/lib/openfour.ts";
import { launcherLabel } from "../src/lib/launcher-kind.ts";
import { validateRaiseForm } from "../src/lib/raise-form-validation.ts";

const account = "0x1111111111111111111111111111111111111111";
const salt = VERIFIED_E2E_RUN1.salt as Hex;

test("Create uses v3.2/v1.4 while existing launches retain their own labels and template checks", () => {
  const { openfour, cipherraise } = DEPLOYMENTS;
  assert.equal(launcherLabel(cipherraise.version), "Flap v3.3.0");
  assert.equal(launcherLabel(openfour.version), "OpenFour v1.5.0");
  const previousV13 = openfour.previousFactories.openfour_v1_3_0;
  const previous = openfour.previousFactories.openfour_v1_2_0;
  assert.equal(launcherLabel(previousV13.version), "OpenFour v1.3.0");
  assert.equal(launcherLabel(previous.version), "OpenFour v1.2.0");
  assert.notEqual(OPENFOUR_FACTORY_ADDRESS, previous.launcherFactory);
  assert.equal(launcherLabel(openfour.run.version), "OpenFour v1.1.0");
  assert.equal(OPENFOUR_FACTORY_ADDRESS, openfour.launcherFactory);
  assert.notEqual(OPENFOUR_FACTORY_ADDRESS, openfour.run.factory);
  for (const version of [openfour.version, previousV13.version, previous.version, openfour.run.version]) {
    assert.equal(templateIssue(version, account, OPENFOUR_TEMPLATE.paramsHash), null);
    assert.match(templateIssue(version, account)!, /Refresh step/);
    for (const digit of ["0", "f"]) assert.match(templateIssue(version, account, `0x${digit.repeat(64)}`)!, /does not match/);
  }
  assert.match(templateIssue("openfour-v1.0.0", account, OPENFOUR_TEMPLATE.paramsHash)!, /does not support/);
});

test("the recorded preset checks cover the active factories and minimums", () => {
  for (const [record, deployment] of [
    [snapshot.flap, DEPLOYMENTS.cipherraise], [snapshot.openfour, DEPLOYMENTS.openfour],
  ] as const) {
    assert.equal(record.factory, deployment.launcherFactory);
    assert.equal(record.version, deployment.version);
  }
  assert.deepEqual(snapshot.flap.minimums, Object.fromEntries(
    Object.entries(FLAP_PRESETS).map(([label, preset]) => [label, preset.minRaise]),
  ));
  assert.deepEqual(snapshot.openfour.minimums, Object.fromEntries(OF_PRESETS.map(p => [p.label, p.minRaise])));
});

test("the Flap predictor reproduces Run 1, not an arbitrary 32-byte salt", () => {
  const predict = tokenPredictor(PORTAL_ADDRESS, TOKEN_IMPL_ADDRESS);
  assert.equal(predict(salt), VERIFIED_E2E_RUN1.launchedToken);
  assert.ok(!predict(`0x${"ab".repeat(32)}`).endsWith("7777"));
});

test("Flap presets preserve Portal fee, quote, caps, salt and vault in factory field order", () => {
  for (const [label, preset] of Object.entries(FLAP_PRESETS)) {
    const form = { ...FLAP_DEFAULTS, ...preset, salt };
    assert.deepEqual(validateRaiseForm(form), {});
    const request = flapRequest(form, account, 123n);
    assert.equal(request.address, PORTAL_ADDRESS);
    assert.equal(request.args[0], LAUNCHER_FACTORY_ADDRESS);
    assert.equal(request.value, 123n);
    const [config] = decodeAbiParameters(parseAbiParameters(
      "(string,string,string,bytes32,uint64,uint64,uint64,uint32,address,address,address,uint16,uint32)",
    ), request.args[1]);
    assert.equal(config[3], salt);
    assert.deepEqual(config.slice(4, 7), label === "cUSD"
      ? [2_000_000_000n, 3_000_000_000n, 1_500_000_000n] : [3_500_000n, 10_000_000n, 5_000_000n]);
    assert.equal(config[8], preset.quoteAdapter);
    assert.equal(config[9], VAULT_FACTORY_ADDRESS);
  }
});

test("all OpenFour presets commit to the signer's WBNB template and ignore Flap fields", () => {
  const data = readFileSync(new URL("../../../scripts/fixtures/openfour-bondingV1-create-args.hex", import.meta.url), "utf8");
  const [[, presetId, , , , , , init]] = decodeAbiParameters(parseAbiParameters(
    "(uint256,uint256,uint256,uint256,uint256,bool,address,(string,string,string,uint256,uint256,uint256,address,bytes32,bytes,bytes,bytes,bytes,bytes,bytes))",
  ), data.trim() as Hex);
  assert.equal(init[6], WBNB_ADDRESS);
  const hash = keccak256(encodeAbiParameters(parseAbiParameters("bytes,bytes,bytes,bytes,bytes,bytes"),
    [init[8], init[9], init[10], init[11], init[12], init[13]]));
  for (const [index, preset] of OF_PRESETS.entries()) {
    const request = openFourRequest({ ...FLAP_DEFAULTS, ...OF_DEFAULTS, ...preset }, account);
    assert.equal(request.address, OPENFOUR_FACTORY_ADDRESS);
    assert.equal("value" in request, false);
    const [config] = request.args;
    assert.equal("salt" in config, false);
    assert.equal("vaultFactory" in config, false);
    assert.equal(config.quoteAdapter, OPENFOUR_QUOTE_ADAPTER_ADDRESS);
    assert.equal(config.minRaise, [2000n, 10_000n, 50_000n][index]);
    assert.equal(config.presetId, presetId);
    assert.equal(config.meta, init[2]);
    // Four.meme's mainnet Bonding V1 sells at most 1 billion tokens, so the hand-made token's 8 billion is not used.
    assert.equal(config.maxSupply, 1_000_000_000n * 10n ** 18n);
    assert.equal(config.saleAmount, 800_000_000n * 10n ** 18n);
    assert.equal(config.paramsHash, hash);
  }
});

test("a raise with our modules commits to settings that name its own launcher", () => {
  const launcher = "0x57751e95140Bd704Fed533749469aE27bCAeFc94";
  const form = { ...FLAP_DEFAULTS, ...OF_DEFAULTS };
  const request = sealedOpenFourRequest(form, account, salt, launcher);
  const plain = openFourRequest(form, account);
  assert.equal(request.address, OPENFOUR_FACTORY_ADDRESS);
  assert.equal(request.functionName, "createDeterministic");
  assert.equal(request.args[1], salt);
  assert.equal(request.args[0].presetId, BigInt(DEPLOYMENTS.openfour.sealedPreset.presetId));
  // Run 22 launched this launcher with our modules, so its recorded commitment is the right answer.
  assert.equal(request.args[0].paramsHash, runTwentyTwo.paramsHash);
  const { presetId: _a, paramsHash: _b, ...terms } = request.args[0];
  const { presetId: _c, paramsHash: _d, ...plainTerms } = plain.args[0];
  assert.deepEqual(terms, plainTerms);
});

test("the raise page tells our modules from the standard preset, and refuses settings that name another raise", () => {
  const launcher = "0x57751e95140Bd704Fed533749469aE27bCAeFc94";
  const { version } = DEPLOYMENTS.openfour;
  const hash = blobsHash(sealedBlobs(launcher, OPENFOUR_FACTORY_ADDRESS));
  assert.equal(launchPreset(launcher, hash), "cipherraise");
  assert.equal(launchPreset(launcher, OPENFOUR_TEMPLATE.paramsHash), "standard");
  assert.equal(launchPreset(account, hash), null);
  assert.equal(templateIssue(version, launcher, hash), null);
  assert.match(templateIssue(version, account, hash)!, /does not match/);
  assert.equal(SEALED_PRESET_ID, 20261222n);
});

test("a new raise asks for a minimum crowd of three unless the creator changes it", () => {
  for (const defaults of [FLAP_DEFAULTS, OF_DEFAULTS]) assert.equal(defaults.minContributors, "3");
  for (const preset of Object.values(FLAP_PRESETS)) assert.deepEqual(validateRaiseForm({ ...FLAP_DEFAULTS, ...preset, salt }), {});
  for (const preset of OF_PRESETS) assert.deepEqual(validateRaiseForm({ ...FLAP_DEFAULTS, ...OF_DEFAULTS, ...preset, salt }), {});
});

test("any wallet limit up to the maximum raise works with any minimum crowd, as in the contract", () => {
  const form = { ...FLAP_DEFAULTS, salt, hardCap: "3000", walletCap: "3000", minContributors: "50" };
  assert.deepEqual(validateRaiseForm(form), {});
  assert.match(validateRaiseForm({ ...form, minContributors: "1" }).minContributors, /at least 2/);
});

test("caps fit uint64 after conversion to six decimal places", () => {
  const form = { ...FLAP_DEFAULTS, salt, hardCap: "18446744073709.551615" };
  assert.deepEqual(validateRaiseForm(form), {});
  for (const key of ["minRaise", "hardCap", "walletCap"]) {
    assert.match(validateRaiseForm({ ...form, [key]: "18446744073709.551616" })[key], /supports up to/);
  }
});
