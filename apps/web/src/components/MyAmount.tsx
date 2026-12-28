import { HintButton, walletHint } from "./HintButton";
import { useState } from "react";
import { Eye } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { zeroAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import { CQUOTE_ABI, LAUNCHER_ABI, PRICE_LAUNCHER_ABI, ZERO_HANDLE, shortHex } from "../lib/contracts";
import { decryptUserHandles, formatUnits6 } from "../lib/zama";
import { formatPrice, levelOf, priceAtLevel, priceOutcome } from "../lib/price-limit";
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
  const [myLevel, setMyLevel] = useState<number | null>(null);
  const [outcome, setOutcome] = useState<ReturnType<typeof priceOutcome> | null>(null);
  const [contribHandle, setContribHandle] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  const decryptMine = async () => {
    if (!address || !publicClient || !walletClient) return;
    setBusy(true);
    setStatus("Requesting EIP-712 user decryption permission for your ciphertexts...");
    try {
      const hasShare = raise.shareToken !== zeroAddress;
      const [cHandle, qHandle, sHandle, lHandle] = await Promise.all([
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
        raise.priced
          ? publicClient.readContract({ address: raise.address, abi: PRICE_LAUNCHER_ABI, functionName: "maxLevel", args: [address] })
          : ZERO_HANDLE,
      ]);
      setContribHandle(cHandle);

      const clear = await decryptUserHandles({
        publicClient,
        walletClient,
        targets: [
          { handle: cHandle, contractAddress: raise.address },
          { handle: qHandle, contractAddress: raise.cQuote },
          ...(raise.priced ? [{ handle: lHandle, contractAddress: raise.address }] : []),
          ...(hasShare ? [{ handle: sHandle, contractAddress: raise.shareToken }] : []),
        ],
      });
      const clearContrib = clear.get(cHandle)!;
      setMyContrib(formatUnits6(clearContrib));
      setMyQuoteBal(formatUnits6(clear.get(qHandle)!));
      if (hasShare) setMyShareBal(formatUnits6(clear.get(sHandle)!));

      if (raise.priced && lHandle !== ZERO_HANDLE) {
        const level = levelOf(clear.get(lHandle)!);
        setMyLevel(level);
        // Refunds pay the whole contribution, so only a raise that found its price has an outcome to work out.
        setOutcome(raise.revealedTotal > 0n && raise.state !== 2 && clearContrib > 0n ? priceOutcome(raise, { amount: clearContrib, level }) : null);
      }

      onChecked?.();
      setStatus(
        clearContrib === 0n && raise.state === 2
          ? "No credit remains. Verify your refund against its receipt to confirm the balance change."
          : clearContrib === 0n
          ? "Your credited contribution is 0. If you sent a contribution, it was over the wallet limit or over your wrapped balance, so all of it went back to your wrapped balance."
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
    ...(raise.priced ? [{ label: "Highest price", value: myLevel === null ? null : `${formatPrice(priceAtLevel(raise, myLevel))} ${raise.quoteSymbol}` }] : []),
    { label: `c${raise.quoteSymbol}`, value: myQuoteBal },
    { label: `c${raise.symbol} share`, value: myShareBal },
  ];

  return (
    <div className="stack-md" data-testid="my-amount" data-connected={Boolean(address)}>
      <ObserverYouLens address={address} rows={rows} idleHint="Connect a wallet to see your side." />

      {outcome && (
        <p className="notice-band meta-txt" data-testid="price-outcome" data-bought={outcome.bought}>
          {outcome.bought
            ? <>You buy at the final price. Your claim: <strong>{formatUnits6(outcome.tokens)} c{raise.symbol}</strong>{outcome.back > 0n && <> and <strong>{formatUnits6(outcome.back)} c{raise.quoteSymbol}</strong> back</>}.</>
            : <>The final price is above your limit. Your claim returns all <strong>{formatUnits6(outcome.back)} c{raise.quoteSymbol}</strong>.</>}
        </p>
      )}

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
