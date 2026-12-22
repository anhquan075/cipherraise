import { Hint, HintButton, walletHint } from "./HintButton";
import { useCallback, useEffect, useState } from "react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import type { RaiseSnapshot } from "./RaiseStatus";
import { PayoutCheck } from "./PayoutCheck";
import { StealthRecipientControl } from "./StealthRecipientControl";
import { txUrl } from "../lib/contracts";
import { OPENFOUR_LAUNCHER_ABI } from "../lib/openfour";
import { describeError } from "../lib/friendly-error";
import { waitForRaiseTx } from "../lib/raise-receipts";

/**
 * After an OpenFour launch the curve is sold out, and OpenFour's Core hands back the part of the budget the curve did not
 * need. The launcher wraps it as confidential quote and each contributor claims `floor(contribution x leftover / total)`
 * with a second call, separate from the share claim so each transaction stays small. Nothing is shown here about the amount.
 */
export function OpenFourLeftoverPanel({ raise }: { raise: RaiseSnapshot }) {
  const { address: launcher, quoteSymbol } = raise;
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const [units, setUnits] = useState<bigint | null>(null);
  const [recipient, setRecipient] = useState("");
  const [claimed, setClaimed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!publicClient) return;
    const u = await publicClient.readContract({ address: launcher, abi: OPENFOUR_LAUNCHER_ABI, functionName: "leftoverUnits" });
    setUnits(u);
    if (address) {
      setClaimed(await publicClient.readContract({ address: launcher, abi: OPENFOUR_LAUNCHER_ABI, functionName: "leftoverClaimed", args: [address] }));
    }
  }, [publicClient, launcher, address]);

  useEffect(() => {
    void load().catch(() => setUnits(null));
  }, [load]);

  const claim = async () => {
    if (!walletClient || !publicClient || !address) return;
    const dest = recipient.trim() || address;
    if (!isAddress(dest)) {
      setStatus("Enter a valid recipient address.");
      return;
    }
    setBusy(true);
    setStatus(`Claiming your share of the returned quote to ${dest}...`);
    try {
      if (await publicClient.readContract({ address: launcher, abi: OPENFOUR_LAUNCHER_ABI, functionName: "leftoverClaimed", args: [address] })) {
        setClaimed(true);
        setStatus("This wallet already claimed its returned quote.");
        return;
      }
      const hash = await walletClient.writeContract({
        address: launcher,
        abi: OPENFOUR_LAUNCHER_ABI,
        functionName: "claimLeftoverTo",
        args: [dest],
        account: address,
        chain: bscTestnet,
        gas: 3_000_000n,
      });
      setLastHash(await waitForRaiseTx(publicClient, launcher, address, "leftover", hash));
      setClaimed(true);
      setStatus(`Claim confirmed to ${dest}. Check your balance change below.`);
      await load();
    } catch (err) {
      setStatus(describeError(err, "Could not confirm the returned quote"));
    } finally {
      setBusy(false);
    }
  };

  if (units === null || units === 0n) return null;
  return (
    <div className="stack-xs" data-testid="openfour-leftover-panel">
      <p className="meta-txt with-hint">
        Your share of the unused funds, in encrypted c{quoteSymbol}
        <Hint label="About the returned quote">
          The curve sold out, so what it did not use comes back, rounded down{raise.revealedTotal > raise.hardCap && ", together with your part above the raise maximum"}. The total returned and recipient addresses are public.
        </Hint>
      </p>
      <label className="field-group meta-txt">
        Returned quote recipient (leave empty for connected wallet)
        <input
          type="text"
          className="input num"
          placeholder={address ?? "0x..."}
          value={recipient}
          onChange={(e) => setRecipient(e.target.value)}
          disabled={claimed || busy}
        />
      </label>
      <StealthRecipientControl label="returned quote" onSelectRecipient={(addr) => setRecipient(addr)} />
      <HintButton type="button" className="btn btn--primary" reason={claimed ? "This wallet already claimed its returned quote." : walletHint(busy, address)} onClick={() => void claim()}>
        {claimed ? "Returned quote claimed" : busy ? "Claiming" : "Claim returned quote"}
      </HintButton>
      {status && <p className="meta-txt">{status}</p>}
      {lastHash && (
        <a className="meta-txt" href={txUrl(lastHash)} target="_blank" rel="noreferrer">
          View transaction
        </a>
      )}
      <PayoutCheck raise={raise} kind="leftover" lastHash={lastHash} />
    </div>
  );
}
