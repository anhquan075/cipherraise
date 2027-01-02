import assert from "node:assert/strict";
import { test } from "node:test";
import { hasSealedClose, hasSignedClaims } from "../src/lib/contract-version.ts";
import { DEPLOYMENTS, LAUNCHER_FACTORY_ADDRESS } from "../src/lib/contracts.ts";
import { FLAP_DEFAULTS, flapRequest } from "../src/lib/create-request.ts";
import { launcherKindFromVersion, launcherLabel } from "../src/lib/launcher-kind.ts";
import { launchPrice } from "../src/lib/launch-price.ts";
import {
  PRICE_FACTORY_ADDRESS, PRICE_LEVEL_LIST, PRICE_VAULT_FACTORY_ADDRESS, PRICE_VERSION, contributionProblem, formatPrice, hasPriceLimits, levelOf, poolAtLevel, priceAtLevel,
  priceOutcome, splitRaise,
} from "../src/lib/price-limit.ts";
import { readPrivacyFloor } from "../src/lib/privacy-floor.ts";
import { validateRaiseForm } from "../src/lib/raise-form-validation.ts";
import { FLAP_FACTORIES } from "../src/lib/raise-provenance.ts";
import { DEPLOYED_PROVENANCE } from "../src/lib/ctoken-provenance.ts";
import record from "../src/data/price-limit.json" with { type: "json" };
import { refundReason } from "../src/lib/recovery.ts";

const usd = 1_000_000n;
const caps = { minRaise: 2000n * usd, hardCap: 3000n * usd, creatorBps: 0 };
const settled = { ...caps, priced: true, clearingLevel: 5, revealedTotal: 2900n * usd, reservedUnits: 500_000_000n * usd };

test("the deployed factory is known, and new raises still use v3.3.0 unless asked", () => {
  assert.equal(PRICE_FACTORY_ADDRESS, record.launcherFactory);
  const { version, launcherFactory, blockNumber, crowdTaxVaultFactory: vaultFactory } = DEPLOYMENTS.priceLimit;
  assert.deepEqual(record, { version, launcherFactory, blockNumber, vaultFactory });
  assert.equal(PRICE_VAULT_FACTORY_ADDRESS, vaultFactory);
  assert.equal(FLAP_FACTORIES.length, 3 + Object.keys(DEPLOYMENTS.previousDeployments).length);
  assert.equal(FLAP_FACTORIES[0].factory, LAUNCHER_FACTORY_ADDRESS);
  const known = DEPLOYED_PROVENANCE.factories.find((f) => f.address === PRICE_FACTORY_ADDRESS);
  assert.deepEqual([known?.fromBlock, known?.toBlock, known?.name], [BigInt(record.blockNumber), undefined, "Flap price-v0.1.0"]);
});

test("the version text tells a raise with hidden limits from every other raise", () => {
  assert.equal(hasPriceLimits(PRICE_VERSION), true);
  assert.equal(launcherKindFromVersion(PRICE_VERSION), "flap");
  assert.equal(launcherLabel(PRICE_VERSION), "Flap price-v0.1.0");
  assert.equal(hasSealedClose(PRICE_VERSION), true);
  assert.equal(hasSignedClaims(PRICE_VERSION), true);
  for (const version of ["v3.3.0", "v2.0.0", "openfour-v1.5.0", "", "price"]) assert.equal(hasPriceLimits(version), false, version);
  assert.equal(hasSignedClaims("v3.3.0"), true);
  assert.equal(hasSignedClaims("v2.0.0"), false);
});

test("the eight prices run evenly from the minimum to the maximum, rounded down as in the contract", () => {
  assert.deepEqual(PRICE_LEVEL_LIST.map((k) => poolAtLevel(caps, k)), [
    2_000_000_000n, 2_142_857_142n, 2_285_714_285n, 2_428_571_428n, 2_571_428_571n, 2_714_285_714n, 2_857_142_857n, 3_000_000_000n,
  ]);
  assert.deepEqual(PRICE_LEVEL_LIST.map((k) => formatPrice(priceAtLevel(caps, k))), ["4", "4.2857", "4.5714", "4.8571", "5.1429", "5.4286", "5.7143", "6"]);
});

test("a creator share raises every price, and small BNB prices keep all their decimals", () => {
  assert.equal(formatPrice(priceAtLevel({ ...caps, creatorBps: 2000 }, 0)), "5");
  const bnb = { minRaise: 3_500_000n, hardCap: 10_000_000n, creatorBps: 0 };
  assert.deepEqual(PRICE_LEVEL_LIST.map((k) => formatPrice(priceAtLevel(bnb, k))),
    ["0.007", "0.008857", "0.010714", "0.012571", "0.014428", "0.016285", "0.018142", "0.02"]);
});

test("a stored maximum above the last level means any price", () => {
  assert.equal(levelOf(0n), 0);
  assert.equal(levelOf(7n), 7);
  assert.equal(levelOf(255n), 7);
});

// The three wallets of a raise run through the app against the real contract on a local copy of BSC Testnet.
test("the page works out what each claim paid in the local run", () => {
  assert.deepEqual(splitRaise(settled), { pool: 2_714_285_714n, excess: 185_714_286n });
  const claim = (amount: bigint, level: number) => priceOutcome(settled, { amount: amount * usd, level });
  assert.deepEqual(claim(1500n, 7), { bought: true, tokens: 258_620_689_655_172n, back: 96_059_113n });
  assert.deepEqual(claim(1400n, 5), { bought: true, tokens: 241_379_310_344_827n, back: 89_655_172n });
  assert.deepEqual(claim(900n, 1), { bought: false, tokens: 0n, back: 900n * usd });
});

test("before the launch the outcome uses the tokens the contributors will share", () => {
  assert.equal(priceOutcome({ ...settled, reservedUnits: 0n }, { amount: 1500n * usd, level: 7 }).tokens, 258_620_689_655_172n);
});

test("a raise without limits still splits at its maximum", () => {
  assert.deepEqual(splitRaise({ ...settled, priced: false, clearingLevel: 0, revealedTotal: 4000n * usd }), { pool: 3000n * usd, excess: 1000n * usd });
  assert.equal(launchPrice({ ...settled, pool: splitRaise(settled).pool })?.poolQuote, 2_714_285_714n);
});

test("an amount that would waste the only try is refused before it is sent", () => {
  const show = (units: bigint) => `${(units / usd).toLocaleString("en-US")} USD`;
  const at = (amount: bigint, balance?: bigint) => contributionProblem({ amount: amount * usd, walletCap: 1500n * usd, balance: balance === undefined ? undefined : balance * usd }, show);
  assert.match(at(1501n)!, /Over the wallet limit of 1,500 USD/);
  assert.match(at(1500n, 500n)!, /You have 500 USD wrapped.*Nothing was sent/);
  assert.equal(at(1500n, 1500n), null);
  assert.equal(at(1500n), null);
});

test("Create sends the same terms to the chosen factory and asks for eight prices apart", () => {
  const form = { ...FLAP_DEFAULTS, salt: `0x${"12".repeat(32)}` };
  const other = "0x00000000000000000000000000000000000000Aa";
  const [plain, limits] = [flapRequest(form, other, 1n), flapRequest(form, other, 1n, other)];
  assert.equal(plain.args[0], LAUNCHER_FACTORY_ADDRESS);
  assert.equal(limits.args[0], other);
  assert.equal(limits.args[1], plain.args[1]);
  const close = { ...form, hardCap: "2019" };
  assert.deepEqual(validateRaiseForm(close), {});
  assert.match(validateRaiseForm(close, true).hardCap, /at least 1% above/);
  assert.deepEqual(validateRaiseForm({ ...form, hardCap: "2020" }, true), {});
});

test("a raise where no price filled says so, and an aborted one keeps its own reason", () => {
  const priced = { sealed: true, priced: true };
  assert.equal(refundReason(1n, 0n, 10n, priced), "No price was filled by enough wallets");
  assert.equal(refundReason(0n, 0n, 10n, priced), "Stalled close cancelled");
  assert.equal(refundReason(1n, 12n, 10n, priced), "Launch cancelled");
});

test("the crowd meter names the demand at the final price, because the total never opens", () => {
  const reading = readPrivacyFloor({ state: 4, contributorCount: 6n, priced: true });
  assert.match(reading.inference, /published demand at the final price/);
  assert.doesNotMatch(reading.inference, /pool total/);
});
