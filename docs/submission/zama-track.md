# CipherRaise: Zama track write-up (draft)

Status: **draft for the owner to review and edit.** Every claim points to a file, a transaction or a script in this repository. Nothing here has been submitted. Whether one project may enter both the Flap and the Zama track is an open question to the organisers **[owner]**.

CipherRaise is a confidential token-launch raise. Wallets contribute encrypted amounts; the contract reveals only the total, launches a token on Flap, and then pays the trading tax to contributors as encrypted dividends. **FHE hides the amounts. It does not hide addresses**, and nothing here claims wallet anonymity.

## Judge guide

| Criterion (Zama) | Evidence | Limit that applies |
|---|---|---|
| Use case and confidentiality design | **Would the application break if the data were public?** For a raise, yes in two ways: public amounts let others front-run the size of the raise and copy or pressure large wallets, and a commit-reveal raise reveals every amount at the end anyway. Here an amount is never revealed. What is encrypted and who can decrypt it is in the [threat model](../threat-model.md): the contributor decrypts their own amount, the launcher computes on it, an optional auditor named at creation can read contributions, nobody else can ([decrypt check](../../evidence/testnet-run-1/decrypt-denied.txt)). "Encrypted contributions with a public total" has been built before; what is added here is the launch on a third-party protocol and the encrypted tax dividends afterwards | Zama's key holders acting together can decrypt: a trust assumption. A failed raise still reveals its total. With few contributors the total gives amounts away. Converting back to a plain token publishes the size. All in [limits.md](../limits.md) |
| FHE operations used | Encrypted add of contributions; encrypted comparison against the wallet limit and the hard cap, with an encrypted select so a refused amount is credited as zero; encrypted pro-rata share \`share = contribution x reserve / total\` ([\`ShareMath.sol\`](../../contracts/src/)); access control lists granting the contributor, the launcher, the vault and the auditor; public decryption of the total only, with the proof checked on chain. ERC-7984 confidential tokens for the quote and the share | A refused and an accepted contribution run the same FHE operations ([\`Inference.t.sol\`](../../contracts/test/unit/Inference.t.sol)); gas is not compared because the mock executor's gas depends on stored values |
| Function and UX | Live on BSC testnet: [recorded run 1](../../evidence/testnet-run-1/transactions.md) (three wallets, launch, claims) and [run 2](../../evidence/testnet-run-2-refund/transactions.md) (refund). A claim can go to a fresh recipient with \`claimTo\`, or be relayed with an EIP-712 signature that names one relayer and pays it nothing. A 30-second Judge Sandbox needs no wallet | The recorded runs were made by script. The Judge Sandbox is a simulation and says so. The hosted app keeps the Zama decryption keypair in the browser's storage: whoever serves the app can read what the wallet can decrypt |
| Mainnet readiness | [What blocks mainnet](../mainnet-readiness.md): no external audit, Zama is not on BNB mainnet yet, the unwrap stall has no on-chain exit, Flap's Guardian can upgrade the contracts. Fork tests against Flap's Portal on BSC 56 and 97 run with the FHE layer mocked | Nothing is deployed on mainnet |

## Not claimed

- No third-party audit; the review was an agent review.
- No claim that the design is private against someone who controls all other wallets, or that a wallet is anonymous.
