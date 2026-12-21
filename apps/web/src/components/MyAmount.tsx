import { HintButton, walletHint } from "./HintButton";
import { useState } from "react";
import { Eye } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { zeroAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import { CQUOTE_ABI, LAUNCHER_ABI, ZERO_HANDLE, shortHex } from "../lib/contracts";
import { decryptUserHandles, formatUnits6 } from "../lib/zama";
import type { RaiseSnapshot } from "./RaiseStatus";
import { ObserverYouLens } from "./ObserverYouLens";
import { describeError } from "../lib/friendly-error";

export function MyAmount({ raise, onChecked }: { raise: RaiseSnapshot; onChecked?: () => void }) {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [myContrib, setMyContrib] = useState<string | null>(null);
  const [myQuoteBal, setMyQuoteBal] = useState<string | null>(null);
  const [myShareBal, setMyShareBal] = useState<string | null>(null);
  const [contribHandle, setContribHandle] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const decryptMine = async () => {
    if (!address || !publicClient || !walletClient) return;
    setBusy(true);
    setStatus("Requesting EIP-712 user decryption permission for your ciphertexts...");
    try {
      const hasShare = raise.shareToken !== zeroAddress;
      const [cHandle, qHandle, sHandle] = await Promise.all([
        publicClient.readContract({
          address: raise.address,
          abi: LAUNCHER_ABI,
          functionName: "contributions",
          args: [address],
        }),
        publicClient.readContract({
          address: raise.cQuote,
          abi: CQUOTE_ABI,
          functionName: "confidentialBalanceOf",
          args: [address],
        }),
        hasShare
          ? publicClient.readContract({
              address: raise.shareToken,
              abi: CQUOTE_ABI,
              functionName: "confidentialBalanceOf",
              args: [address],
            })
          : ZERO_HANDLE,
      ]);
      setContribHandle(cHandle);

      const clear = await decryptUserHandles({
        publicClient,
        walletClient,
        targets: [
          { handle: cHandle, contractAddress: raise.address },
          { handle: qHandle, contractAddress: raise.cQuote },
          ...(hasShare ? [{ handle: sHandle, contractAddress: raise.shareToken }] : []),
        ],
      });
      const clearContrib = clear.get(cHandle)!;
      setMyContrib(formatUnits6(clearContrib));
      setMyQuoteBal(formatUnits6(clear.get(qHandle)!));
      if (hasShare) setMyShareBal(formatUnits6(clear.get(sHandle)!));

      onChecked?.();
      setStatus(
        clearContrib === 0n && raise.state === 2
          ? "No credit remains. Verify your refund against its receipt to confirm the balance change."
          : clearContrib === 0n
          ? "Your credited contribution is 0. If you submitted a transfer and it did not grow, either walletCap/hardCap or your wrapped balance triggered a silent refund and returned funds to your cQUOTE balance."
          : "Decrypted locally for your connected wallet only."
      );
    } catch (err) {
      setStatus(describeError(err, "Decryption failed or was cancelled"));
    } finally {
      setBusy(false);
    }
  };

  const rows = [
    { label: "Contributed", value: myContrib },
    { label: `c${raise.quoteSymbol}`, value: myQuoteBal },
    { label: `c${raise.symbol} share`, value: myShareBal },
  ];

  return (
    <div className="stack-md" data-testid="my-amount" data-connected={Boolean(address)}>
      <ObserverYouLens address={address} rows={rows} idleHint="Connect a wallet to see your side." />

      {contribHandle && <p className="meta-txt raise-mono">Handle {shortHex(contribHandle)}</p>}

      <div>
        <HintButton type="button" className="btn btn--secondary btn--sm" reason={walletHint(busy, address)} onClick={decryptMine}>
          <Eye size={14} aria-hidden="true" />
          <span>{busy ? "Decrypting" : "Decrypt mine"}</span>
        </HintButton>
      </div>

      {status && <p className="meta-txt" role="status">{status}</p>}
    </div>
  );
}
