<div align="center">
  <a href="https://cipherraise.vercel.app"><img src="apps/web/public/icon-192.png" width="88" height="88" alt="CipherRaise logo"></a>
  <h1>CipherRaise</h1>
  <p><strong>Pool funds for a token launch without publishing each wallet's contribution.</strong></p>
  <p>
    <a href="https://cipherraise.vercel.app/judges"><strong>Judge checks</strong></a> &nbsp;·&nbsp;
    <a href="https://cipherraise.vercel.app/raises">All raises</a> &nbsp;·&nbsp;
    <a href="https://cipherraise.vercel.app/sandbox">How it works</a> &nbsp;·&nbsp;
    <a href="https://cipherraise.vercel.app/proof">Inspect receipts</a> &nbsp;·&nbsp;
    <a href="#for-judges">For judges</a> &nbsp;·&nbsp;
    <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
    <a href="#run-locally">Quick start</a> &nbsp;·&nbsp;
    <a href="docs/limits.md">Privacy limits</a>
  </p>
  <p>BSC Testnet (97) &nbsp; / &nbsp; Zama FHE &nbsp; / &nbsp; Flap Portal &nbsp; / &nbsp; OpenFour fork</p>
</div>

## Your amount stays encrypted, even if the raise fails

A public presale shows everyone how much each wallet put in, and a raise that falls short shows by how much. CipherRaise adds up contributions while they are encrypted, then launches the token. Four things to check on BSC Testnet:

- **A failed raise keeps its total sealed.** The contract compares the money and the number of wallets with their minimums while both are encrypted. If either falls short, it publishes a zero and everyone can claim a refund. This ran with [too little money](evidence/testnet-run-17-sealed-refund/transactions.md) and with [too few wallets](evidence/testnet-run-18-sealed-crowd-miss/transactions.md).
- **Privacy continues after the launch.** Token shares and dividends are encrypted too. In [Run 23](evidence/testnet-run-23-dividends/) one wallet bought and sold the token on its real Flap pool, the [trading tax reached the vault](https://testnet.bscscan.com/tx/0x132a665d5ef22b75d944980a1ae44c86cb60e451264ef82e87905ecc74be9d55), and all five contributors claimed a dividend.
- **It handles a crowd.** [Fifty wallets](evidence/testnet-run-14-large-crowd/transactions.md) joined one raise and all claimed their shares. Each step cost [about the same gas as with five](docs/gas-table.md), and [gas and logs did not tell the amounts apart](docs/limits.md#gas-and-logs-did-not-tell-amounts-apart).
- **Contributors pay the price the pool opens at.** Half the tokens go to the Flap pool with the money raised, and contributors share the other half for the same money. In [Run 23](evidence/testnet-run-23-dividends/) both prices came to 5.1429 test USD per million tokens, and [five launches](https://cipherraise.vercel.app/proof?row=one-price) match on chain. A creator share raises the contributors' price, and the raise page says by how much.

The wallets in these runs were ours and ran by script. To look around yourself:

1. Open the [**Judge checks**](https://cipherraise.vercel.app/judges) without a wallet to re-run live Chain 97 checks against Zama's ACL (Runs 15 & 26), failed sealed raises (Runs 17 & 18), and OpenFour's sniper-blocking module (Run 22), and download a JSON receipt.
2. Open the [guided tour](https://cipherraise.vercel.app/sandbox?tour=1) without a wallet. Two transfers succeed, but only one counts, because the other went over the wallet limit. Switch from **Public view** to **Holder view** to see which. These are simulated balances.
3. Open [Proof](https://cipherraise.vercel.app/proof?run=23) to follow a five-wallet launch from contribution to dividend. View [CRDIV on Flap](https://testnet.flap.sh/bnb-testnet/0x7eedc7d0ff112fe2d076ff1d00d59ce127f67777) or check the public receipts against BSC Testnet.
4. Start a [guest raise](https://cipherraise.vercel.app/guest) and take it from your hidden price limit and amount to your tokens by yourself, in a few minutes. You press Start once and the page does the rest. You need no wallet extension: the page makes a temporary testnet wallet in your browser. Two of its three wallets are ours, and the page says so. The page can send a new wallet 0.002 test BNB for gas, once.
5. Join the [open raise](https://cipherraise.vercel.app/raise/0x4a0287F32976A5E4c7f31FA041cCCfF8df9631DA) with a testnet wallet, until 21 January 2027, 16:08 UTC. It runs on `v3.3.0`. The page mints the test USD. The raise needs three wallets that each put in at least 167 test USD, and 2,000 in total. If it misses either, the total stays sealed and everyone can claim a refund.
6. Read [what stays visible](https://cipherraise.vercel.app/visible). Addresses, timing, wraps, recipients and the total of a successful raise are public. A small pool or a full unwrap can reveal an individual amount. A named auditor can decrypt contributions and infer payouts.

> **Testnet only.** No independent human audit. Do not use real funds. On raises using CipherRaise's `CancellableConfidentialQuoteToken` wrappers (`v3.2.0` / `openfour-v1.4.0` and later), `abortLaunch()` can cancel a stalled unwrap after 24 h; legacy `v3.0.0`/`v1.3.0` and immutable third-party ERC-7984 wrappers still have no on-chain exit. See [architecture](docs/architecture.md), [threat model](docs/threat-model.md), [automated Slither report](docs/security-audit.md), and [mainnet blockers](docs/mainnet-readiness.md).

## For judges

**What is new:** each contribution stays encrypted from the raise to the dividend, on a token launched through Flap's testnet Portal. If the raise misses its money minimum or its minimum number of wallets, everyone can claim a refund and the total is never opened. The raise and the 8-level hidden price-limit uniform-clearing auction (`openfour-price-v0.1.0`) also run against Four.meme's OpenFour Core contracts.

**Videos (mp4):** [pitch, 2:03](https://assets.hackquest.io/hackathons/projects/pitchVideo/G2WBudKmpArGLAhxU8znX.mp4) · [demo, 2:11](https://assets.hackquest.io/hackathons/projects/demoVideo/728EsYpZisFRhMLuzXyjk.mp4) · [short film on X](https://x.com/CipherRaisePad/status/2135568430397063359). The demo is built from screenshots of the live site and real testnet transactions. The wallet in it is ours and runs by script. The narration is AI-generated.

CipherRaise is entered for the Flap, Four.meme and Zama tracks. Every private amount depends on Zama's protocol. The Four.meme weights are provisional. See [`docs/hackquest-submission-copy.md`](docs/hackquest-submission-copy.md) for the updated submission pack and demo shot list.

| Track | What it asks | Where to check |
| :--- | :--- | :--- |
| Flap | Pool Launch combined with privacy technology | [Launch](https://testnet.bscscan.com/tx/0x889e5a5911ef8fb29c6c85046129d3ed54a43f2ab76816220b577bee2502bbe9) from encrypted contributions · [launcher contract](contracts/src/ConfidentialCrowdLauncher.sol) · [Format-6 `vault-detail` UI package](flap-ui/vault-detail/) (SHA-256 `7a5e5e13…b7c7af`) |
| Flap | A working prototype | [Run 15](evidence/testnet-run-15-auditor/): create, contribute, launch and claim on the live site · [Judge checks](https://cipherraise.vercel.app/judges) · [guest raise](https://cipherraise.vercel.app/guest) |
| Flap | Pages made for Flap's own site | [Packages](flap-ui/) to create a raise, claim tokens, take a refund and claim dividends inside Flap. They already [run on our site](https://cipherraise.vercel.app/flap), the dividend panel with Flap's own components. All pass Flap's package checks, and each action worked on a local copy of BSC Testnet. Flap has not received or reviewed them yet |
| Four.meme | Privacy and threat model, 30% | [Threat model](docs/threat-model.md) · [known limits](docs/limits.md) · [BSC Mainnet empirical benchmark](docs/empirical-benchmark.md) (805 live launches: 231 Four.meme + 574 Flap BCP) |
| Four.meme | Ecosystem fit, 25% | [Our two OpenFour modules](evidence/testnet-run-22-openfour-modules/) · [Create page](https://cipherraise.vercel.app/create?target=fourmeme) ([Run 24](evidence/testnet-run-24-create-page/)) · [OpenFour preview & live sniper probe](https://cipherraise.vercel.app/openfour-preview) · [`OpenFourPriceLauncher`](contracts/src/adapters/OpenFourPriceLauncher.sol) (`21,510 B`) tested against Four.meme's official Testnet & Mainnet Core ([`OpenFourOfficialCore.fork.t.sol`](contracts/test/fork/OpenFourOfficialCore.fork.t.sol) · [`OpenFourPriceOfficialCore.fork.t.sol`](contracts/test/fork/OpenFourPriceOfficialCore.fork.t.sol)) · [submission notes](docs/openfour-submission.md) |
| Four.meme | Innovation, 20% | A failed raise publishes a zero, never its total: [too little money](evidence/testnet-run-17-sealed-refund/transactions.md) and [too few wallets](evidence/testnet-run-18-sealed-crowd-miss/transactions.md) both ended this way |
| Four.meme | Execution, tests and security reasoning, 15% | [CI runs](https://github.com/anhquan075/cipherraise/actions) · [Slither `0.11.6` triage](docs/security-audit.md) (263 raw, 0 confirmed exploitable High/Medium) · [`HCULimit v0.5.0` gas/HCU table](docs/gas-table.md) · [`scripts/seeded-bugs.py`](scripts/seeded-bugs.py) (66 mutants) |
| Four.meme | User experience, 10% | [Judge checks](https://cipherraise.vercel.app/judges) & [guided tour](https://cipherraise.vercel.app/sandbox?tour=1), no wallet needed |
| Zama | Is confidentiality essential? | With public amounts, anyone could copy or front-run large contributors (we measured 23 Four.meme & 106 Flap cross-launch snipers and up to 4.76× spread in blocks 0–5 on [BSC Mainnet](docs/empirical-benchmark.md)). [Compare both views](https://cipherraise.vercel.app/sandbox?tour=1) |
| Zama | What stays encrypted, and who can decrypt it? | [Table below](#what-stays-encrypted-and-who-can-decrypt-it) · [named auditor test](https://cipherraise.vercel.app/proof?row=auditor-read) · [sharing one amount, then stopping](evidence/testnet-run-26-shared-view/) · winner == loser `claim()` HCU/depth/log equality in [`AllSystemsCost.t.sol`](contracts/test/unit/AllSystemsCost.t.sol) |
| Zama | Does it work end to end on BSC Testnet? | [Evidence](#evidence), including a [50-wallet run](evidence/testnet-run-14-large-crowd/) and 16/16 Sourcify-verified contracts (including `price-v0.1.0`) |
| Zama | Is it ready for mainnet? | Not yet. [What blocks it and what comes next](docs/mainnet-readiness.md) |

All recorded runs used our own scripted wallets. No outside contributor and no real wallet extension has been tested yet.

## Who it is for, and what comes next

**Who it is for:** communities that want to fund a token launch together. In a public presale, anyone can see the largest buyers and copy or front-run them, and a raise that falls short shows everyone by how much. CipherRaise hides each contribution and the total of a failed raise. Wallet addresses and timing stay public.

**What we built on, and what is ours:** the first commit is from 18 December 2026.

| Already existed | What we wrote |
| :--- | :--- |
| Flap's Pool Launch, with its [interfaces and base contracts](contracts/src/flap/) | The [encrypted raise](contracts/src/ConfidentialCrowdLauncher.sol) with its sealed ending, refunds and pro-rata return above the cap, and the [encrypted dividend vault](contracts/src/vault/CrowdTaxVault.sol) |
| Four.meme's OpenFour, run from its [fork toolkit](scripts/openfour-fork-deploy.md) | The [OpenFour version of the raise](contracts/src/adapters/OpenFourCrowdLauncher.sol) and [two OpenFour modules with a preset validator](contracts/src/adapters/openfour-modules/) |
| Zama's FHE library, OpenZeppelin's confidential token contracts and Solady | A [wrapped token](contracts/src/quote/CancellableConfidentialQuoteToken.sol) that can cancel a stalled unwrap, the [keeper](docs/keeper.md) and the [web app](apps/web/src/) |
| Flap's [template for custom pages](https://github.com/flap-sh/flap-vault-component-template) | Our [create page, raise page and dividend panel](flap-ui/) for Flap's site |

**Next steps:**

1. **OpenFour:** we sent the Four.meme builder form. Next we want to go through the two modules with the OpenFour team, then submit them for its security review. Four.meme has not reviewed or registered them yet.
2. **Flap:** send our [pages](flap-ui/) to Flap for review, so people can create raises and claim tokens and dividends there.
3. **People:** test with contributors outside the team and with real wallet extensions.
4. **Mainnet:** this needs an independent audit, Flap's approval of the launcher factory and Zama's mainnet service. See the [full checklist](docs/mainnet-readiness.md).

## Evidence

| Path | Inspect on BscScan | What was checked |
| :--- | :--- | :--- |
| [Trades and dividends · Run 23](evidence/testnet-run-23-dividends/) | [Pool launch](https://testnet.bscscan.com/tx/0xe74e58e0606c4b33eeb3f3ced14c0320b24c42f3b75c18ae4e78000751c2a2f5) · [Trading tax into the vault](https://testnet.bscscan.com/tx/0x132a665d5ef22b75d944980a1ae44c86cb60e451264ef82e87905ecc74be9d55) · [Direct dividend](https://testnet.bscscan.com/tx/0x3a3afb786d28621530811cddd4b21b46a10dd19fd42b02062b7059fa666bb6ce) · [Relayed dividend](https://testnet.bscscan.com/tx/0x32dcc754a462c11e0f087e8d308fc8c5de37eea13d5c66b5aa9f7b16c5adb0b0) | Current version. One operator, five scripted wallets, minimum three. One wallet bought and sold, then all five claimed a dividend. Each checked its [share](evidence/testnet-run-23-dividends/shares-checked.txt) and its [dividend](evidence/testnet-run-23-dividends/dividends-checked.txt) privately. Public receipts cannot verify private amounts |
| [Private list · Run 29](evidence/testnet-run-29-private-list/) | [Fingerprint of the list](https://testnet.bscscan.com/tx/0x20f8af39943bc6d63e5b87a9fe215deef949a1dab3f12dd511f7bb61430a592a) · [Join with a proof](https://testnet.bscscan.com/tx/0x80c6c05e29e493db057798c12e90f7227295d64871583ab2aeb09a1fe030d23e) · [Pool launch](https://testnet.bscscan.com/tx/0x9aa88613fc0367b1a7d63b299e3be0ecff40e96075c389bee7961d5730bb8a3e) | `v3.3.0` with a private list. One operator, five scripted wallets, who joined from a list of eight. A wallet that had not joined, a second wallet of one member and a copied proof were [refused](evidence/testnet-run-29-private-list/list-checked.txt) |
| [Private list, launched by our keeper · Run 30](evidence/testnet-run-30-private-list-keeper/) | [Close](https://testnet.bscscan.com/tx/0x9d77d6176e9fb9880c85af98ec9768002f9babfee21ecefec0f4a151cea0e266) · [Pool launch](https://testnet.bscscan.com/tx/0x3882db6b27503ea0d89b48e11bdd0aaee733662ac598d35714af5e655ae191e4) | The same kind of raise with new wallets, all ours. Our [hosted keeper](docs/keeper.md) sent every step after the sale and launched the token within 103 seconds |
| [Hidden price limits · Run 27](evidence/testnet-run-27-hidden-limits/) | [Close](https://testnet.bscscan.com/tx/0x35e714b35356542e025b54e3fb0db39b91363ce199e0d6706ebbf3e64206a43e) · [Price and demand opened](https://testnet.bscscan.com/tx/0xb19ab14b387c3efea01ba36d2d3fd1f566f55e4131c6f4785bc7e28a4b44ecbf) · [Pool launch](https://testnet.bscscan.com/tx/0x22b8d7fa4ae80fecccc47669008e87c55d7b1aea44eb5e1fea033157a500fcd0) | Prototype `price-v0.1.0`. One operator, five scripted wallets. Four bought at one price and the fifth got all its money back. The five claims have the same logs, and gas within 12 units |
| [Minimum crowd met · Run 19](evidence/testnet-run-19-crowd/transactions.md) | [Close](https://testnet.bscscan.com/tx/0xefb433fdbb66cbe79036670b1a1e9608b7901e4f69301debe9c7e8aadaf54139) · [Total opened](https://testnet.bscscan.com/tx/0xd4337606c39d84483e3f70d8a2ba648c3d06ca85c101b298a6d1408a3835e6d2) · [Pool launch](https://testnet.bscscan.com/tx/0x1c16eb740d33af7250845f29c0f401d3a8988b053cce0a1b7fc894c0946f6c62) | Current version. Five scripted wallets, minimum three. One value was opened: the total |
| [Too little money · Run 17](evidence/testnet-run-17-sealed-refund/transactions.md) | [Close](https://testnet.bscscan.com/tx/0xab9ecb190eb9ecf4b04d4c82975a5ac473f8ffc3b120adc6018e1ca81290bcd4) · [Zero opened](https://testnet.bscscan.com/tx/0x6d2d761b3a4d4a12b028700d9d1190bb242f392d825ae32235c9bb2afc7f883c) · [First refund](https://testnet.bscscan.com/tx/0x07bb0de54df7df511643c4bf2f9d5a627fbfae71b47f237c1bcfa3666af50417) | The published value is a zero. All three wallets got their exact amounts back, and Zama refused to open the real total |
| [Too few wallets · Run 18](evidence/testnet-run-18-sealed-crowd-miss/transactions.md) | [Close](https://testnet.bscscan.com/tx/0x378261cd52202fac3f451b01f569558764c6b9ed79ead1da60d4c2e2b7baea18) · [Zero opened](https://testnet.bscscan.com/tx/0x19dadb4066ea0eb820827502a178a7865a4a858f436e77e70b18cc916cbc2428) · [First refund](https://testnet.bscscan.com/tx/0xdbf322789150560498759627ff30b3cb73314d862221fffb21343c33c67f3895) | Three wallets against a minimum of five. The contract published the same zero. The list of wallets is public, so anyone can see there were only three |
| [Above the hard cap · Run 16](evidence/testnet-run-16-oversubscribed/transactions.md) | [Total opened](https://testnet.bscscan.com/tx/0xc42b670e59345d32dba8ed909cb2456694143f6e9fa4629e7134ea118b383cb5) · [Pool launch](https://testnet.bscscan.com/tx/0x145a201e6b6f6de451e9c9f9dfab5aff656769e5e89694de3944654ccf302c57) · [First claim](https://testnet.bscscan.com/tx/0xe3f088b2d79426e0b4c05cfcd597b937ad9fab77adb2e53c2a0fb8fc1921424e) | The pool took exactly the hard cap. Each of three wallets got its part of the rest back in the same claim |
| [OpenFour modules · Run 22](evidence/testnet-run-22-openfour-modules/) | [Launch and pool](https://testnet.bscscan.com/tx/0x203a53e17b8d0c7fc72c6dbf5688ae46dc6f9c21602092ac12686fab733cbe9f) · [Refused outside buy](https://testnet.bscscan.com/tx/0xf9dcfec3fe3a13f422ae6d2f6566b44a0808f1bfdee8d7dfbb8600b8a946e45f) | Our two modules in our own fork's Core, on the current version |
| [Our modules from the Create page · Run 24](evidence/testnet-run-24-create-page/) | [Create](https://testnet.bscscan.com/tx/0x31a4f33a0219dc072f182ef3613dfa862281049f0aa9a2da60a4497c5f0d80fc) · [Launch](https://testnet.bscscan.com/tx/0x5c420a8d0c88318955341888be18785a70cc9ae9deac2f31d2ad5be7f531d1ec) | Three scripted wallets went from creation to claim through the web app. The launched token carries both modules, and both name this raise |
| [Preset validator · Run 28](evidence/testnet-run-28-preset-validator/) | [Launch and pool](https://testnet.bscscan.com/tx/0x12c5b10ea2cb8d962dbca4942ee6869186a1e7795f5a40e9ddd0a40542b529d2) · [Refused token](https://testnet.bscscan.com/tx/0xf229097d737925eb1f2fcf33160c61030a27494038ebfd7f438e9419a54b2c79) | Our validator let a raise launch, and refused a token whose two modules named different raises. Our own fork's Core |
| [Mainnet-size supply · Run 25](evidence/testnet-run-25-mainnet-supply/) | [Launch and pool](https://testnet.bscscan.com/tx/0xe4066a60360a75b9744062ceb08f3dd138b82691c7ab22e67523d371064936fe) · [Refused outside buy](https://testnet.bscscan.com/tx/0xd8750afe1802ac41c41f0d2bb12a2388c445191e9ce54e269c798950a4467661) | A raise selling 800 million of 1 billion tokens, a size Four.meme's mainnet accepts, launched in our own fork's Core |
| [OpenFour above the cap · Run 20](evidence/testnet-run-20-openfour-oversubscribed/transactions.md) and [refunded · Run 21](evidence/testnet-run-21-openfour-refund/transactions.md) | [Launch](https://testnet.bscscan.com/tx/0x5acac1e8fa52b77d895257c88b4d49b8eaeee1a0d4c27cf8cdd6b9b0e10cab0b) · [Zero opened](https://testnet.bscscan.com/tx/0x4675e202d213d17b4a157c9cda0a0e5d652ee2b5cb66087f8c3c77d5fe76249c) | The same two endings on our OpenFour fork |
| [Dividends on v3.0.0 · Run 10](apps/web/src/data/flap-run-10.json) | [Pool launch](https://testnet.bscscan.com/tx/0x2ed10ab69ecbe2b4d5130711271135ab1efd106339a154d98eea501600d6f7d1) · [Direct dividend](https://testnet.bscscan.com/tx/0x754eac1e8bf728620ae4d41bfd8523176ca7a296a3aa2457156fe8842508bf51) · [Relayed dividend](https://testnet.bscscan.com/tx/0x5f4effd748365aa31244185968dd221bc6ec0e80f0cb1c549b7759ad64d300ed) | One operator, five scripted wallets. All five privately checked shares and positive cUSD increases against the revenue index. Not an extension test. Public receipts cannot verify private amounts. |
| [OpenFour modules on v1.4 · Run 13](evidence/testnet-run-13-openfour-modules/) | [Launch and pool](https://testnet.bscscan.com/tx/0xeae75176c5fff6d619ca479c1d6ac03b1d62b9d7aa7d01faf0eda5184758f5e2) · [Refused outside buy](https://testnet.bscscan.com/tx/0xc9444d6611f633fcedf516a7a382262de7e156e7117d5c5f83025dbac72f8146) | `openfour-v1.4.0` on our fork. Three scripted wallets, minimum of three. Our trade and custom-data modules ran inside the fork's Core, and the token moved to a PancakeSwap pool. The [refused buy](evidence/testnet-run-13-openfour-modules/modules-checked.txt) used a second token with the same modules. |
| [50 test wallets on v3.2.0 · Run 14](evidence/testnet-run-14-large-crowd/transactions.md) | [Count confirmed](https://testnet.bscscan.com/tx/0x5cd957ef6ff223b2599408352af2dbae05dd75d9b1d9751022e5aa6841ca6a2f) · [Pool launch](https://testnet.bscscan.com/tx/0x5db2daa374f538717cf82d0b419890a4a240d622973ea2011641c092a1c2cb89) · [Last claim](https://testnet.bscscan.com/tx/0xaeb133fdda04b4d61e98d40430ac0ba726369fe74432b6e80ebecf92da4f3885) | Flap `v3.2.0`. Fifty scripted wallets from one operator, not fifty people, against a minimum of thirty. All fifty claimed shares. Contributions, settlement and claims cost [about the same gas as with five wallets](docs/gas-table.md). No trades or dividends in this run. |
| [Named auditor · Run 15](evidence/testnet-run-15-auditor/transactions.md) | [Create with auditor](https://testnet.bscscan.com/tx/0x1f3f67a8018b3519d5b9c820c5f5d23473cc8274b6f447d506bb5870998b5fd3) · [Pool launch](https://testnet.bscscan.com/tx/0x889e5a5911ef8fb29c6c85046129d3ed54a43f2ab76816220b577bee2502bbe9) · [Last claim](https://testnet.bscscan.com/tx/0x4860c7ff316fef4b39c7461e104b3e41eb2877920c79269d1b9374e2c3f73acb) | Flap `v3.2.0`, through the live site. Three new scripted wallets went from contribution to claim. On the [Auditor page](https://cipherraise.vercel.app/auditor) the named auditor decrypted all three contributions exactly, and a contributor who was not the auditor could not. Our test compared the amounts, because receipts cannot prove a private read. |
| [Minimum crowd missed on v3.2.0 · Run 12](evidence/testnet-run-12-crowd-miss/transactions.md) | [Count confirmed](https://testnet.bscscan.com/tx/0x69c71058b6d826e64e0a98fe822ef763f2e3008ccabde99bd3d1c513871dd431) · [First refund](https://testnet.bscscan.com/tx/0xd2cfaaf99cdc431d7d157ed5976c584731b927093d76fce96fb1e7f362e9cfe9) | Flap `v3.2.0`. Three scripted wallets against a minimum of five. All three checked [restored balances](evidence/testnet-run-12-crowd-miss/balances-restored.txt). The pool total was [never opened](evidence/testnet-run-12-crowd-miss/total-sealed.txt), and Zama refused to decrypt it. |
| [Minimum crowd met on v3.2.0 · Run 11](evidence/testnet-run-11-crowd/transactions.md) | [Count confirmed](https://testnet.bscscan.com/tx/0x1e488637ad1497c9b7239ef68077b50bcbc0fecd6fd2a5950340f4d1ed615948) · [Pool launch](https://testnet.bscscan.com/tx/0x42beba0f3f239cbcf76968c1032c36ef1672fc96a7a3595d9040e4aa2582ae98) | Flap `v3.2.0`. Five scripted wallets against a minimum of three. The count was confirmed before the total was opened. All five claimed shares. No trades or dividends in this run. |
| [Flap · Run 4](evidence/testnet-run-4-full-flow/) | [Pool launch](https://testnet.bscscan.com/tx/0x20760a5f993be1a9da013403081c839ecdd42c098effcac644a4b2f1ff46681f) · [Direct dividend](https://testnet.bscscan.com/tx/0x26dd8ce6dbb4e482ae3a10c0bb17087dc2fd8569a1384f9015412ab1b2edd107) · [Relayed dividend](https://testnet.bscscan.com/tx/0x76ce9c1fea123da29c9c8ab500475fb2502692fccfc9278e473d661272230f5e) | Browser test with injected wallets. Share ratios checked locally. Dividend events confirmed, amounts not verified. |
| [OpenFour v1.3 · Run 8](apps/web/src/data/openfour-run-8.json) | [Sell-out](https://testnet.bscscan.com/tx/0x4bee9cedc85480b51ea03b58d9d1c2cb176edc9cab4f2bd4bbfe71137ad06267) · [Launcher](https://testnet.bscscan.com/address/0x60743EA12Cf4DA12667d7CB40341d995aF069c7e) | Committed preset on our fork. Three scripted wallets checked shares and unused quote locally. Of 17 rewrapped units, 16 were distributed and one remained after rounding. Pool migration not verified. |
| [OpenFour v1.1 · Run 7](evidence/testnet-run-7-openfour/) | [Sell-out](https://testnet.bscscan.com/tx/0xc10fa11b0179f71107140c325631ee6d2ca7b035acf68f3a8d01e3bb14ae126e) · [Launcher](https://testnet.bscscan.com/address/0x5358B50B6cC1448A979932B2472091Bc3AF5f26C) | Three scripted wallets checked shares and returned quote locally. Pool migration not verified. |
| [Missed minimum · Run 2](evidence/testnet-run-2-refund/transactions.md) | [First refund](https://testnet.bscscan.com/tx/0x3372f6c96b06c240e063dccc90fd0787f596a1e2a6b534b8ecdb4ee7b8bc7c9a) | Three scripted wallets checked [restored balances](evidence/testnet-run-2-refund/balances-restored.txt). This was not a rejected launch. |

Anyone can check the public events. Only an authorized wallet can check a private balance. The recorded runs do not demonstrate a hosted wallet extension flow.

## Architecture

```mermaid
flowchart TD
    W["Wallet: public address"] -->|"Public wrap"| Q["Confidential quote: cUSD or cWBNB"]
    Q -->|"Encrypted transfer"| L["Raise contract: caps and encrypted sum"]
    L <-->|"Encrypted operations and total decryption"| Z["Zama protocol"]
    L -->|"Close: compare while encrypted"| T{"Money and wallet minimums met?"}
    T -->|"No: total stays sealed"| R["Contributors claim refunds"]
    T -->|"Yes: total opens"| U["Unwrap up to the hard cap"]
    U -->|"Flap"| F["Portal: token and liquidity pool"]
    U -->|"Signed creation arguments"| O["OpenFour fork: buy sale allocation"]
    F --> S["Encrypted token shares"]
    O --> S
    F -->|"Trading tax"| V["CrowdTaxVault: encrypted dividends"]
    O -->|"Unused quote"| C["Encrypted cWBNB returns"]
    L -->|"Above the hard cap"| X["Encrypted pro-rata return"]
```

**Flap v3.3.0** (factory [`0xb482E57d…1Ce0`](https://testnet.bscscan.com/address/0xb482E57d49991891b1fc01f4060D0474d13c1Ce0), launcher [`0x7cbf7254…8A8A`](https://repo.sourcify.dev/97/0x7cbf725465B7505555a0bc36dfAba6321cCD8A8A), 24,213 of 24,576 bytes) is for new raises. At close it compares the encrypted total and the encrypted number of counted wallets with both minimums, and Zama opens the total only if both are met. A raise can take in more than its hard cap: the pool gets the cap, and every contributor gets the same part back with their share claim. It accepts cancellable `cUSD` and `cWBNB` wrappers (`cancelUnwrap()` after 24 h). Creation requires a fresh token address ending in `7777` and the Portal salt fee. An optional public creator allocation of up to 20% vests over 30 days to four years and earns no contributor dividend. [Launcher](contracts/src/ConfidentialCrowdLauncher.sol) · [Vault](contracts/src/vault/CrowdTaxVault.sol)

**OpenFour v1.5.0** (factory [`0xbeB29cf3…0203`](https://testnet.bscscan.com/address/0xbeB29cf3256A3E0E54ac455C6F9F9CF5F53f0203), 21,274 bytes) has the same close and the same hard-cap rule, on [our fork](scripts/openfour-fork-deploy.md), not Four.meme production. A raise commits to a hash of its launch settings at creation, and the launch checks it again. Our trade and custom-data modules are registered in our fork's Registry and ran in its Core. Four.meme production has not registered them. The Create page can open a raise with them: it asks the factory for the raise's address first, because the modules answer only to that address. The Core signer must authorize launch after the total is known, and the buy must sell out. Holders claim shares, and separately their returned cWBNB. [Adapter](contracts/src/adapters/OpenFourCrowdLauncher.sol)

**Flap price-v0.1.0** (factory [`0xe17AD2E8…EEBa`](https://testnet.bscscan.com/address/0xe17AD2E8ddEEd9945841984BA3FE0D34c060EEBa), 23,527 of 24,576 bytes) is a prototype that Create offers as "Hidden limits". Each wallet also seals a highest price, everyone who gets tokens pays one price, and a wallet below it gets its money back. The keeper runs its steps too. In [Run 27](evidence/testnet-run-27-hidden-limits/), on 1 January 2027, five scripted wallets of ours each sealed a limit: four bought at one price, and the fifth got all its money back. [How it works](docs/price-limit.md)

**Private whitelist** is live on BSC Testnet: pick **Private list** on the [Create page](https://cipherraise.vercel.app/create?access=list). Only people on the creator's list can contribute, and the list is never published: a member proves in zero knowledge that they are on it, and gets one wallet per raise. In [Run 29](evidence/testnet-run-29-private-list/), on 2 January 2027, five scripted wallets of ours joined from a list of eight and took the raise to its dividends. [How it works](docs/private-whitelist.md)

Earlier raises keep the code they were created with. [What earlier versions reveal](docs/limits.md#3-limits-of-raises-made-before-this-version).

**Recovery** depends on the stage. Stalled `CheckingCrowd`/`Closing` decryptions time out after 7 days via `abortStalledClose()` ([run live](https://testnet.bscscan.com/tx/0xb3c251924fcb6588d6b6cfd062520fb2e62c52c353fc9accb05f4225a638ae6b) on 26 December 2026, [refund](https://testnet.bscscan.com/tx/0x2087a766845ede8bedab10d46495b072917d5126e6a54671e59c1b8ee80630ee) included), and `abortLaunch()` after 24 h either re-wraps unwrapped quote or calls `cancelUnwrap()` on CipherRaise v2 wrappers ([run live](https://testnet.bscscan.com/tx/0x9911c1fd283c12a479a24245e6284b8caaab7731735bfde0b38a22b69fdb3bdc) on 24 December 2026, [refund](https://testnet.bscscan.com/tx/0x02e396b95b5292337b3e6c38a041ba56fd899d9ed7f85defa6bd3878e53e34ed) included). A [keeper](docs/keeper.md) can advance eligible Flap raises and skips Raise B by default via `KEEPER_IGNORE_LAUNCHERS`. See [docs/architecture.md](docs/architecture.md) for the full diagram.

## What stays encrypted, and who can decrypt it

| Value | Encrypted on chain | Who can decrypt it |
| :--- | :--- | :--- |
| Your contribution | Yes | You, the auditor if the creator named one before the raise opened, and any wallet you [share it with](https://cipherraise.vercel.app/proof?row=shared-view) until the date you set |
| Your refund, token shares, dividends and returned quote | Yes | You. A named auditor can also decrypt refunds and calculate shares and dividends from public figures |
| Pool total | Until a successful close | Everyone after a successful close. If the raise fails, nobody: it is never opened |
| Number of wallets counted toward the minimum crowd | Yes | Nobody. The contract only compares it with the minimum |
| Addresses, timing, wraps, unwraps and claim recipients | No | Public throughout |

Raises made before 22 December 2026 follow [older rules](docs/limits.md#3-limits-of-raises-made-before-this-version): a missed money minimum opened the total, and the wallet count was published. Zama's key holders, acting together, could decrypt any of these values. Small pools and full unwraps can still give an amount away. The app suggests the same public wrap, the wallet cap, to every wallet in a raise. [Every known limit is written down here](docs/limits.md).

## Run locally

Use Node.js 22.23.5, pnpm 10.11.0 and, for Solidity tests, [Foundry](https://getfoundry.sh/). From a Git checkout:

```sh
git submodule update --init --recursive
pnpm install --frozen-lockfile
pnpm web:dev
```

Open the URL Vite prints. Sandbox and Proof need no keys. For a new raise, use a dedicated testnet wallet on chain 97. **Create** sets the terms, **Wallet** wraps quote, and **Raise** requests one approval per transaction. Check each confirmed link before continuing. Never share a key or a signed claim voucher.

### Reproduce the evidence

```sh
# Read-only BSC Testnet checks. No wallet or broadcast.
pnpm exec tsx apps/web/scripts/check-recorded-runs.ts
pnpm exec tsx apps/web/scripts/check-source-coverage.ts
pnpm exec tsx apps/web/scripts/check-demo-targets.ts
pnpm exec tsx apps/web/scripts/check-launch-price.ts
```

The first command reads Runs 4, 7, 10, 17, 22 and 23 back from the chain, including the trades in the launched Flap pools, the original Run 7 factory event and the zero that Run 17 published in place of its total. It reconciles the public OpenFour budgets against spend, rewrapped quote and rounding residue. It also checks sampled permissions, not private amounts.

The second follows factory pointers and compares [deployment records](contracts/deployments/bsc-testnet.json) with Sourcify. On 30 Dec 2026 all **16 active contracts** had a Sourcify runtime `match`, including the `v3.3.0`, `openfour-v1.5.0`, and all 4 `price-v0.1.0` contracts (`PriceLevels`, `PortalLaunch`, `ConfidentialPriceLauncher`, `ConfidentialPriceLauncherFactory`). Neither Flap beacon nor OpenFour Core or Registry had a record. No BscScan source verification is claimed.

The staged [Flap launcher v3.2.0](https://repo.sourcify.dev/97/0x86D21a4461D2e94282b0952E8eb547Fc47bC3c30) (`match`, block `149782623`, preserving legacy `_packedFlags` for `v3.0.0` proxies) and [vault v2.1.1](https://repo.sourcify.dev/97/0xF28E54aad9b8fC65732dD342A93Bbf6ca2Bd5D02) (`exact_match`) are verified on Sourcify. Neither is active on the legacy `v3.0.0` beacons. Only Flap's Guardian can change the beacon targets. The new vault caps each sync at the remaining capacity of both the vault and the wrapper. Do not activate the superseded v2.1.0 vault.

The third command simulates creation for two Flap and three OpenFour presets. Add `--snapshot` to replay [the recorded block](apps/web/src/data/preset-checks.json) with a historical `BSC_TESTNET_RPC_URL`. A simulation does not reserve a salt or deploy a token.

The last command compares what contributors paid per token in five launches with the first reserves their Flap pools reported.

### Tests

```sh
pnpm --filter @cipherraise/web typecheck
pnpm --filter @cipherraise/web test:unit
node --test scripts/*.test.ts
forge test --root contracts --match-path 'test/fuzz/*'   # offline
forge test --root contracts --match-path 'test/unit/*'   # needs RPC access
forge test --root contracts --match-path 'test/fork/*'   # needs RPC access
python3 scripts/seeded-bugs.py
pnpm web:build
pnpm web:preview
```

The contract tests use our partners' own contracts wherever they exist, not stand-ins for them. Unit and fork tests run on live BSC state, against Flap's real Portal, our deployed OpenFour Core, PancakeSwap and Zama's deployed contracts. The OpenFour launch tests — including [`OpenFourPriceLauncher`](contracts/src/adapters/OpenFourPriceLauncher.sol) (`openfour-price-v0.1.0`, `21,510 B` runtime) — also run on local copies of Four.meme's official Core ([`OpenFourOfficialCore.fork.t.sol`](contracts/test/fork/OpenFourOfficialCore.fork.t.sol) and [`OpenFourPriceOfficialCore.fork.t.sol`](contracts/test/fork/OpenFourPriceOfficialCore.fork.t.sol)), on BSC testnet and BNB mainnet. Those tests act as Four.meme's owner to sign the launch and list our modules, which Four.meme itself has not done. Zama's service that computes on ciphertexts is not on a fork, so its official Foundry kit (`@fhevm/forge`) does that part. The one hand-written stand-in is `FaultyOpenFourCore`, which misbehaves on purpose in ways the real Core does not. [`AllSystemsCost.t.sol`](contracts/test/unit/AllSystemsCost.t.sol) meters all 5 contract systems against Zama's `HCULimit v0.5.0` ([gas/HCU table](docs/gas-table.md), peak `5,445,224` tx HCU / `2,559,064` depth, asserting winner == loser `claim()` uniformity). The fuzz tests play random raises against the same contracts from a saved snapshot, and `seeded-bugs.py` plants **66 bugs** across 10 Solidity files and requires the fuzz tests to catch every one (sharded across 6 CI jobs). Automated static analysis ([Slither `0.11.6`](docs/security-audit.md)) triaged 263 raw findings with 0 confirmed exploitable High/Medium vulnerabilities; it is not an independent human audit.

For the browser tests, build the web app, run `pnpm --filter @cipherraise/web exec playwright install chromium` once, then `pnpm --filter @cipherraise/web test:e2e`. They read BSC Testnet but send no transactions, and CI runs them on every push to `main` and every pull request. The separate `test:live` suite sends transactions and is not part of this walkthrough.

Additional read-only / packaging deliverables: [`flap-ui/vault-detail/`](flap-ui/vault-detail/) (official Format-6 Flap `CrowdTaxVault` UI package, SHA-256 `7a5e5e1361700af690849684f247d8689914fab8a463755165581f9dcdb7c7af`), [`docs/empirical-benchmark.md`](docs/empirical-benchmark.md) (4,000-block BSC Mainnet scan of 231 Four.meme `TokenManager2` + 574 Flap BCP launches), [`docs/openfour-submission.md`](docs/openfour-submission.md), and [`docs/hackquest-submission-copy.md`](docs/hackquest-submission-copy.md).

## Source and licensing

[Web app](apps/web/src/) · [Contracts](contracts/src/) · [Architecture](docs/architecture.md) · [Testnet runs](evidence/) · [Gas measurements](docs/gas-table.md) · [MIT license](LICENSE)

The app also includes an opt-in **Nym app-RPC routing** toggle with a 4-part JSON report (`/visible`, covering app-originated RPC reads only — wallet-extension broadcasts use the wallet's own RPC) and **WebCrypto PBKDF2+AES-GCM stealth keystores** for `claimTo` / `claimToWithSig` across share, dividend, and OpenFour returned-quote claims, plus an in-memory stealth balance viewer on `/wallet`. See [docs/limits.md](docs/limits.md) for the `Claimed(contributor, recipient)` and gas-funding boundaries.

Nym routing check: [nym-routing-report.json](evidence/nym-routing-report.json) comes from a strict-CSP Playwright run that shows no direct app RPC calls in Nym mode. A separate [live mixnet run](evidence/nym-live-routing-report.json) connected the tunnel, routed 20 app reads and sent 0 direct RPC requests. The Run 10 on-chain check did not finish over the mixnet, so this shows routing works, not that every page does. The cause was ours: one 60-second limit covered the whole check, and the app then cancelled its own queued reads. Reads made together now share one request and a check has its own five-minute limit. No live mixnet run has repeated the check since.

The [Flap interfaces and base contracts](contracts/src/flap/) are vendored from [FlapPoolLaunchVaultExample](https://github.com/flap-sh/FlapPoolLaunchVaultExample/tree/29334f689774f6b3a39720b3fc802ab0d6a61718). Third-party licenses and marks remain with their owners.
