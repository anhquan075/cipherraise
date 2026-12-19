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
- The token is a bonding curve with a fixed `raiseAmount` target. Nothing ends at a deadline: in our run the curve sold out and migrated in the buy that reached the target. Untested inference: a confidential sale that ends at a deadline and then hands one lump of quote asset to the venue does not map one-to-one onto it.
- Untested inference: the signature binds the caller's address and must come from `Core.signer`, so a launcher contract as caller needs `Core.signer` to sign for it off-chain (a contract cannot make an ECDSA `signMessage` signature itself, and whether Core accepts ERC-1271 is not checked). On mainnet the signer belongs to OpenFour.
