import assert from "node:assert/strict";
import { test } from "node:test";
import { getContractAddress, zeroAddress, type Address } from "viem";
import { DEPLOYMENTS, PORTAL_ADDRESS } from "../src/lib/contracts.ts";
import {
  FLAP_FACTORIES,
  OPENFOUR_FACTORIES,
  findRaiseFactory,
  raiseProvenanceProblem,
  type RaiseQuote,
} from "../src/lib/raise-provenance.ts";

const { cipherraise, openfour, flap } = DEPLOYMENTS;
const FLAP_LAUNCHER = cipherraise.livePhase3E2E.run1.launcher as Address;
const OPENFOUR_LAUNCHER = openfour.run.launcher as Address;
const UNKNOWN = "0x00000000000000000000000000000000000000aa" as Address;

/** Fake node: the Portal records `portal[launcher]` as its factory, each OpenFour factory has nonce `nonce`, and the current one records `made`. */
function fakeClient(portal: Record<string, Address>, nonce = 3, made: Address[] = []) {
  const client = {
    readContract: async ({ address, functionName, args }: { address: Address; functionName: string; args: [Address] }) => {
      if (functionName === "isLauncher") {
        assert.equal(address, openfour.launcherFactory, "factories before openfour-v1.5.0 keep no record");
        return made.includes(args[0]);
      }
      assert.equal(address, PORTAL_ADDRESS);
      assert.equal(functionName, "getLauncher");
      return { launcherFactory: portal[args[0].toLowerCase()] ?? zeroAddress };
    },
    getTransactionCount: async () => nonce,
  };
  return client as unknown as Parameters<typeof findRaiseFactory>[0];
}

const flapQuote: RaiseQuote = {
  kind: "flap",
  quoteAdapter: cipherraise.erc20QuoteAdapter as Address,
  cQuote: cipherraise.confidentialQuoteToken as Address,
  underlyingToken: flap.quoteUsd as Address,
  isNative: false,
};

test("a launcher the Portal records against the CipherRaise factory is accepted", async () => {
  const factory = await findRaiseFactory(fakeClient({ [FLAP_LAUNCHER.toLowerCase()]: cipherraise.launcherFactory as Address }), FLAP_LAUNCHER);
  assert.equal(factory, FLAP_FACTORIES[0]);
  assert.equal(raiseProvenanceProblem(factory, flapQuote), null);
  assert.equal(raiseProvenanceProblem(factory, {
    ...flapQuote,
    quoteAdapter: cipherraise.nativeQuoteAdapter as Address,
    cQuote: cipherraise.confidentialWbnbToken as Address,
    underlyingToken: flap.wbnb as Address,
    isNative: true,
  }), null);
});

test("a launcher from an earlier CipherRaise factory is checked against that factory's adapters", async () => {
  const old = DEPLOYMENTS.previousDeployments.v1_1_0;
  const factory = await findRaiseFactory(fakeClient({ [UNKNOWN]: old.launcherFactory as Address }), UNKNOWN);
  assert.equal(factory?.factory, old.launcherFactory);
  const oldQuote = { ...flapQuote, quoteAdapter: old.erc20QuoteAdapter as Address, cQuote: old.confidentialQuoteToken as Address };
  assert.equal(raiseProvenanceProblem(factory, oldQuote), null);
  assert.match(raiseProvenanceProblem(factory, flapQuote)!, /quote adapter/);
});

test("an unknown contract is rejected, even if it reports the real adapters", async () => {
  const factory = await findRaiseFactory(fakeClient({}), UNKNOWN);
  assert.equal(factory, null);
  assert.match(raiseProvenanceProblem(factory, flapQuote)!, /No CipherRaise launcher factory/);
});

test("a launcher the Portal records against some other factory is rejected", async () => {
  const factory = await findRaiseFactory(fakeClient({ [UNKNOWN]: "0x00000000000000000000000000000000000000bb" }), UNKNOWN);
  assert.equal(factory, null);
});

test("the current OpenFour factory vouches for its raises, whatever address they have", async () => {
  assert.equal(await findRaiseFactory(fakeClient({}, 3, [UNKNOWN]), UNKNOWN), OPENFOUR_FACTORIES[0]);
  assert.equal(await findRaiseFactory(fakeClient({}, 3, [OPENFOUR_LAUNCHER]), UNKNOWN), null);
});

test("a raise made by the previous launchers keeps its factory", async () => {
  const flapV32 = DEPLOYMENTS.previousDeployments.v3_2_0;
  assert.equal((await findRaiseFactory(fakeClient({ [UNKNOWN]: flapV32.launcherFactory as Address }), UNKNOWN))?.factory, flapV32.launcherFactory);
  const v14 = openfour.previousFactories.openfour_v1_4_0;
  const made = getContractAddress({ from: v14.launcherFactory as Address, nonce: 2n });
  assert.equal((await findRaiseFactory(fakeClient({}), made))?.factory, v14.launcherFactory);
});

test("earlier OpenFour launchers are the factory's CREATE addresses after its implementation", async () => {
  assert.equal(getContractAddress({ from: openfour.launcherFactory as Address, nonce: 1n }), openfour.launcherImplementation);
  const factory = await findRaiseFactory(fakeClient({}), OPENFOUR_LAUNCHER);
  assert.equal(factory?.factory, openfour.run.factory);
  const unrecorded = getContractAddress({ from: openfour.launcherFactory as Address, nonce: 2n });
  assert.equal(await findRaiseFactory(fakeClient({}), unrecorded), null, "the current factory must record it");
  const legacyQuote: RaiseQuote = {
    kind: "openfour",
    quoteAdapter: openfour.previousFactories.openfour_v1_3_0.wbnbQuoteAdapter as Address,
    cQuote: openfour.previousFactories.openfour_v1_3_0.confidentialWbnbToken as Address,
    underlyingToken: flap.wbnb as Address,
    isNative: false,
  };
  assert.equal(raiseProvenanceProblem(factory, legacyQuote), null);
  const currentQuote: RaiseQuote = {
    kind: "openfour",
    quoteAdapter: openfour.wbnbQuoteAdapter as Address,
    cQuote: cipherraise.confidentialWbnbToken as Address,
    underlyingToken: flap.wbnb as Address,
    isNative: false,
  };
  assert.equal(raiseProvenanceProblem(OPENFOUR_FACTORIES[0], currentQuote), null);
  assert.equal(await findRaiseFactory(fakeClient({}), openfour.launcherImplementation as Address), null);
  // Before the factory has made its first launcher (nonce 2), that address is not accepted yet.
  assert.equal(await findRaiseFactory(fakeClient({}, 2), OPENFOUR_LAUNCHER), null);
});

test("a known launcher with a swapped payment address is rejected", () => {
  const [factory] = FLAP_FACTORIES;
  const attacker = "0x00000000000000000000000000000000000000cc" as Address;
  assert.match(raiseProvenanceProblem(factory, { ...flapQuote, quoteAdapter: attacker })!, /quote adapter/);
  assert.match(raiseProvenanceProblem(factory, { ...flapQuote, cQuote: attacker })!, /confidential quote token/);
  assert.match(raiseProvenanceProblem(factory, { ...flapQuote, underlyingToken: attacker })!, /payment token/);
  assert.match(raiseProvenanceProblem(factory, { ...flapQuote, isNative: true })!, /payment token/);
  assert.match(raiseProvenanceProblem(factory, { ...flapQuote, kind: "openfour" })!, /launcher type/);
});
