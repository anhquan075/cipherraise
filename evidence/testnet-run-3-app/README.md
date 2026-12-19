# Run 3: the stranger test, driven through the web app

Recorded 19 Dec 2026 on BSC Testnet (chain 97) by `apps/web/e2e-live/stranger.spec.ts` (`pnpm --filter @cipherraise/web test:live`).

Two fresh browser profiles (headless Chromium), each with its own throwaway wallet. The wallets are injected test wallets that sign with a local key (`apps/web/e2e-live/wallet.ts`). They are not a wallet extension.

1. Wallet A opens `/create`, connects, mines a `0x7777` salt and deploys through the Portal.
2. Both wallets mint test USD, wrap, and send an encrypted contribution from the raise page. Each decrypts its own contribution. A page reload during the wait resumes.
3. After the deadline, wallet B (which did not create the raise) clicks **Close and launch**. The test then checks that every transaction after the deadline that emitted a launcher event (close, finalize, launch) was sent by B. `finalizeUnwrap` emits no launcher event, so the test does not check its sender; it was checked by hand on chain and B sent it (`transactions.md`).
4. A signs an EIP-712 claim voucher naming B as the only relayer. B relays it, then claims its own share. The voucher has exactly five fields and no tip.
5. After the claims each wallet reads its own share. The two shares must be non-zero and in the ratio of the two contributions, to within the rounding of the share formula (`floor(contribution * reserve / total)`).
6. The test searches each side's page text, console, network responses and wallet calls for the other wallet's amount: as a plain number, with a thousands separator, in 6-decimal units, and as hex. It found none.

What this does not show: a real wallet extension, a hosted app, a recording, or anything about wallets other than these two. The check is a string search. A wallet that sees the public total and knows its own amount can compute the other's. The amounts are drawn per run and kept in a git-ignored file; none is in this folder.

Three earlier runs of the same test were made before the checks above were complete. The first two (raises `0x46d7d17A712643bA8C2001232a88c265Fc16a3C7` and `0xF947798670ac40aA61C6ca284B488f6594995424`) used amounts written in the test file, so those two raises are not private. The third (`0x6e0a48d913aBf257c17a7ef5580CfDC462602FaA`) used private amounts but had no share check. None of them is cited as evidence. The first is the run that found the "Close and launch" defect fixed in commit `1e23f4d`.

| File | Content |
|---|---|
| `addresses.json` | launcher, token, share token, tax vault, the two wallets |
| `transactions.json`, `transactions.md` | every transaction that emitted a launcher event, plus `finalizeUnwrap` (sent to the wrapper), with the sender |
