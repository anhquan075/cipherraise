# Creator vesting and LP lock: feasibility spike

- **Date:** 2026-12-18 (decision due 24 Dec)
- **Question:** can CipherRaise offer creators a vested token tranche, or an LP lock, without editing `contracts/src/flap/`, and is it worth building before the 4 Jan freeze?
- **Outcome:** the LP lock needs no work: Flap already burns the LP, and I read that on the live pool. Creator vesting **can** be built (probe: +578 bytes, no change to `flap/`), but I recommend **no-go for this submission**. It costs a redeploy and a re-recorded live run, it spends a third of the launcher's remaining size headroom, and it makes contributors pay for the tranche unless the token supply changes, which I could not check.

## 1. LP lock: already provided, observed on the live pool

`IPortal.sol:24` says the only launch kind is a direct V2 pool "LP burned to dead". I then read the pool from the recorded live launch (run 1), `0x5b8D17337AF3792D6fdf788ffa5E2F57CE881cC5`, on BSC testnet, on 18 Dec 2026:

| Read | Value |
|---|---|
| `totalSupply()` | 1,000,000,000,000,000,000,000,000 (1e24) |
| `balanceOf(0x…dEaD)` | 999,999,999,999,999,999,999,000 |
| `balanceOf(address(0))` | 1,000 |
| `token1()` | `0xca4E86b47D9f07eae01D779B68E752a041b77777`, the launched token |
| `token0()` | `0x190C989D5665a0e404B444b53CAE9AbCfb600157`, `flap.quoteUsd` in the deployment record |

All LP supply sits at the dead address, apart from 1,000 units at the zero address (the minimum liquidity every V2 pair locks when it is created). So no wallet holds LP that could pull the pool. This is the first-hand read; it is one pool, from one launch.

Action: say this on the proof page, citing the launch transaction, and do not build anything.

## 2. Creator vesting: what exists today

- **The creator gets nothing from the contracts.** The launcher passes one `EXPLICIT` distribution of 500,000,000 tokens to itself (`ConfidentialCrowdLauncher.sol:427-432`), wraps all of it into the confidential share token (`:445-448`), and splits it by contribution. With a tax vault the tax goes 80% to the contributors' vault and 20% burned (`:660-665`); without one, 80% goes to the pool's liquidity and 20% is burned (`:667-668`). `commissionReceiver` is the zero address (`:652`) and `creatorBuyQuote` is 0 (`:650`).
- **Flap has no vesting primitive** in `IPortal.sol`, `Distribution.sol` or `LauncherBase.sol`. `Distribution` has three targets: none, explicit (a contract we name) and the launch's own vault. Any lock must be our own contract.
- So today's claim, "the creator takes no tokens and no fees", is simple and checkable. Vesting would end it.

## 3. Can it be built without touching `flap/`: yes

The Portal sees one distribution going to the launcher. What the launcher does with that reserve afterwards is ours. A creator tranche is carved out of `reservedTokens` inside `launch()`, sent to a small vesting contract, and the rest is wrapped as now.

**Probe.** I copied `contracts/` to a scratch directory (source only, no tests), confirmed it reproduces the known size of 22,905 bytes, then added the minimum: two config fields (`creatorBps`, `vestingDuration`), one stored address, the split in the wrap step, and a call to a deployer that creates a linear vesting contract. It compiled. The repository was not changed.

| Contract | Runtime size | Headroom to 24,576 |
|---|---|---|
| Launcher today | 22,905 B | 1,671 B |
| Launcher with the probe | 23,483 B | 1,093 B |
| Vesting contract (about 25 lines) | 1,054 B | n/a |
| Vesting deployer | 1,840 B | n/a |

So it fits, at a cost of 578 bytes. This is a size probe only: no tests were written and the vesting contract was not exercised.

**Share math.** `ShareMath.computeShare` multiplies a contribution by `reservedUnits` and divides by the revealed total. If only the contributors' part of the reserve is wrapped, `reservedUnits` shrinks and the formula is untouched. What would need a test: the contributors' reserve plus the tranche equals the reserve received; claims never sum to more than `reservedUnits`; and rounding dust stays where it is today. I reasoned this from the source; I did not test it.

## 4. Why I recommend no-go

1. **Contributors pay for it.** The pool gets 500M tokens for the raised quote. Contributors get the other 500M for the same quote, which is the same price. If a tranche of `b` is cut from their 500M, they hold tokens worth `(1 - b)` of what they paid, valued at the pool's launch price: a 10% tranche leaves them at 90%. Minting a larger supply so contributors still receive 500M would not remove this. It moves the cost to later, because the creator's vested tokens are sold into the same pool and weigh on every holder's price. So the feature is a transfer from contributors to the creator, in a product whose pitch is a fair raise. (Whether Flap allows a supply above 1B was not checked and is not needed for this conclusion.)
2. **It uses a third of the size headroom, which is a risk, not a blocker.** `docs/mainnet-readiness.md:19,24` says a fix for the disclosed `Unwrapping` stall "may not fit"; no size estimate for that fix exists, so I cannot show that 1,093 bytes would be too few. It is a cost to weigh, and it is the weakest of the four reasons.
3. **It forces the expensive path, and this reason decides it alone.** New config fields change what `newLauncher` accepts. That means a new launcher factory and beacon, and edits in about fifteen files that build or decode the configuration: `contracts/src/` (launcher and factory), the unit, fork and Echidna tests, `scripts/e2e-testnet.ts`, and the web app's Create form and ABI. Every live record then has to be redone on the new factory, and the plan has a 4 Jan freeze.
4. **It competes with the higher-value work.** The proof page, verified contracts and the gas table are the priority-1 items. Rivals mostly show mocks or simulated demos, so shown evidence is what sets this entry apart; a creator tranche is parity on a feature, not a difference.

What speaks for it: creators currently have no reason to launch, so a tranche may matter for adoption after the hackathon; and one rival lists a 50M creator vesting tranche (research report, 18 Dec), so judges may ask. The cost of leaving it out is a sentence in the README: the creator takes nothing, by design.

## 5. A cheaper way to give creators a stake: no code

A creator can contribute to their own raise like any other wallet. Nothing in the launcher stops it: `creator` is used only for the auditor setting (`ConfidentialCrowdLauncher.sol:288`) and the launch extension (`:651`), not in the contribution path. I read this in the source and did not run it. The creator then gets a pro-rata share at the same price as everyone, under the same caps. The pitch is "the creator takes no free allocation and can buy in on equal terms". Their address is public like everyone's; their amount stays encrypted. Any fee-share route through `commissionReceiver` would change the launch parameters and need a redeploy, so it costs about as much as vesting.

## 6. If this is overruled: the smallest safe design

- `creatorBps` capped at 2,000 (20%), `vestingDuration` required whenever `creatorBps` is set, both public.
- The tranche is plain tokens in a vesting contract that releases linearly to the creator. It is public by design; it is not part of the privacy claim.
- State plainly in the app and README that contributors fund the tranche, with the percentage, before they contribute.
- Tests first: split conserves the reserve, nothing released early, claims unchanged, sum of claims not above `reservedUnits`. Then the dual-chain fork suite and the size check.
- Redeploy, re-record the raise-to-claim run before 4 Jan, and update `docs/audit-phase3.md`.

## 7. Decision

**No-go on creator vesting for this submission. LP lock: done by Flap, shown on the proof page.** The README says the creator takes no free allocation and may contribute on equal terms. The sized design above stays as a roadmap item. This follows the plan's own rule for the spike: build on a go, record the reason and stop on a no-go.

## Unresolved questions

- Does Flap's Portal accept a total supply above 1B, and does the vanity token address depend on it? Not checked, and not needed for the decision.
- Can the creator contribute to their own raise on testnet? Read from source only; not run.
- Is the 1,000-unit minimum liquidity at the zero address standard for every Flap pool? I read one pool.
- Would a creator tranche matter to judges? I do not know; the user may weigh this differently.
