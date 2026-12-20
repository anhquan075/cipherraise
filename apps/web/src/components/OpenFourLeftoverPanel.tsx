import { useCallback, useEffect, useState } from "react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import type { Address } from "viem";
import { txUrl } from "../lib/contracts";
import { OPENFOUR_LAUNCHER_ABI } from "../lib/openfour";
import { describeError } from "../lib/friendly-error";
import { waitForSuccess } from "../lib/wait-for-success";

/**
 * After an OpenFour launch the curve is sold out, and OpenFour's Core hands back the part of the budget the curve did not
 * need. The launcher wraps it as confidential quote and each contributor claims `floor(contribution x leftover / total)`
 * with a second call, separate from the share claim so each transaction stays small. Nothing is shown here about the amount.
 */
export function OpenFourLeftoverPanel({ launcher, quoteSymbol }: { launcher: Address; quoteSymbol: string }) {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const [units, setUnits] = useState<bigint | null>(null);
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
    setBusy(true);
    setStatus("Claiming your share of the returned quote...");
    try {
      const hash = await walletClient.writeContract({
        address: launcher,
        abi: OPENFOUR_LAUNCHER_ABI,
        functionName: "claimLeftoverTo",
        args: [address],
        account: address,
        chain: bscTestnet,
        gas: 3_000_000n,
      });
      setLastHash(hash);
      await waitForSuccess(publicClient, hash);
      setStatus(`Encrypted c${quoteSymbol} sent to your wallet.`);
      await load();
    } catch (err) {
      setStatus(describeError(err, "Claim reverted"));
    } finally {
      setBusy(false);
    }
  };

  if (units === null || units === 0n) return null;
  return (
    <div className="stack-xs" data-testid="openfour-leftover-panel">
      <p className="meta-txt">
        The curve sold out, so OpenFour&apos;s Core handed part of the budget back to the launcher. It is shared among contributors in
        proportion to their contributions and paid as encrypted c{quoteSymbol}. Nobody can see your part. Only the whole size of the
        returned amount is public.
      </p>
      <button type="button" className="btn btn--primary" disabled={busy || !address || claimed} onClick={() => void claim()}>
        {claimed ? "Returned quote claimed" : busy ? "Claiming" : "Claim returned quote"}
      </button>
      {status && <p className="meta-txt">{status}</p>}
      {lastHash && (
        <a className="meta-txt" href={txUrl(lastHash)} target="_blank" rel="noreferrer">
          View transaction
        </a>
      )}
    </div>
  );
}
