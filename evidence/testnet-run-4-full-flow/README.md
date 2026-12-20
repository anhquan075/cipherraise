# Run 4: the full flow through the app, with the deployer as creator (the pool trades were sent by the test script)

Recorded 19 Dec 2026 on BSC Testnet (chain 97) by `apps/web/e2e-live/full-flow.spec.ts` (`pnpm --filter @cipherraise/web test:live full-flow`). It passed in 11.7 minutes.

Wallet A is the funded deployer account (`0xb892…1A50`, key read from the environment, held in memory, never written to a file). B and C are fresh throwaway wallets. Each has its own browser profile (headless Chromium, injected test wallet, not a wallet extension).

1. A opens `/create`, sets a 10% creator share vesting over 30 days, mines a `0x7777` salt and deploys through the Portal. The raise page, still Open and before any contribution, states the tranche: 10%, 30 days, public, contributors share the rest.
2. A and B each contribute an encrypted amount. Each decrypts only its own.
3. After the deadline B clicks **Close and launch**. The page is reloaded while the raise is Closing and the run resumes from the reloaded page. Every launcher event between the reload and the launch was sent by B alone. The test does not show which page load sent the finalize, and `finalizeUnwrap` emits no launcher event so it is not in that check (B sent it, read on chain). The vault `claim` was the plain `claim()` to A's own address; the vault's `claimTo(recipient)` was not run.
4. A claims to a third address, C (`claimTo`). B signs a voucher naming A as the only relayer, and A relays it (`claimToWithSig`).
5. C, who never contributed, reads the share A sent; B reads its own. Both are non-zero and stand in the ratio of the two contributions, to within the rounding of `floor(contribution * reserve / total)`.
6. C buys and sells on the pool so tax reaches the vault. These trades, and C's mint and approvals, were sent by the test script straight to the router, not through the app. A syncs the vault revenue (the test first checks that revenue was recorded, so the claim is not empty), claims its dividend, and relays B's signed vault voucher (`claimToWithSig` on the vault).
7. Each side's page text, console, network responses and wallet calls were searched for the other side's contribution (plain, grouped, 6-decimal units, hex). None was found.

What this does not show: a real wallet extension, a hosted app, a recording, or wallets other than these three. The check is a string search. In this run one of B's network response bodies could not be read, so it was not searched (A: 0 unread, B: 1 unread). The amounts are drawn per run and kept in a git-ignored file; none is in this folder. Because A is the deployer, its contribution is as private as any other wallet's, but its address is public and linked to the project.

Caveat on the vault: the dividend paid to A was not decrypted, so the run shows that the claims succeeded and that revenue had been recorded, not the size of the dividend.

**Follow-up, 20 Dec 2026.** [Permission snapshot](permissions.txt) at [block 149577966](https://testnet.bscscan.com/block/149577966): among A, B and C, only the holder had persistent access to each checked share balance, cumulative claimed dividend and quote balance. Public decryption was not enabled on any of those six handles. This is a snapshot, not a check of every possible account or a successful decryption. The quote balance includes other funds. Reproduce with `node scripts/check-run4-permissions.ts 149577966` on a chain 97 archive RPC (`BSC_TESTNET_RPC_URL`), or omit the block to check current state.

For a new run, keep claim recipients equal to contributors for the local balance checks. Open **Verify my dividend balance** on each contributor's Raise page. For relayed claims paste the relayer's transaction hash, not the signed voucher. Record only the transaction and pass/fail result. Missing historical state, unavailable decryption and ambiguous blocks are not evidence of payment. The same check is available for Flap shares and refunds.

Raises made while building this test and not cited: `0xCB130B65aA31b570256A456D63E4f44E891cCB8A` (launched; the run stopped at the vault relay step because the voucher box was not shown to a relayer, which is fixed in this commit) and `0xE6fec2Bdc64f1F41e8574fe04E857B34b4A7bb2f` (stuck in Unwrapping when the test gave up waiting, 10 minutes). Others from earlier attempts were abandoned before the launch.

| File | Content |
|---|---|
| `addresses.json` | launcher, token, share token, tax vault, vesting wallet, the three wallets |
| `transactions.json`, `transactions.md` | the key transactions with the sender of each |
