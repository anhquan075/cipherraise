// The hosted keeper: a Supabase Edge Function that pg_cron calls every minute. Setup: docs/keeper.md.
//   GET   status: is it running, and which address pays the gas
//   POST  one pass
// Both need a fresh signature that only the database can make (guard.ts). A request's body and URL are never read,
// so a caller cannot choose a raise, an amount or an address.
// Every call it makes is one that anyone may make. Its wallet only pays gas. The key is created here on the first
// pass and kept in Supabase Vault: no person or repository ever holds it.
import postgres from "postgres";
import { createPublicClient, createWalletClient, http, type Address, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { LAUNCHER_CREATED_EVENT, errorText, log, sleep, stepLauncher, type Ctx } from "../_shared/keeper-step.ts";
import { createGuard } from "./guard.ts";
import { runPass } from "./pass.ts";
import { publicDecrypt } from "./public-decrypt.ts";

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void };

const RPC = "https://bsc-testnet-rpc.publicnode.com";
const KMS_VERIFIER: Address = "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB";
const LOG_RANGE = 10_000n;
const LOW_GAS_WEI = 5_000_000_000_000_000n;

const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
const transport = http(RPC, { timeout: 10_000 });
const publicClient = createPublicClient({ chain: bscTestnet, transport, batch: { multicall: true } });
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "cache-control": "no-store", "x-content-type-options": "nosniff" },
  });

async function secret(name: string): Promise<string | undefined> {
  const [row] = await sql`select decrypted_secret from vault.decrypted_secrets where name = ${name}`;
  return row?.decrypted_secret;
}

/** The gas wallet. The caller holds the lease, so two passes can never both create one. */
async function gasWallet() {
  let key = await secret("keeper_key");
  if (!key) {
    key = generatePrivateKey();
    await sql`select vault.create_secret(${key}, 'keeper_key', 'Gas wallet of the CipherRaise keeper (BSC Testnet)')`;
  }
  return privateKeyToAccount(key as Hex);
}

/** Saves raises created since the last pass. A range the node has dropped is skipped: add such a raise by hand. */
async function discover(factory: Address, from: bigint) {
  const latest = await publicClient.getBlockNumber();
  if (from > latest) return;
  const to = from + LOG_RANGE - 1n < latest ? from + LOG_RANGE - 1n : latest;
  const logs = await publicClient
    .getLogs({ address: factory, event: LAUNCHER_CREATED_EVENT, fromBlock: from, toBlock: to })
    .catch((err) => {
      if (!/pruned/i.test(errorText(err))) throw err;
      log(`blocks ${from}-${to} are no longer on this node; skipping them`);
      return [];
    });
  for (const { args } of logs) {
    await sql`insert into keeper.raises (launcher) values (${args.launcher!.toLowerCase()}) on conflict do nothing`;
  }
  await sql`update keeper.factories set from_block = ${(to + 1n).toString()} where factory = ${factory}`;
}

async function pass() {
  // One pass at a time. The lease outlives the longest pass the platform allows.
  const [config] = await sql`
    update keeper.config set lease_until = now() + interval '160 seconds'
    where not paused and lease_until < now() returning only_row`;
  if (!config) return { skipped: true };
  try {
    const account = await gasWallet();
    const walletClient = createWalletClient({ account, chain: bscTestnet, transport });
    const errors: string[] = [];
    for (const { factory, from_block } of await sql`select factory, from_block from keeper.factories`) {
      await discover(factory, BigInt(from_block)).catch((err) => errors.push(`discovery in ${factory}: ${errorText(err)}`));
    }

    const decryptPublicValues = async (handles: Hex[]) => {
      const context = await publicClient.readContract({
        address: KMS_VERIFIER,
        abi: [{ type: "function", name: "getCurrentKmsContextId", stateMutability: "view", inputs: [], outputs: [{ type: "bytes32" }] }],
        functionName: "getCurrentKmsContextId",
      });
      return publicDecrypt(handles, context, { fetch: (url, init) => fetch(url, init), sleep });
    };
    const ctx = { publicClient, walletClient, sdk: { decryption: { decryptPublicValues } }, immutables: new Map() } as unknown as Ctx;
    const raises = await sql`
      select launcher, failures from keeper.raises
      where not ignored and not finished and next_attempt_at <= now() order by next_attempt_at limit 10`;

    const result = await runPass({
      raises: raises as unknown as { launcher: Address; failures: number }[],
      now: Date.now,
      step: (launcher) => {
        ctx.chainNow = undefined;
        return stepLauncher(ctx, launcher);
      },
      save: async (launcher, v) => {
        if (v.error) errors.push(`${launcher}: ${v.error}`);
        await sql`
          update keeper.raises set next_attempt_at = ${new Date(v.nextAttemptAt)}, failures = ${v.failures},
            finished = ${v.finished}, last_error = ${v.error} where launcher = ${launcher}`;
      },
    });
    const balance = await publicClient.getBalance({ address: account.address });
    await sql`
      update keeper.config set last_pass_at = now(), address = ${account.address}, low_gas = ${balance < LOW_GAS_WEI},
        last_error = ${errors.join("; ").slice(0, 500) || null}`;
    return result;
  } finally {
    await sql`update keeper.config set lease_until = now()`;
  }
}

async function status() {
  const [c] = await sql`
    select address, paused, low_gas, last_pass_at, last_error, last_pass_at > now() - interval '5 minutes' as recent,
      (select count(*)::int from keeper.raises where not ignored and not finished) as watching from keeper.config`;
  return {
    ok: Boolean(c!.recent) && !c!.paused && !c!.low_gas,
    address: c!.address, paused: c!.paused, lowGas: c!.low_gas, lastPassAt: c!.last_pass_at, watching: c!.watching, lastError: c!.last_error,
  };
}

const guard = createGuard({ loadSecret: () => secret("keeper_cron"), now: Date.now });

Deno.serve(async (req) => {
  try {
    const refused = await guard(req);
    if (refused) return json(refused, { error: "refused" });
    return json(200, req.method === "GET" ? await status() : await pass());
  } catch (err) {
    log(errorText(err));
    return json(500, { error: "failed" });
  }
});
