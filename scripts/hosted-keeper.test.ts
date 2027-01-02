import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import type { StepResult } from "../supabase/functions/_shared/keeper-step.ts";
import { publicDecrypt } from "../supabase/functions/keeper/public-decrypt.ts";
import { runPass, type Saved } from "../supabase/functions/keeper/pass.ts";

const A = "0x00000000000000000000000000000000000000aa";
const B = "0x00000000000000000000000000000000000000bb";
const progressed: StepResult = { kind: "progressed" };

function pass(steps: Record<string, (StepResult | Error)[]>, opts: { failures?: number; tick?: number } = {}) {
  const saved: Record<string, Saved> = {};
  const calls: string[] = [];
  let now = 1_000_000;
  const run = runPass({
    raises: Object.keys(steps).map((launcher) => ({ launcher: launcher as `0x${string}`, failures: opts.failures ?? 0 })),
    now: () => now,
    step: async (launcher) => {
      now += opts.tick ?? 0;
      calls.push(launcher);
      const next = steps[launcher]!.shift();
      assert.ok(next, `unexpected extra step on ${launcher}`);
      if (next instanceof Error) throw next;
      return next;
    },
    save: async (launcher, value) => { saved[launcher] = value; },
  });
  return { run, saved, calls };
}

test("a raise that is still open sleeps until its deadline, and never longer than an hour", async () => {
  const soon = pass({ [A]: [{ kind: "waiting", seconds: 90n }] });
  await soon.run;
  assert.deepEqual(soon.saved[A], { nextAttemptAt: 1_090_000, failures: 0, finished: false, error: null });
  const late = pass({ [A]: [{ kind: "waiting", seconds: 999_999n }] });
  await late.run;
  assert.equal(late.saved[A]!.nextAttemptAt, 1_000_000 + 3_600_000);
});

test("a finished raise is never looked at again", async () => {
  const { run, saved } = pass({ [A]: [{ kind: "done" }] });
  await run;
  assert.equal(saved[A]!.finished, true);
});

test("one raise's failure backs off and does not stop the others", async () => {
  const { run, saved } = pass({ [A]: [new Error("node down")], [B]: [{ kind: "idle" }] }, { failures: 2 });
  assert.equal((await run).errors, 1);
  assert.deepEqual(saved[A], { nextAttemptAt: 1_000_000 + 300_000, failures: 3, finished: false, error: "node down" });
  assert.equal(saved[B]!.nextAttemptAt, 1_000_000 + 600_000);
});

test("a pass stops after three transactions and leaves the raise due", async () => {
  const { run, saved, calls } = pass({ [A]: [progressed, progressed, progressed], [B]: [progressed] });
  assert.equal((await run).transactions, 3);
  assert.deepEqual(calls, [A, A, A]);
  assert.equal(saved[A]!.nextAttemptAt, 1_000_000);
  assert.equal(saved[B], undefined);
});

test("no new step starts once the time budget is used", async () => {
  const { run, calls } = pass({ [A]: [progressed, progressed], [B]: [progressed] }, { tick: 46_000 });
  await run;
  assert.deepEqual(calls, [A]);
});

const handle = `0x${"47".repeat(32)}` as const;
const other = `0x${"48".repeat(32)}` as const;
const context = `0x07${"0".repeat(61)}1` as const;
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

test("public decryption posts the handle, polls the job and packs the proof the contract expects", async () => {
  const seen: [string, string | undefined][] = [];
  const replies = [
    reply(202, { status: "queued", result: { jobId: "job-1" } }),
    reply(202, { status: "queued" }),
    reply(200, { status: "succeeded", result: { decryptedValue: "0".repeat(62) + "2a", signatures: ["aa".repeat(65), "bb".repeat(65)] } }),
  ];
  const result = await publicDecrypt([handle], context, {
    fetch: async (url, init) => { seen.push([String(url), init?.body as string | undefined]); return replies.shift()!; },
    sleep: async () => {},
  });
  assert.equal(result.clearValues[handle], 42n);
  assert.equal(result.decryptionProof, `0x02${"aa".repeat(65)}${"bb".repeat(65)}01${context.slice(2)}`);
  assert.deepEqual(seen, [
    ["https://relayer.testnet.zama.org/v2/public-decrypt", JSON.stringify({ ciphertextHandles: [handle], extraData: `0x01${context.slice(2)}` })],
    ["https://relayer.testnet.zama.org/v2/public-decrypt/job-1", undefined],
    ["https://relayer.testnet.zama.org/v2/public-decrypt/job-1", undefined],
  ]);
});

test("a refused, failed or endless decryption is an error, never a zero", async () => {
  const run = (replies: Response[]) =>
    publicDecrypt([handle], context, { fetch: async () => replies.shift() ?? reply(202, { status: "queued" }), sleep: async () => {} });
  await assert.rejects(run([reply(400, { status: "failed" })]), /relayer refused/);
  await assert.rejects(run([reply(202, { result: { jobId: "j" } }), reply(200, { status: "failed" })]), /decryption failed/);
  await assert.rejects(run([reply(202, { result: { jobId: "j" } })]), /not ready/);
  await assert.rejects(run([reply(202, { result: { jobId: "j" } }), reply(200, { status: "succeeded", result: { decryptedValue: "2a", signatures: [] } })]), /no signatures/);
  const short = { decryptedValue: "0".repeat(62) + "2a", signatures: ["aa".repeat(65)] };
  await assert.rejects(
    publicDecrypt([handle, other], context, {
      fetch: async (url) => (String(url).endsWith("/j") ? reply(200, { status: "succeeded", result: short }) : reply(202, { result: { jobId: "j" } })),
      sleep: async () => {},
    }),
    /different number of values/,
  );
});

test("two values opened together share one request and one proof, in order", async () => {
  let asked = "";
  const words = "0".repeat(63) + "5" + "0".repeat(62) + "2a";
  const result = await publicDecrypt([handle, other], context, {
    fetch: async (url, init) => {
      if (init?.body) asked = String(init.body);
      return String(url).endsWith("/j")
        ? reply(200, { status: "succeeded", result: { decryptedValue: words, signatures: ["aa".repeat(65)] } })
        : reply(202, { result: { jobId: "j" } });
    },
    sleep: async () => {},
  });
  assert.deepEqual(JSON.parse(asked).ciphertextHandles, [handle, other]);
  assert.deepEqual(result.clearValues, { [handle]: 5n, [other]: 42n });
});

test("the migrations add the price-limit and private-list factories Create uses, each from the block it was deployed in", () => {
  const dir = new URL("../supabase/migrations/", import.meta.url);
  const sql = readdirSync(dir).map((name) => readFileSync(new URL(name, dir), "utf8")).join("\n");
  for (const name of ["price-limit", "whitelist"]) {
    const { launcherFactory, blockNumber } = JSON.parse(readFileSync(new URL(`../apps/web/src/data/${name}.json`, import.meta.url), "utf8"));
    assert.ok(sql.includes(`insert into keeper.factories (factory, from_block) values ('${launcherFactory}', ${blockNumber});`), name);
  }
});
