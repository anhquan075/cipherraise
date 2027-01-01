import { test } from "node:test";
import assert from "node:assert/strict";
import deployment from "../src/data/bsc-testnet.json" with { type: "json" };
import { OPENFOUR_MODULES } from "../src/lib/openfour.ts";

test("the Create page links both modules and the validator that our preset uses", () => {
  const { nativeModules, sealedPreset } = deployment.openfour;
  assert.deepEqual(OPENFOUR_MODULES.map(([, address]) => address), [nativeModules.tradeModuleImpl, nativeModules.customDataImpl, sealedPreset.validator]);
});
