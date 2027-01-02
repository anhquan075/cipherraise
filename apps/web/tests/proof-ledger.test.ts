import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildProofRows, problems, PROOF_SPECS, proofHashes, RUN_FOUR, RUN_SEVEN, RUN_THIRTEEN, RUN_TWENTY_TWO, type ProofSpec } from "../src/lib/proof-ledger.ts";

import { RUN_TEN, RUN_TWENTY_THREE, verifiedSources } from "../src/lib/proof-ledger.ts";
import thirteen from "../src/data/openfour-run-13.json" with { type: "json" };
import modules from "../src/data/openfour-run-22.json" with { type: "json" };
import supply from "../src/data/openfour-run-25.json" with { type: "json" };
import { currentRuns, hiddenLimits, keeperList, privateList } from "../src/lib/current-runs.ts";
import { LIST_FACTORY_ADDRESS } from "../src/lib/member-list.ts";
import { PRICE_FACTORY_ADDRESS } from "../src/lib/price-limit.ts";
import { flapDemo, flapRuns, flapTokenUrl, holdersOf, matchedDividends } from "../src/lib/flap-demo.ts";

const record = JSON.parse(readFileSync(new URL("../src/data/bsc-testnet.json", import.meta.url), "utf8"));
const realHashes = proofHashes(record);

test("both dividend trails pair each local check with its public claim", () => {
  for (const [run, steps] of [[10, RUN_TEN], [23, RUN_TWENTY_THREE]] as const) {
    const { txHashes, results } = flapRuns[run];
    const trail = steps.flatMap(step => step.receipts.map(([, key]) => realHashes[key]));
    assert.equal(new Set(trail).size, 23);
    assert.deepEqual(trail, Object.values(txHashes));
    assert.equal(holdersOf(run).filter(holder => holder.matched).length, 5);
    assert.deepEqual(results.map(r => r.receipt), trail.slice(-5));
    assert.deepEqual(results.map(r => r.claim), ["direct", "relayed", "direct", "direct", "direct"]);
  }
  assert.equal(flapTokenUrl(flapRuns[10].token), "https://testnet.flap.sh/bnb-testnet/0xdf75fd4999bc35427ec2c78c5f263a5c05017777");
});

test("the dividend run the site features is on the version new raises use, and matches its evidence folder", () => {
  assert.equal(flapDemo, flapRuns[23]);
  assert.equal(matchedDividends, 5);
  assert.equal(flapDemo.version, record.cipherraise.version);
  assert.equal(flapDemo.factory, record.cipherraise.launcherFactory);
  assert.equal(flapDemo.quoteToken, record.cipherraise.confidentialQuoteToken);
  const addresses = evidence("testnet-run-23-dividends", "addresses.json");
  for (const key of ["launcher", "token", "shareToken", "taxVault"] as const) {
    assert.equal(flapDemo[key].toLowerCase(), addresses[key].toLowerCase(), key);
  }
  assert.deepEqual(flapDemo.wallets, addresses.wallets);
  const sent: { step: string; status: string; hash: string }[] = evidence("testnet-run-23-dividends", "transactions.json");
  for (const [step, hash] of Object.entries(flapDemo.txHashes)) {
    assert.equal(sent.find(tx => tx.step === step && tx.status === "ok")?.hash, hash, step);
  }
});

test("the OpenFour trail follows all recorded milestones and pairs shares with unused quote claims", () => {
  const source = new URL("../../../evidence/testnet-run-7-openfour/transactions.json", import.meta.url);
  const receipts: { step: string; status: string; hash: string }[] = JSON.parse(readFileSync(source, "utf8"));
  const trail = RUN_SEVEN.flatMap(step => step.receipts.map(([, key]) => realHashes[key]));
  const expected = receipts.filter(tx => tx.status === "ok" && Object.hasOwn(record.openfour.run.txHashes, tx.step));
  assert.equal(new Set(trail).size, 14);
  const addresses = JSON.parse(readFileSync(new URL("./addresses.json", source), "utf8"));
  const original = record.openfour.previousFactories.openfour_v1_1_0;
  assert.equal(record.openfour.run.version, original.version);
  assert.equal(record.openfour.run.factory, addresses.factory);
  assert.equal(original.launcherFactory, addresses.factory);
  assert.notEqual(record.openfour.launcherFactory, original.launcherFactory);
  assert.deepEqual(record.openfour.run.wallets, addresses.wallets);
  assert.deepEqual(trail, expected.map(tx => tx.hash));
});

const evidence = (dir: string, name: string) => JSON.parse(readFileSync(new URL(`../../../evidence/${dir}/${name}`, import.meta.url), "utf8"));

test("the module trails follow every step of their raises, and the main one is on the version new raises use", () => {
  assert.equal(modules.version, record.openfour.version);
  assert.equal(modules.factory, record.openfour.launcherFactory);
  for (const [run, trail, dir, steps] of [
    [thirteen, RUN_THIRTEEN, "testnet-run-13-openfour-modules", 15],
    [modules, RUN_TWENTY_TWO, "testnet-run-22-openfour-modules", 14],
  ] as const) {
    const addresses = evidence(dir, "addresses.json");
    for (const key of ["factory", "core", "launcher", "wallets", "token", "shareToken"] as const) assert.deepEqual(run[key], addresses[key], key);
    const hashes = trail.flatMap(step => step.receipts.map(([, key]) => realHashes[key]));
    assert.equal(hashes.length, steps);
    const own = evidence(dir, "transactions.json").filter((tx: { step: string }) =>
      Object.hasOwn(run.txHashes, tx.step) && !/^(openCurve|outsider)\./.test(tx.step));
    assert.deepEqual(hashes, own.map((tx: { hash: string }) => tx.hash));
  }
});

test("each current run repeats its evidence folder and used the factory new raises use", () => {
  const dirs = {
    run16: "testnet-run-16-oversubscribed", run17: "testnet-run-17-sealed-refund", run18: "testnet-run-18-sealed-crowd-miss",
    run19: "testnet-run-19-crowd", run20: "testnet-run-20-openfour-oversubscribed", run21: "testnet-run-21-openfour-refund",
  };
  assert.deepEqual(Object.keys(currentRuns), Object.keys(dirs));
  for (const [id, dir] of Object.entries(dirs) as [keyof typeof dirs, string][]) {
    const run = currentRuns[id];
    const deployed = run.kind === "flap" ? record.cipherraise : record.openfour;
    assert.equal(run.version, deployed.version, id);
    assert.equal(run.factory, deployed.launcherFactory, id);
    assert.equal(run.launcher, evidence(dir, "addresses.json").launcher, id);
    const all: { step: string; status: string; hash: string }[] = evidence(dir, "transactions.json");
    for (const [step, hash] of Object.entries(run.txHashes)) assert.equal(all.find(t => t.step === step && t.status === "ok")?.hash, hash, `${id} ${step}`);
    const settled = run.outcome === "Refunded" ? "refund" : "claimTo";
    assert.equal(Object.keys(run.txHashes).filter(step => step.endsWith(`.${settled}`)).length, run.wallets.length, id);
  }
});

test("the run with a private list repeats its evidence folder, and its Proof row says what the chain shows", () => {
  const dir = "testnet-run-29-private-list";
  assert.equal(privateList.factory, LIST_FACTORY_ADDRESS);
  const addresses = evidence(dir, "addresses.json");
  for (const key of ["factory", "launcher", "wallets"] as const) assert.deepEqual(privateList[key], addresses[key], key);
  const sent: { step: string; status: string; hash: string }[] = evidence(dir, "transactions.json");
  for (const [step, hash] of Object.entries(privateList.txHashes)) assert.equal(sent.find(t => t.step === step && t.status === "ok")?.hash, hash, step);
  for (const step of ["join", "contribute", "claimTo", "dividend"]) {
    assert.equal(Object.keys(privateList.txHashes).filter(name => name.endsWith(`.${step}`)).length, 5, step);
  }
  const row = buildProofRows(realHashes).find(({ id }) => id === "private-list");
  assert.equal(row?.status, "testnet");
  for (const n of [1, 2, 3, 4, 5]) assert.ok(row.receipts.some(({ hash }) => hash === privateList.txHashes[`wallet${n}.join`]), `wallet ${n}`);
  assert.match(row.note, /scripted wallets/);
});

test("the private-list run that our hosted keeper settled repeats its evidence folder, and its Proof row links the keeper's four calls", () => {
  const dir = "testnet-run-30-private-list-keeper";
  assert.equal(keeperList.factory, LIST_FACTORY_ADDRESS);
  const addresses = evidence(dir, "addresses.json");
  for (const key of ["factory", "launcher", "wallets"] as const) assert.deepEqual(keeperList[key], addresses[key], key);
  const sent: { step: string; wallet: string; status: string; hash: string }[] = evidence(dir, "transactions.json");
  for (const [step, hash] of Object.entries(keeperList.txHashes)) assert.equal(sent.find(t => t.step === step && t.status === "ok")?.hash, hash, step);
  const row = buildProofRows(realHashes).find(({ id }) => id === "hosted-keeper");
  assert.equal(row?.status, "testnet");
  for (const step of ["close", "finalize", "finalizeUnwrap", "launch"]) {
    assert.equal(sent.find(t => t.step === step)?.wallet, "keeper", step);
    assert.ok(row.receipts.some(({ hash }) => hash === keeperList.txHashes[step]), step);
  }
});

test("the run with hidden price limits repeats its evidence folder, and its Proof row names no wallet that lost", () => {
  const dir = "testnet-run-27-hidden-limits";
  assert.equal(hiddenLimits.factory, PRICE_FACTORY_ADDRESS);
  const addresses = evidence(dir, "addresses.json");
  for (const key of ["factory", "launcher", "wallets"] as const) assert.deepEqual(hiddenLimits[key], addresses[key], key);
  const sent: { step: string; status: string; hash: string }[] = evidence(dir, "transactions.json");
  for (const [step, hash] of Object.entries(hiddenLimits.txHashes)) assert.equal(sent.find(t => t.step === step && t.status === "ok")?.hash, hash, step);
  for (const step of ["setMaxPrice", "contribute", "claimTo", "dividend"]) {
    assert.equal(Object.keys(hiddenLimits.txHashes).filter(name => name.endsWith(`.${step}`)).length, 5, step);
  }
  const row = buildProofRows(realHashes).find(({ id }) => id === "hidden-limits");
  assert.equal(row?.status, "testnet");
  // All five claims are listed alike, so the row itself does not point at the wallet that was priced out.
  for (const n of [1, 2, 3, 4, 5]) assert.ok(row.receipts.some(({ hash }) => hash === hiddenLimits.txHashes[`wallet${n}.claimTo`]), `wallet ${n}`);
  assert.doesNotMatch(`${row.claim} ${row.note}`, /wallet [1-5A-E]\b/i);
});

test("a failed raise on the current version published a zero, and an oversubscribed one its real total", () => {
  for (const id of ["run17", "run18", "run21"] as const) {
    assert.equal(currentRuns[id].outcome, "Refunded");
    assert.equal(currentRuns[id].revealedTotal, "0");
  }
  for (const id of ["run16", "run20"] as const) assert.ok(BigInt(currentRuns[id].revealedTotal) > BigInt(currentRuns[id].hardCap), id);
  assert.ok(currentRuns.run18.wallets.length < currentRuns.run18.minContributors);
  assert.ok(currentRuns.run17.wallets.length >= currentRuns.run17.minContributors);
});

test("the walkthrough follows one recorded launch through both dividend receipts in order", () => {
  const source = new URL("../../../evidence/testnet-run-4-full-flow/transactions.json", import.meta.url);
  const receipts: { status: string; hash: string }[] = JSON.parse(readFileSync(source, "utf8"));
  const trail = RUN_FOUR.flatMap((step) => step.receipts.map(([, key]) => realHashes[key]));
  assert.deepEqual(trail, receipts.filter((tx) => tx.status === "success").map((tx) => tx.hash));
  assert.ok(buildProofRows(realHashes).some((r) => r.status === "open" && r.claim.includes("dividends")));
});

test("the app and contract deployment records agree", () => {
  const source = new URL("../../../contracts/deployments/bsc-testnet.json", import.meta.url);
  assert.deepEqual(record, JSON.parse(readFileSync(source, "utf8")));
});

test("the launch abort and the stalled close each cite their own abort and refund", () => {
  const rows = buildProofRows(realHashes);
  const abort = rows.find((row) => row.claim.includes("abortLaunch"));
  assert.equal(abort?.status, "testnet");
  assert.deepEqual(abort.receipts.map(r => r.hash), [realHashes.abortLaunch, realHashes.abortLaunchRefund]);
  const stalled = rows.find((row) => row.claim.includes("abortStalledClose"));
  assert.equal(stalled?.status, "testnet");
  assert.deepEqual(stalled.receipts.map(r => r.hash), [
    "0xb3c251924fcb6588d6b6cfd062520fb2e62c52c353fc9accb05f4225a638ae6b",
    "0x2087a766845ede8bedab10d46495b072917d5126e6a54671e59c1b8ee80630ee",
  ]);
});

test("the OpenFour fork row cites run 7's launch and all three leftover claims", () => {
  const source = new URL("../../../evidence/testnet-run-7-openfour/transactions.json", import.meta.url);
  const transactions: { step: string; status: string; hash: string }[] = JSON.parse(readFileSync(source, "utf8"));
  const expected = transactions.filter((t) => t.status === "ok" && (t.step === "launch" || t.step.endsWith(".claimLeftoverTo")));
  assert.equal(expected.length, 4);
  const row = buildProofRows(realHashes).find((r) => r.claim.includes("OpenFour fork"));
  assert.equal(row?.status, "testnet");
  assert.deepEqual(row.receipts.map(r => r.hash), expected.map((tx) => tx.hash));
});

test("the ledger links only the matched contracts from the current deployments", () => {
  const rows = buildProofRows(realHashes, undefined, verifiedSources(record));
  assert.deepEqual(problems(rows), []);
  const links = rows.flatMap(row => row.links ?? []);
  const expected = [
    ...Object.values<{ address: string }>(record.cipherraise.verification.contracts).map(c => c.address),
    record.openfour.launcherFactory,
    record.openfour.launcherImplementation,
    record.openfour.wbnbQuoteAdapter,
    ...Object.values<{ address: string }>(record.priceLimit.verification.contracts).map(c => c.address),
    ...Object.values<{ address: string }>(record.whitelist.verification.contracts).map(c => c.address),
  ];
  assert.deepEqual(links.map(link => link.url).sort(), expected.map(a => `https://repo.sourcify.dev/97/${a}`).sort());
});

test("every transaction key a testnet row names exists in the deployment record", () => {
  for (const spec of PROOF_SPECS) {
    if (spec.evidence.kind !== "tx") continue;
    for (const [label, key] of spec.evidence.receipts) {
      assert.ok(label.trim(), `missing receipt label: ${key}`);
      assert.ok(realHashes[key], `missing in bsc-testnet.json: ${key}`);
    }
  }
});

test("a testnet row without a hash is reported", () => {
  const specs: ProofSpec[] = [
    { claim: "Launches", status: "testnet", evidence: { kind: "tx", receipts: [["Launch", "absent"]] } },
  ];
  const found = problems(buildProofRows({}, specs));
  assert.equal(found.length, 1);
  assert.match(found[0], /no transaction hash/);
});

test("a malformed hash is reported", () => {
  const specs: ProofSpec[] = [
    { claim: "Launches", status: "testnet", evidence: { kind: "tx", receipts: [["Launch", "bad"]] } },
  ];
  const found = problems(buildProofRows({ bad: "0x1234" }, specs));
  assert.match(found.join("\n"), /malformed hash/);
});

test("a tests row without a file and an open row without a reason are reported", () => {
  const rows = [
    { claim: "A", status: "tests" as const, receipts: [] },
    { claim: "B", status: "open" as const, receipts: [] },
  ];
  const found = problems(rows);
  assert.equal(found.length, 2);
});

test("a verification row with no links is reported, and the record lists nine verified contracts", () => {
  const found = problems(buildProofRows(realHashes, undefined, { contracts: {} }));
  assert.equal(found.length, 1);
  assert.match(found[0], /no transaction hash/);
  assert.equal(Object.keys(record.cipherraise.verification.contracts).length, 9);
});

test("the ledger shows all three labels and never calls an open claim proven", () => {
  const rows = buildProofRows(realHashes, undefined, record.cipherraise.verification);
  const labels = new Set(rows.map((r) => r.status));
  assert.deepEqual([...labels].sort(), ["open", "testnet", "tests"]);
  for (const row of rows.filter((r) => r.status === "open")) assert.equal(row.receipts.length, 0);
});

test("the minimum-crowd rows cite the recorded v3.2.0 runs that met and missed it", () => {
  const recorded = (dir: string, steps: string[]) => {
    const all: { step: string; status: string; hash: string }[] =
      JSON.parse(readFileSync(new URL(`../../../evidence/${dir}/transactions.json`, import.meta.url), "utf8"));
    return steps.map((step) => all.find((t) => t.step === step && t.status === "ok")?.hash);
  };
  const rows = buildProofRows(realHashes);
  const met = rows.find((r) => r.title === "Minimum crowd met on v3.2.0");
  const missed = rows.find((r) => r.title === "Minimum crowd missed on v3.2.0");
  assert.equal(met?.status, "testnet");
  assert.equal(missed?.status, "testnet");
  assert.deepEqual(met.receipts.map((r) => r.hash), recorded("testnet-run-11-crowd", ["close", "confirmCrowd", "finalize", "launch"]));
  assert.deepEqual(missed.receipts.map((r) => r.hash),
    recorded("testnet-run-12-crowd-miss", ["close", "confirmCrowd", "wallet1.refund", "wallet2.refund", "wallet3.refund"]));
});

test("the large-crowd row cites Run 14 and says the fifty wallets are ours", () => {
  const all: { step: string; status: string; hash: string }[] =
    JSON.parse(readFileSync(new URL("../../../evidence/testnet-run-14-large-crowd/transactions.json", import.meta.url), "utf8"));
  const row = buildProofRows(realHashes).find((r) => r.title === "Large crowd: 50 test wallets");
  assert.equal(row?.status, "testnet");
  assert.deepEqual(row.receipts.map((r) => r.hash),
    ["wallet1.contribute", "wallet50.contribute", "confirmCrowd", "finalize", "launch", "wallet50.claimTo"].map((step) =>
      all.find((t) => t.step === step && t.status === "ok")?.hash));
  assert.match(row.note!, /One operator, 50 scripted wallets/);
  assert.equal(all.filter((t) => t.step.endsWith(".contribute") && t.status === "ok").length, 50);
  assert.equal(all.filter((t) => t.step.endsWith(".claimTo") && t.status === "ok").length, 50);
});

test("the module rows cite the recorded run where our fork's Core ran both modules and refused an outside buy", () => {
  const all: { step: string; status: string; hash: string }[] =
    JSON.parse(readFileSync(new URL("../../../evidence/testnet-run-22-openfour-modules/transactions.json", import.meta.url), "utf8"));
  const hash = (step: string, status = "ok") => all.find((t) => t.step === step && t.status === status)?.hash;
  const rows = buildProofRows(realHashes);
  const ran = rows.find((r) => r.title === "Our modules ran inside OpenFour's Core");
  const refused = rows.find((r) => r.title === "Outside buyer refused");
  assert.equal(ran?.status, "testnet");
  assert.equal(refused?.status, "testnet");
  assert.deepEqual(ran.receipts.map((r) => r.hash), ["create", "close", "launch"].map((s) => hash(s)));
  assert.deepEqual(refused.receipts.map((r) => r.hash), [hash("openCurve.createToken"), hash("outsider.buy", "refused")]);
  assert.match(refused.note ?? "", /second token/);
});

test("the supply row cites Run 25, which sold 800 million of 1 billion tokens on the version new raises use", () => {
  const dir = "testnet-run-25-mainnet-supply";
  const addresses = evidence(dir, "addresses.json");
  for (const key of ["factory", "core", "launcher", "wallets", "token", "shareToken"] as const) assert.deepEqual(supply[key], addresses[key], key);
  assert.equal(supply.factory, record.openfour.launcherFactory);
  assert.equal(BigInt(supply.saleAmount), 800_000_000n * 10n ** 18n);
  assert.equal(BigInt(supply.totalSupply), 1_000_000_000n * 10n ** 18n);
  const row = buildProofRows(realHashes).find((r) => r.id === "mainnet-supply");
  assert.equal(row?.status, "testnet");
  const all: { step: string; status: string; hash: string }[] = evidence(dir, "transactions.json");
  assert.deepEqual(row.receipts.map((r) => r.hash), ["create", "finalize", "launch"].map((step) => all.find((t) => t.step === step && t.status === "ok")?.hash));
  assert.match(row.claim, /800 million of 1 billion/);
  assert.match(row.note!, /Our fork, not Four\.meme production/);
});

test("the validator row cites Run 28, where Core refused a token whose modules named two raises", () => {
  const dir = "testnet-run-28-preset-validator";
  const row = buildProofRows(realHashes).find((r) => r.id === "preset-validator");
  assert.equal(row?.status, "testnet");
  const all: { step: string; status: string; hash: string }[] = evidence(dir, "transactions.json");
  const hash = (step: string, status = "ok") => all.find((t) => t.step === step && t.status === status)?.hash;
  assert.deepEqual(row.receipts.map((r) => r.hash), [record.openfour.sealedPreset.txHashes.presetValidator, hash("launch"), hash("mismatched.createToken", "refused")]);
  const checks = readFileSync(new URL(`../../../evidence/${dir}/modules-checked.txt`, import.meta.url), "utf8");
  assert.match(checks, /DifferentRaises\(this raise, the other raise\) \(simulated\): yes/);
  assert.match(row.note!, /Our fork, not Four\.meme production/);
  assert.match(row.note!, /failed on BscScan/);
});

test("the test on Four.meme's own contracts is not shown as a testnet run or an approval", () => {
  const row = buildProofRows(realHashes).find((r) => r.path?.endsWith("OpenFourOfficialCore.fork.t.sol"));
  assert.equal(row?.status, "tests");
  assert.match(row.note!, /not that Four\.meme approved/);
});

test("the gas row cites Run 14 contributions and claims, and matches the recorded comparison", () => {
  const dir = "testnet-run-14-large-crowd";
  const row = buildProofRows(realHashes).find((r) => r.id === "gas-and-logs");
  assert.equal(row?.status, "testnet");
  const all: { step: string; status: string; hash: string }[] = evidence(dir, "transactions.json");
  assert.deepEqual(row.receipts.map((r) => r.hash),
    ["wallet1.contribute", "wallet50.contribute", "wallet1.claimTo", "wallet50.claimTo"].map((step) => all.find((t) => t.step === step && t.status === "ok")?.hash));
  const compared = readFileSync(new URL(`../../../evidence/${dir}/gas-and-logs.txt`, import.meta.url), "utf8");
  assert.match(compared, /contribute \(0x\w{8}\): 50 wallets, 49 compared, no unexplained difference/);
  assert.match(row.claim, /49 of 50 contributions/);
  assert.match(row.note!, /accepted contributions only/i);
});

test("the shared price and the shared amount cite their own receipts", () => {
  const rows = buildProofRows(realHashes);
  const price = rows.findIndex(row => row.id === "one-price");
  assert.ok(price >= 8, "the first eight rows stay as they are");
  assert.deepEqual(rows[price].receipts.map(r => r.hash),
    ["run14.launch", "run15.C.launch", "run16.launch", "run19.launch", "run23.launch"].map(key => realHashes[key]));
  const shared = rows.find(row => row.id === "shared-view");
  const { share, stop } = evidence("testnet-run-26-shared-view", "addresses.json");
  assert.deepEqual(shared?.receipts.map(r => r.hash), [share, stop]);
});
