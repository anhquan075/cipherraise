# Private whitelist (prototype)

- **Status:** live on BSC Testnet since 2 January 2027, and the site offers it. In [Run 29](../evidence/testnet-run-29-private-list/) five scripted wallets of ours joined from a list of eight and took a raise from creation to dividends. Creating and joining through the site were tested on a local copy of the testnet.
- **What it adds:** only people on the creator's list can contribute, and the list is never published. A member proves in zero knowledge that they are on it and names one wallet to use.
- **Code:** [`PrivateWhitelist.sol`](../contracts/src/whitelist/PrivateWhitelist.sol) checks the proofs, [`WhitelistCrowdLauncher.sol`](../contracts/src/whitelist/WhitelistCrowdLauncher.sol) is the `v3.3.0` raise with one extra check, and [`private-whitelist.ts`](../scripts/private-whitelist.ts) is the same tool for the command line. Raises that are already live run the same code as before.

## How it works

1. Each member makes a secret in their own browser on the [Member code page](https://cipherraise.vercel.app/member) and sends the creator the code made from it.
2. The creator picks **Private list** on the [Create page](https://cipherraise.vercel.app/create?access=list) and pastes the codes. The browser turns them into one number, the fingerprint of the list, and only that goes on chain. The list is fixed from then on.
3. The creator sends members the link from the raise page. It carries all codes, which members need to make a proof, behind the `#`, a part browsers do not send to any server. A code alone does not say whose it is.
4. A member opens the link and presses **Join with this wallet**. The browser makes a proof for that wallet and the wallet sends `join`. The contract lets anybody send it, because the proof names the wallet.
5. That wallet contributes as in any other raise. Amounts, minimums, refunds, claims and dividends do not change.

Each member gets one wallet per raise. The wallet limit becomes a limit per member, and the minimum crowd counts members instead of wallets.

## What becomes public

| Public | Not public |
|---|---|
| The fingerprint of the list | The list, and how long it is (members see the codes, without names) |
| Which wallets joined, and when | Which member each wallet belongs to, also for the creator |
| One number per member and raise that stops a second join | That two raises were joined by the same member, if the member used different wallets |

## Deployed contracts

| Contract | Address on BSC Testnet |
|---|---|
| Factory | [`0x073f953F9064d3630878520037A9Dc2F50aDA983`](https://repo.sourcify.dev/97/0x073f953F9064d3630878520037A9Dc2F50aDA983) |
| Whitelist | [`0x88012f02F0577567914943d47be7666cC40B0355`](https://repo.sourcify.dev/97/0x88012f02F0577567914943d47be7666cC40B0355) |
| Raise implementation | [`0xDa9F3bBA7C7e622c2605ad84B99092f544387f08`](https://repo.sourcify.dev/97/0xDa9F3bBA7C7e622c2605ad84B99092f544387f08) |
| Semaphore v4 verifier | [`0xb607F7f2F737B000A0A94aA2d1eD143f13a7B3BA`](https://repo.sourcify.dev/97/0xb607F7f2F737B000A0A94aA2d1eD143f13a7B3BA) |

The source of all four is verified on Sourcify. As with our other Flap raises, Flap's Guardian can upgrade the raise contract. Nobody can change a list, and the deploying wallet has no rights.

## Limits

- **Members must make their own secrets.** A creator who makes them can link every member to a wallet.
- **Small lists hide little.** If everybody on a list of three joins, people can guess. The tool refuses a list of one.
- **Other traces remain.** The wallet that paid for gas and the time of joining can point to a person.
- **The creator decides who is a member.** They can put codes of their own on the list, so the minimum crowd is only as honest as the list.
- **A lost secret or wallet cannot be replaced** during a raise. The secret lives in the member's browser, so the page offers a backup file.
- **One code for several lists shows creators that it is the same member.** The proofs of different raises still cannot be linked.
- **Our hosted keeper closes and launches these raises.** In [Run 30](../evidence/testnet-run-30-private-list-keeper/) the token was live 103 seconds after the sale ended. If the keeper stops, anybody can press each step on the raise page.
- **The circuits are Semaphore v4's**, with its public trusted setup, unchanged. We rely on that work and have not audited it. Our own contracts have had no outside audit.

## Measured

On 2 January 2027.

| | |
|---|---|
| Gas to join | 295,638 to 295,674 in the five joins of [Run 29](../evidence/testnet-run-29-private-list/) |
| Raise contract | 24,455 of 24,576 bytes |
| Joining through the site | 1.9 seconds on a local copy of BSC Testnet, in a desktop-sized browser on our server, with the 5 MB of proving files served from the same machine |

The tests use real proofs. They cover a whole raise from joining to dividends, a failed raise with its refund, a copied proof, a second wallet, a proof for another raise and a proof from another list. Nine bugs planted on purpose were all caught ([random tests](../contracts/test/fuzz/Whitelist.t.sol)).
