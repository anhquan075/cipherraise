# CipherRaise Keeper

The keeper is a long-running process that moves every raise forward by making the contract calls anyone is allowed to make. Without it, a raise sits at the close, the reveal, or the launch until someone clicks a button in the app. With it, a raise goes from open to launched with nobody present.

It holds no special rights. Every call it makes is permissionless, and the wallet it uses only pays gas. Source: [`scripts/keeper.ts`](../scripts/keeper.ts), decisions in [`scripts/keeper-decision.ts`](../scripts/keeper-decision.ts), container in [`scripts/keeper.Dockerfile`](../scripts/keeper.Dockerfile).

## What it does for each raise

| Raise state | Keeper action |
|---|---|
| Open, deadline not reached | Wait. |
| Open, deadline passed | `close()`. |
| CheckingCrowd (`v3.2.0` raises only) | Ask Zama for the public decryption of `nonzeroCount`, then `confirmCrowd(count, proof)`. Falls back to `abortStalledClose()` after 7 days (`CLOSE_TIMEOUT`). |
| Closing | Ask Zama for the public decryption of the result (the pool total, or a zero when a minimum was missed), then `finalize(total, proof)`. If that has failed for 7 days (`CLOSE_TIMEOUT`) for any reason other than the RPC being unreachable, call `abortStalledClose()` so contributors can take refunds. |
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
| `KEEPER_IGNORE_LAUNCHERS` | Comma-separated launcher addresses to skip (defaults to Raise B `0xC48b130D11f284FF9964A63F238cc8E69f71D446` so its stalled-close test on 26 Dec 2026 08:54 UTC is never prematurely finalized). |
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

## Limits to know

- **Public RPC history.** The default public node keeps roughly the last half day of blocks and refuses log ranges wider than 10,000 blocks. The keeper scans in 10,000-block steps and skips pruned ranges with a warning. A raise created longer ago than the node remembers is not found by the scan, so list it in `KEEPER_EXTRA_LAUNCHERS`, or point `BSC_TESTNET_RPC_URL` at an archive node.
- **The `blockNumber` in `apps/web/src/data/bsc-testnet.json`** is not a usable start for the scan (it is far below the chain head), so the keeper does not use it.
- **The `Unwrapping` stall has no on-chain exit on `v3.0.0` raises.** There, if `finalizeUnwrap` never completes, the keeper keeps retrying but no call can unblock the raise. Raises on cancellable wrappers (`v3.2.0` and later) recover through `abortLaunch()`. See [mainnet readiness](mainnet-readiness.md).
- **One keeper, one wallet.** Running two against the same raise is safe (each call is idempotent and a second caller's call simply reverts), but they will spend gas racing each other.

## What was verified, and what was not

Verified:

- Run `node --test scripts/keeper-decision.test.ts scripts/keeper-step.test.ts` on Node 22.23.5. The offline step tests exercise simulation, receipt handling and both abort calls with mocked clients. They need no key or network and do not prove hosted recovery.
- `abortStalledClose` still behaves as the keeper expects: `forge test --root contracts --match-test abortStalledClose` passes.
- A real pass against BSC Testnet with an unfunded throwaway key: it found the watched launcher, read it as Refunding, and left it alone. In `--watch` mode `/healthz` returned 200 with the launcher counted, any other path returned 404, and `SIGTERM` stopped it cleanly.
- The filtered install the Dockerfile uses (`pnpm install --frozen-lockfile --filter cipherraise`) works with exactly the files the Dockerfile copies, and the keeper runs from that tree.

Not verified:

- **Always-on hosting and recovery from a reverted launch.** On 19 Dec a local Docker container drove a funded BSC testnet raise from open to launched, using the creator's wallet. The 20 Dec launch abort used a separate script, not the keeper. Do not run a factory-wide keeper while the stalled-close test is pending.
