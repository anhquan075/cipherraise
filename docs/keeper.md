# CipherRaise Keeper

The keeper is a long-running process that moves every raise forward by making the contract calls anyone is allowed to make. Without it, a raise sits at the close, the reveal, or the launch until someone clicks a button in the app. With it, a raise goes from open to launched with nobody present.

It holds no special rights. Every call it makes is permissionless, and the wallet it uses only pays gas. Source: [`scripts/keeper.ts`](../scripts/keeper.ts), one step of a raise in [`keeper-step.ts`](../supabase/functions/_shared/keeper-step.ts), decisions in [`keeper-decision.ts`](../supabase/functions/_shared/keeper-decision.ts), container in [`scripts/keeper.Dockerfile`](../scripts/keeper.Dockerfile).

## What it does for each raise

| Raise state | Keeper action |
|---|---|
| Open, deadline not reached | Wait. |
| Open, deadline passed | `close()`. |
| CheckingCrowd (`v3.2.0` raises only) | Ask Zama for the public decryption of `nonzeroCount`, then `confirmCrowd(count, proof)`. Falls back to `abortStalledClose()` after 7 days (`CLOSE_TIMEOUT`). |
| Closing | Ask Zama for the public decryption of the result (the pool total, or a zero when a minimum was missed), then `finalize(total, proof)`. A price-limit raise (`price-v0.1.0`) opens two values with one proof, the price level and the demand at it: `finalize(level, demand, proof)`. If that has failed for 7 days (`CLOSE_TIMEOUT`) for any reason other than the RPC being unreachable, call `abortStalledClose()` so contributors can take refunds. |
| Unwrapping | `finalizeUnwrap` on the quote token until the pooled quote arrives, then `launch()`. If the contract has been rejecting the launch (or unwrap remains stalled on a `CancellableConfidentialQuoteToken` v2 wrapper) for 24 hours after the reveal (`ABORT_LAUNCH_DELAY`), call `abortLaunch()`. A network failure never triggers the abort: the keeper backs off and tries again, because an abort is final. |
| Launched | Every `KEEPER_VAULT_SYNC_MS`, simulate `syncRevenue()` on the tax vault and send it only if it would add revenue. |
| Refunding | Nothing. Each contributor pulls their own refund. |

Before it sends `launch`, the keeper simulates the call, so a launch that would revert costs no gas; the failure only backs off and retries, and once the 24-hour window has passed it falls through to `abortLaunch()`. Failed calls back off exponentially up to 5 minutes. Only short messages that cannot contain the key are logged. The keeper warns once an hour when its wallet holds less than 0.02 tBNB.

## Run it

```bash
# One pass over every raise, then exit
PRIVATE_KEY_FILE=/path/to/key ./node_modules/.bin/tsx scripts/keeper.ts

# Stay running
PRIVATE_KEY_FILE=/path/to/key KEEPER_STATE_FILE=./keeper-state.json ./node_modules/.bin/tsx scripts/keeper.ts --watch

# One launcher only
LAUNCHER_ADDR=0x... PRIVATE_KEY_FILE=/path/to/key ./node_modules/.bin/tsx scripts/keeper.ts --watch
```

`./node_modules/.bin/tsx scripts/keeper.ts --help` lists every variable. The ones that matter in practice:

| Variable | Use |
|---|---|
| `PRIVATE_KEY_FILE` | Path to a file holding a funded BSC Testnet key. Use this, not `PRIVATE_KEY`. |
| `KEEPER_STATE_FILE` | Remembers how far the launcher scan got, so a restart does not rescan. |
| `KEEPER_EXTRA_LAUNCHERS` | Comma-separated launcher addresses to always watch. |
| `KEEPER_IGNORE_LAUNCHERS` | Comma-separated launcher addresses to skip (defaults to Raise B `0xC48b130D11f284FF9964A63F238cc8E69f71D446`, the raise used for the stalled-close test, which ran on 26 Dec 2026 and is now refunding). |
| `KEEPER_LOOKBACK_DAYS` | How far back the first scan looks when there is no saved cursor (default 7). |
| `KEEPER_HEALTH_PORT` | Serves `GET /healthz` on this port. |
| `BSC_TESTNET_RPC_URL` | RPC endpoint. Use an archive node for anything older than about half a day. |

### The key

The key never goes in the repository, the image or the logs. Create a dedicated wallet for the keeper and send it a small amount of tBNB; it needs nothing else. Mount the key as a file or use the host's secret store.

### Container

```bash
docker build -f scripts/keeper.Dockerfile -t cipherraise-keeper .
docker run -d --name cipherraise-keeper --restart unless-stopped \
  -v /path/to/secret/keeper-key:/run/secrets/keeper_key:ro \
  -v cipherraise-keeper-data:/data \
  -p 127.0.0.1:8080:8080 \
  cipherraise-keeper
```

The image runs as a non-root user and contains no key. Its health check calls `/healthz`, which answers 503 if no pass has finished within six poll intervals (at least two minutes).

## The hosted keeper (Supabase)

A Supabase Edge Function, [`supabase/functions/keeper`](../supabase/functions/keeper/index.ts), runs the same step code as the container. The database calls it every minute. It watches the factories in `keeper.factories`: the Flap launcher factory, the [price-limit](price-limit.md) one and the [private-list](private-whitelist.md) one. OpenFour raises are not covered.

- **A pass is short.** It sends at most three transactions, starts nothing new after 45 seconds, and leaves the rest for the next minute. A lease in the database keeps two passes from overlapping.
- **It asks Zama's relayer directly** instead of loading the full SDK, which does not fit the function's CPU limit. The contract checks the returned proof, so a wrong answer reverts and changes nothing.

### Who can call it

| Protection | What it does |
|---|---|
| Gateway token | Supabase turns away a request without a project token before the function starts. That token is not a secret, so it is only the outer door. |
| Signed calls | The database signs the current time with a secret in Supabase Vault. The function accepts a signature for two minutes. The secret is never sent, and it changes every month. |
| No browsers | A request with an `Origin` or `Sec-Fetch-Site` header is refused, and no answer from the function allows another site to read it. |
| No input | The function never reads a request's body or address, so a caller cannot pick a raise, an amount or a recipient. |
| No public data | Status needs a signature too. The `keeper` tables are outside the API and closed to the API roles. |
| Its own key | The function made its wallet's key and keeps it in Vault. No person, file or log has held it. The wallet only pays testnet gas and holds little. |

What this does not cover: anyone who can push to `main`, or who administers the Supabase project, can change the function and so reach its key. Anyone can create raises, and each one costs the keeper some gas, so the wallet can be drained of its test BNB that way. Raises can still be moved forward by hand if that happens.

### Operate it

Run these in the project's SQL editor.

```sql
-- Is it running? last_pass_at should be under two minutes old. low_gas means: send test BNB to address.
select address, paused, low_gas, last_pass_at, last_error from keeper.config;
select * from keeper.raises order by next_attempt_at;

-- Which factories it watches, and the next block it will read for each.
select * from keeper.factories;

-- Pause it before a recorded run or a timing test, or hold back one raise (lower-case address).
update keeper.config set paused = true;
insert into keeper.raises (launcher, ignored, note) values ('0x...', true, 'why')
  on conflict (launcher) do update set ignored = true, note = excluded.note;
```

A free Supabase project can be paused after a week of low activity. Whether this schedule counts as activity is not something we have confirmed, so check `last_pass_at` now and then.

### Deploy it

A push to `main` runs the tests in GitHub Actions. When they pass, the last job applies new files in `supabase/migrations`, deploys the function and checks that it still refuses a call without a token. The two test jobs that read a public RPC through Foundry report but do not hold back a deploy.

The job needs one repository secret, `SUPABASE_ACCESS_TOKEN`. Without it the job says so and deploys nothing. Create the token under Account, Access Tokens in Supabase. If your account offers scoped tokens, limit it to this project with write access to the database and Edge Functions and read access to the project and its pooling settings; a classic token reaches every project in the account. Keep **Deploy to production** off in Supabase's own GitHub integration, or two systems will deploy at once.

To check a deploy, look for a higher version number on `keeper` under Edge Functions in the dashboard, then for a `last_pass_at` later than the deploy and an empty `last_error` in the query above. To undo one, revert the commit and push.

A new project also needs this once, after the migrations. The gateway token is the project's `anon` key.

```sql
select vault.create_secret('https://<project>.supabase.co/functions/v1/keeper', 'keeper_url');
select vault.create_secret('<anon key>', 'keeper_gateway_token');
insert into keeper.config default values;
insert into keeper.factories (factory, from_block) values ('<launcher factory>', <recent block>);
select cron.schedule('keeper', '* * * * *', 'select keeper.tick()');
select cron.schedule('keeper-rotate-secret', '41 4 1 * *', 'select keeper.rotate_secret()');
select cron.schedule('keeper-tidy', '17 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);
```

Wait for one pass, then send test BNB to `keeper.config.address`.

## Limits to know

- **Public RPC history.** The default public node keeps roughly the last half day of blocks and refuses log ranges wider than 10,000 blocks. The keeper scans in 10,000-block steps and skips pruned ranges with a warning. A raise created longer ago than the node remembers is not found by the scan, so list it in `KEEPER_EXTRA_LAUNCHERS`, or point `BSC_TESTNET_RPC_URL` at an archive node.
- **The `blockNumber` in `apps/web/src/data/bsc-testnet.json`** is not a usable start for the scan (it is far below the chain head), so the keeper does not use it.
- **The `Unwrapping` stall has no on-chain exit on `v3.0.0` raises.** There, if `finalizeUnwrap` never completes, the keeper keeps retrying but no call can unblock the raise. Raises on cancellable wrappers (`v3.2.0` and later) recover through `abortLaunch()`. See [mainnet readiness](mainnet-readiness.md).
- **One keeper, one wallet.** Running two against the same raise is safe (each call is idempotent and a second caller's call simply reverts), but they will spend gas racing each other.

## What was verified, and what was not

Verified:

- Price-limit raises only on a local copy of BSC Testnet, on 29 Dec 2026, with Zama's local test contracts: the step code took one, and a `v3.3.0` raise beside it, from the deadline to launch.
- **The hosted keeper takes price-limit raises to launch on BSC Testnet.** On 1 Jan 2027 it sent close, finalize, finalizeUnwrap and launch for [Run 27](../evidence/testnet-run-27-hidden-limits/), a raise with five wallets of ours, within 73 seconds of the end of the sale.
- **The hosted keeper takes private-list raises to launch on BSC Testnet.** On 2 Jan 2027 it sent the same four calls for [Run 30](../evidence/testnet-run-30-private-list-keeper/), a raise with five wallets of ours, within 103 seconds of the end of the sale.
- Run `node --test scripts/*keeper*.test.ts` on Node 22.23.5. The offline step tests exercise simulation, receipt handling and both abort calls with mocked clients. They need no key or network and do not prove hosted recovery.
- `abortStalledClose` still behaves as the keeper expects: `forge test --root contracts --match-test abortStalledClose` passes.
- A real pass against BSC Testnet with an unfunded throwaway key: it found the watched launcher, read it as Refunding, and left it alone. In `--watch` mode `/healthz` returned 200 with the launcher counted, any other path returned 404, and `SIGTERM` stopped it cleanly.
- The filtered install the Dockerfile uses (`pnpm install --frozen-lockfile --filter cipherraise`) works with exactly the files the Dockerfile copies, and the keeper runs from that tree.

- **The hosted keeper took a raise from the end of its sale to launch with nobody present.** On 23 Dec 2026 a scripted wallet of ours funded [a practice raise](https://testnet.bscscan.com/address/0xFca9747535a6abCCeE798B9A551AB1C8D9677f6E) and stopped. The Supabase function sent [close](https://testnet.bscscan.com/tx/0x498a4cb43f716f89a88d1abce06a77bc27e4578734180ea94a7d8b3c8e62b049), [finalize](https://testnet.bscscan.com/tx/0x35467b76769d0d06e6e4a8bea827740eaa514276b215e86e1a42e215f750c936), [finalizeUnwrap](https://testnet.bscscan.com/tx/0xdd5087d85550b1c07c33f73467ceb9261ce104e3b230a9c76fb6ccc004466647) and [launch](https://testnet.bscscan.com/tx/0x9548d55d607627de47dc02af03a01f15d7c22b438b8b2b502817cd6bf7e84850), and the token was live 71 seconds after the sale ended. That run was on an earlier Supabase project. The keeper moved to the current one later that day, with the same code and a new gas wallet. There it took [a second practice raise](https://testnet.bscscan.com/address/0x26D7c08d8638e68A17b62322EDDb1F01E658D8ad), also funded by a scripted wallet of ours, through [close](https://testnet.bscscan.com/tx/0x63e68d52c789deb225b165f063666146476d3a20374cab935dd8d807e653a642), [finalize](https://testnet.bscscan.com/tx/0x39d7ca1bad3d14195e466c28139b9569741ebef46c85504609a3f6aae9d14b38), [finalizeUnwrap](https://testnet.bscscan.com/tx/0xbbbf6a98a06846fbc7d1cdd174e46cf586a83e8beacef8099f7f9ad4d1893ee3) and [launch](https://testnet.bscscan.com/tx/0xeed9bbafd69ddc33fe41aafa6e74dded9e18469dc30915e115699b576d186fd0). The earlier keeper was still running at the time, but all four calls came from the new wallet.
- **The version deployed by GitHub Actions does the same.** On 23 Dec 2026 it took [a practice raise](https://testnet.bscscan.com/address/0x419fb2a5e5F2668C29BE074cc3B5170AD5AcB9c7) through [close](https://testnet.bscscan.com/tx/0x3235228914ae875f70bbb92018ad0b4a0ea280f4a406326a7b7d31def7fad86e), [finalize](https://testnet.bscscan.com/tx/0x5ba94244a4386b795b214a9bb46d4588612e1eb6f5a08943fd597ff3ea1ab090), [finalizeUnwrap](https://testnet.bscscan.com/tx/0xf330d1614f0d8951c1b0303e0340c85bc8e75a6df5503690ecd2bd2105bc6444) and [launch](https://testnet.bscscan.com/tx/0xf5d706892d2089d77a2901217247f2af179fb8f895e87048932cbc314d398419), 73 seconds after the sale ended. A scripted wallet of ours funded it.
- **Two keepers can share a raise.** Minutes earlier, the keeper on the earlier Supabase project sent the first three calls of [another practice raise](https://testnet.bscscan.com/address/0x9c37cE698AF5Cb0922775Fe4434CA10c14CAED8B), and the current one sent [launch](https://testnet.bscscan.com/tx/0x6b86d129ac8110cdde3378c28689e238e167db0b15240f548c24896d9abd06e9).
- The hosted function refused a call with no token, with no signature, with a forged signature and from a website's origin, and the API refused reads of its tables, its vault, its request queue and its schedule.

Not verified:

- **Months of hosted running, and recovery from a reverted launch.** On 19 Dec a local Docker container drove a funded BSC testnet raise from open to launched, using the creator's wallet. The 20 Dec launch abort used a separate script, not the keeper. Do not run a factory-wide keeper while the stalled-close test is pending.
