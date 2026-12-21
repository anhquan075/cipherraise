import { HintButton } from "./HintButton";
import { useState } from "react";
import { isHash } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import type { RaiseSnapshot } from "./RaiseStatus";
import type { dividendRecord, PayoutKind } from "../lib/payout-check";
import { verifyPayout } from "../lib/verify-payout";
import { MotionSwap } from "./MotionSwap";

interface Props {
  raise: RaiseSnapshot;
  kind: PayoutKind;
  lastHash: string | null;
}

export function PayoutCheck(props: Props) {
  const { address } = useAccount();
  if (!address) return null;
  return <CheckForm key={`${props.raise.address}:${address}:${props.lastHash}`} {...props} owner={address} />;
}

function CheckForm({ raise, kind, lastHash, owner }: Props & { owner: `0x${string}` }) {
  const label = kind === "leftover" ? "returned quote" : kind;
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const [hash, setHash] = useState(lastHash ?? "");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [record, setRecord] = useState<ReturnType<typeof dividendRecord>>();
  const checkHint = busy ? "Wait for the receipt and private balance checks to finish."
    : !walletClient ? "Connect the contributor wallet on BSC Testnet."
    : !publicClient ? "Wait for the BSC Testnet connection."
    : !isHash(hash) && `Paste the ${label} transaction hash: 0x followed by 64 hex digits.`;

  async function check() {
    if (!publicClient || !walletClient || !isHash(hash)) return;
    setBusy(true);
    setRecord(undefined);
    setStatus("Checking the receipt and requesting private wallet reads…");
    try {
      const result = await verifyPayout(publicClient, walletClient, owner, raise, kind, hash);
      if (result === "ambiguous") {
        setStatus("Inconclusive. The block changed or contains other activity that prevents isolating this payout.");
      } else if (result === "third-party-recipient") {
        setStatus(`Claim confirmed for your contribution to a separate/stealth recipient. Unlock that keystore in /wallet to inspect its private balance.`);
      } else if (result === "wrong-claim") {
        setStatus(`Not checked. Use a successful ${label} transaction from this raise that paid your own contribution to this wallet.`);
      } else {
        if (typeof result === "object") setRecord(result);
        const passed = typeof result === "object" ? result.localCheck === "pass" : result;
        setStatus(passed ? `Pass: your ${label} increased your balance by the expected amount.`
          : kind === "leftover" ? "No matching positive return. A small allocation can round down to zero."
          : "Fail: no positive payout or the balance change did not match.");
      }
    } catch {
      setStatus("Inconclusive. Check the hash and wallet permissions. Older blocks may require an archive RPC.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="advanced">
      <summary>Verify my {label} balance</summary>
      <div className="advanced__body stack-sm">
        <p className="meta-txt">For claims to yourself, including relayed claims. Sign to compare balances locally. Only the result is shown.</p>
        <label className="field-group meta-txt">
          {kind === "refund" ? "Refund" : "Claim"} transaction hash
          <input className="input num" value={hash} placeholder="0x…" autoComplete="off" disabled={busy}
            onChange={(e) => { setHash(e.target.value.trim()); setStatus(""); setRecord(undefined); }} />
        </label>
        {hash && !isHash(hash) && <p className="meta-txt">Use 0x followed by 64 hexadecimal characters.</p>}
        <HintButton className="btn btn--secondary btn--sm" type="button" onClick={check}
          reason={checkHint}>Check balance change</HintButton>
        <div role="status"><MotionSwap swapKey={status}><p className="meta-txt">{status}</p></MotionSwap></div>
        {record && <div className="stack-xs">
          <a className="accent-link" download={`dividend-${hash.slice(0, 12)}.json`}
            href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(record, null, 2))}`}>
            Save {record.claim} claim result
          </a>
          <p className="meta-txt">Local check, not an independent proof. The receipt identifies the wallet. No balances or amounts are saved.</p>
        </div>}
      </div>
    </details>
  );
}
