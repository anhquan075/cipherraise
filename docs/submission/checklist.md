# Submission checklist (draft)

Status on 20 Dec 2026. Items marked **[owner]** need a person. Drafts: [owner pack](owner-pack.md).

**Agent review, 20 Dec (not an audit).** A fresh-context agent checked the checklist and README at `04b643d` in a fresh local clone in Docker (Node 22.24.0, pnpm 10.11.0, Forge 1.7.1, solc 0.8.27). Install, dev server, contract build, 107 Forge tests including forks, web typecheck, 56 web tests, 35 script tests and production build passed. The hosted home and proof routes returned HTTP 200. Repeat the checklist review on 14 Jan against the final submission.

| Item | Status |
|---|---|
| Code, README, limits, threat model, proof page | Done in the repo |
| Flap testnet runs | [Launch](../../evidence/testnet-run-1/transactions.md) and [refund](../../evidence/testnet-run-2-refund/transactions.md) by script. Runs [3](../../evidence/testnet-run-3-app/) and [4](../../evidence/testnet-run-4-full-flow/) used a local build and test wallets. Five-wallet recording and privacy checks on that run still due |
| Abort runs on testnet | 20 Dec: [abortLaunch](https://testnet.bscscan.com/tx/0x43f911ec22f87c58a4d46d18e6b1044d6bb05919af8ba4048d0f675990f84b8d) and [refund](https://testnet.bscscan.com/tx/0xb8d67f774183f6774030c91172e40d69601aebdf43e944952a60eb303c0ba93b) succeeded, balance not decrypted. `abortStalledClose` opens 26 Dec, 08:54 UTC |
| Hosting | **Do not sign yet.** On 20 Dec the [public site](https://cipherraise.vercel.app) returned the SPA on eight routes, but `index-D-sih17j.js` contained the old OpenFour v1.0.0 factory and not v1.1.0. Publish the approved build and [compare it](hosted-run.md#before-signing) before recording. HTTP 200 is not a wallet test. |
| Repository | Private on 20 Dec. **[owner]** approve the public release and review all reachable history before 12 Jan. An ignore rule cannot hide prior commits. |
| Video, three minutes at most, a real person and voice | **[owner]** script in `video-script.md` |
| X thread posted and linked | **[owner]** draft in `x-thread.md` |
| Flap creation and listing | [Screenshots](flap-track.md#screenshots-of-flaps-own-pages) show the Run 1 listing and public creation route error. **[owner]** ask for the supported testnet preview URL |
| Source verification | 20 Dec: [Sourcify v2](https://sourcify.dev/server/v2/contract/97/0x4F9f6ed703e94b90b1b1D8235E72e2256c95e962) returned `runtimeMatch: match` for the nine Flap-path entries plus our OpenFour launcher factory and implementation in the [record](../../contracts/deployments/bsc-testnet.json). One share deployer serves both. No records for the two beacons, fork Core, Registry or WBNB adapter. BscScan verification or explicit waiver still pending. |
| Private payouts | [Read-only checks](hosted-run.md) isolated four receipts. No balances decrypted. Owner signatures and a new hosted run still needed |
| Zama write-up | Text in `zama-track.md` |
| Questions to the organisers (multiple tracks, factory enablement, HackQuest votes, real-person video rule) | **[owner]** confirm whether the tracks question was posted on 17 Dec, then send outstanding questions by 22 Dec |
| Re-read every track page for changes | **[owner]** on 11 Jan |
| HackQuest entry with four links, submitted 12 hours before the deadline | **[owner]** |
| Four.meme write-up and partner form | [Guide](fourmeme-track.md): runs 5 (script) and 6 (local app) used v1.0.0. [Run 7](../../evidence/testnet-run-7-openfour/README.md) sold out the curve and checked three leftover claims on v1.1.0, by script on our fork with our signer. **[owner]** 5 Jan go/no-go and partner form |
| Links checked from a clean browser profile and a phone | **[owner]** |
