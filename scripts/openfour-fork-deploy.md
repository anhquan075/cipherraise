# OpenFour fork on BSC Testnet (Phase 7, step 2)

Made on 19 Dec 2026 with OpenFour's own toolkit (`developer/fork-deploy` in the public repo `four-meme-community/openfour-docs`), by the CipherRaise deployer account on chain 97. The key was passed through the environment and is not in any file here. Nothing was changed in the toolkit.

```bash
git clone --depth 1 https://github.com/four-meme-community/openfour-docs.git
cd openfour-docs/developer/fork-deploy
npm install
DEPLOYER_PRIVATE_KEY=... npm run fork:dry   # reads the chain, sends nothing
DEPLOYER_PRIVATE_KEY=... npm run fork       # about 50 transactions, a few minutes, under 0.01 tBNB
```

This is **our own fork**, not OpenFour's production deployment. The deployer owns the fork Registry and is `Core.signer`, so the signature `createToken` needs is ours. Production Registry and Core exist only on mainnet and are registered by OpenFour after an audit.

| Contract | Address |
|---|---|
| Registry (ours) | `0xcEFf50BBFba6735D879dC76B52931dF4d2b21F50` |
| Core (ours) | `0x4C4ED54F3c9277d7284b115F42E02C4427B02999` |
| Tools | `0x781eE0d82563DdB524F2A2BD2198f3206202F271` |
| FeeRouter | `0xd8CcbE8dFE5089c94bF2e02F8317ddee59A79Aef` |
| CreateDeployer | `0x6212EdC589B14008C7Acfa63cc33572F7Ced42d0` |
| WBNB | `0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd` |
| Deployer, treasury, signer, preset author | `0xb892f92b1d9DC71Bcdca2F9C3342aabEd5e51A50` |

Presets copied onto the fork Registry: `bondingV1` (1778027615722), `bondingTaxV1` (1778027615723), `stock4TaxV1` (1778027615733). Registry, Core and Tools have code on chain (checked by a read).

**Hand-made token (done 19 Dec, by OpenFour's script; we have not yet produced the encoding or a signature in our own code, or from a contract caller):** `PRESET=bondingV1 RAISE_AMOUNT=0.005 npm run create-test-preset`, sent from the deployer. Token `0xBf51c677db7A6DBf214062a949343304c94512da`, vault `0x469D259c9499d0fa03d4D9F4e02B7EE46f964af9`, create tx `0xf76a8c98858d6483191b21d2b54b3afa52101eb03edea8a94b68ca113d52fc37`, buy tx `0x17aa7ff90749acdf3493156670acd7e59a7ec990a3a490f39fb492d6b31b1a5b`. The buy sold out the curve (raised 0.004999999999999998 of 0.005) and the token migrated automatically. This is OpenFour's script, not our adapter. The plan's stop rule is cleared; the adapter and a launcher variant are not started. The signing scheme is `signMessage(keccak256(solidityPacked(["string","uint256","address","bytes32"], ["createOpenFourToken", chainId, caller, keccak256(createArgs)])))`, from `developer/skills/openfour-developer/lifecycle.md`.

## What `createToken` takes (read from the toolkit's `create-test-preset.js`; run once through that script, not re-implemented by us)

`Core.createToken(bytes createArgs, bytes signature) payable returns (address)`.

`createArgs` is one ABI-encoded tuple: `requestId`, `presetId`, `validTimestamp` (now + 1 hour), `createFee` (0), `presaleQuote` (0), `antiSniperEnabled` (false), `partner` (zero address), then a nested tuple `name, symbol, tokenUri, maxSupply, saleAmount, raiseAmount, quoteAsset, tokenSalt, tokenParams, vaultParams, curveParams, tradeParams, migrateParams, customDataParams`. The six `*Params` blobs are encoded from the schemas that `Tools.getPresetEncodeSchemas(presetId)` returns, one per module (token, vault, curve, trade, migrate, custom data). The quote asset is WBNB for the bonding presets.

Two points matter for CipherRaise:
- The token is a bonding curve with a fixed `raiseAmount` target. Nothing ends at a deadline: in the hand-made token run (OpenFour's script, a budget three times the target) the curve sold out and migrated in the buy that reached the target; in our launcher's run it did not (see below). Untested inference: a confidential sale that ends at a deadline and then hands one lump of quote asset to the venue does not map one-to-one onto it.
- Untested inference: the signature binds the caller's address and must come from `Core.signer`, so a launcher contract as caller needs `Core.signer` to sign for it off-chain (a contract cannot make an ECDSA `signMessage` signature itself, and whether Core accepts ERC-1271 is not checked). On mainnet the signer belongs to OpenFour.

## The launcher variant (`contracts/src/adapters/`, 19 Dec)

`OpenFourCrowdLauncher` and `OpenFourCrowdLauncherFactory` are new files. The frozen launcher and `src/flap` are untouched. The raise, reveal, claim and refund code is copied byte for byte (Opus diffed it against the frozen launcher). `launch(createArgs, signature)` replaces the Flap Portal call: it checks the arguments, calls `Core.createToken`, then `Core.buyByBudget` with the whole revealed total, and wraps what the buy returned into the `cTOKEN` share token.

Differences a reader must know:
- **No pool, no tax vault, no Flap salt.** The tokens are OpenFour's, on its bonding curve. `creatorTranche()` is a share of what the buy returned and reads 0 before launch.
- **Not upgradeable.** Launchers are minimal-proxy clones. The Flap path uses beacon proxies.
- **What the token is, is fixed at creation of the raise:** preset id, max supply, sale amount, token URI (equal to `meta`) and, if the creator sets it, a hash of the six params blobs. The signed `raiseAmount` must be between the revealed total and twice that. Name, symbol and quote asset must match; fee, presale, partner and anti-sniper must be zero or off.
- **Launch is only as permissionless as the signature.** Anyone can call `launch`, but the arguments need a signature from `Core.signer`. On our fork that is the deployer. On OpenFour's production Core it is OpenFour.
- **Up to 0.1% of the total may stay unspent** in the launcher, with no sweep. Quote sent in from outside is not counted (spend is measured as a balance change).

Tested with a mock `Core` (`test/mocks/MockOpenFourCore.sol`) that checks the signature the way OpenFour's toolkit signs: 19 tests, 84 non-fork tests in total (80 in `test/unit`, 4 gas tests). A mock cannot show these. The first two were then checked on a Foundry fork of the real fork `Core` (`contracts/test/fork/OpenFourFork.t.sol`, nothing sent on chain; the deployer is impersonated to point `Core.signer` at a test key): **a contract caller works, and the token is created and bought inside `launch`**; three wallets claimed pro rata shares, and under 1e-9 WBNB was left unspent. The test does not assert a sell-out or a migration, and the live run (`evidence/testnet-run-5-openfour`) showed none: `Core` takes about 1% fee out of the budget, so with `raiseAmount` equal to the total the curve stays in Trading with about 0.25% of the sale amount unsold. The third is still untested:
- Creator rewards or founder fees that `Core` might send to the launcher, which has no sweep and no `receive()`.
