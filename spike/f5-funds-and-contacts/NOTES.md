# Spike F5: Funds and contacts

- **Date written:** 2026-12-20, from what the repository, the deployment record and the chain show. Nothing here comes from a message exchange, because none is on file.
- **Verdict:** **PASS on funds, OPEN on contacts.** Funds were enough for every live run so far. No contact with Flap or the organisers is recorded, and the organiser questions are not yet posted.

## Funds

| Item | Fact | Source |
|---|---|---|
| Quote asset for the pool | Flap's testnet `USD` (`0x190C989D5665a0e404B444b53CAE9AbCfb600157`) has a public `mint`, so the liquidity floor costs no BNB. A run mints 2,500 of it to its funding wallet | `scripts/live-path-checks.ts` (`mint` call), F1 note (the token is enabled at $1 on the Portal) |
| Creation floor if the quote were native BNB | 2.50 BNB at a 50% pool share (about $1,500 at the Portal's $600/BNB price), 1.5625 BNB at 80% | F1 note |
| tBNB used per run | A full live round trip of the first spike cost 0.0054 tBNB, including the 0.005 BNB salt lock fee | F2 note |
| tBNB held by the deployer | 0.2858 tBNB on 20 Dec 2026 (read from the chain) | `cast balance` on `0xb892f92b1d9DC71Bcdca2F9C3342aabEd5e51A50` |
| Gas price on testnet | about 0.2 gwei on 20 Dec | receipt of a live transaction on 20 Dec |

Gas for every contract deploy and every recorded run so far came from this one wallet. The amount collected from faucets is not recorded anywhere in the repository, so the plan's "enough quote asset for three launches" is met through the mintable token, not through a counted balance.

## Contacts

| Contact | What is on file |
|---|---|
| Flap: enable our factory, confirm the UI template branch | Nothing sent or answered is recorded. Testnet does not need the factory enabled (F1 note: `newLauncher` and `launchTaxTokenV2` both worked from a factory Flap had not enabled), so no answer was needed for the runs. Mainnet does need it (`LauncherFactoryNotEnabled`) and is out of scope |
| Organisers: may one project enter two tracks | `plan.md` open question 1 says it was asked on 17 Dec. `docs/submission/checklist.md` says nothing has been posted. No answer is on file. Treat it as not asked |
| Organisers: Flap factory enabling, HackQuest votes, Zama's real-person video rule | Drafted in `docs/submission/owner-pack.md` section 2. Not posted. Due 22 Dec |

## What this note changes

- The "no funds route" failure condition of F5 did not happen: the pool asset is mintable and gas is small.
- The contacts half stays open until the owner posts the questions and records the answers here.
