# Run 26: one amount shared, then taken back

Recorded 26 Dec 2026 on BSC Testnet (chain 97) by `scripts/share-view-live.ts`. It uses two contributors of [Run 23](../testnet-run-23-dividends/) and a new viewer wallet that never held BNB. No contract was deployed or changed: the share is a delegation in Zama's own access-control contract.

| Step | Result |
|---|---|
| Before sharing, the viewer asks for the amount | Zama refused |
| The contributor [shares for one day](https://testnet.bscscan.com/tx/0xcdfd0eb30f86d99d21084eb7788ca6c8a9b01a6a1fd3ad5eb7d4b9558897da18) | The end date is on chain |
| The viewer decrypts | The same amount the contributor reads |
| The viewer asks for another contributor's amount | Zama refused |
| The contributor [stops sharing](https://testnet.bscscan.com/tx/0x7732d5a289ba85c06f431b8ed4427ecca8715cb23d4f12cd470f3445d8712498) | Zama refused the viewer 3 seconds after the transaction confirmed |

`checks.txt` is the script's own output.

The same steps then ran through [the live site](https://cipherraise.vercel.app) with `scripts/share-view-browser.ts`, in two separate browsers: [share](https://testnet.bscscan.com/tx/0x20c5a48bc68b466c8d25c3b175f7a33710ba15596d31355bcd87a0ed86ce781c), decrypt, [stop](https://testnet.bscscan.com/tx/0x5e6beefb2604877d96682d39c00d8535ac126f6198acfbf42bf60467ad94a33c). `live-site.txt` has the output. Both browsers used the site's temporary wallet, so no wallet extension was tested.

**How we know the refusals are Zama's.** The SDK checks the chain first and stops by itself when there is no share. That would prove nothing, because a viewer could remove those checks. The script answers them falsely on purpose, so the request reaches Zama. Only the answer `not_allowed_on_host_acl` counts as a refusal. An outage fails the check. The same request succeeds while the share is active.

What this does not show:

- **The amount, to you.** The script compares the two values in memory and prints neither.
- **Other people.** All wallets are ours and ran by script.
- **Erasing.** Stopping blocks new reads. It cannot take back what a viewer already read.
