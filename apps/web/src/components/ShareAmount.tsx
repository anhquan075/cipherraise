import { useEffect, useState, type FormEvent } from "react";
import { Copy, Share2 } from "lucide-react";
import { usePublicClient, useWalletClient } from "wagmi";
import { isAddress, type Address } from "viem";
import { bscTestnet } from "wagmi/chains";
import { LAUNCHER_ABI, ZERO_HANDLE, txUrl } from "../lib/contracts";
import { SHARE_DAYS, shareExpiry, shareProblem, shareStatus, sharedPath, type ShareDays, type ShareStatus } from "../lib/share-view";
import { sharedUntil, shareReading, stopSharing } from "../lib/zama";
import { describeError } from "../lib/friendly-error";
import { Hint, HintButton } from "./HintButton";
import type { RaiseSnapshot } from "./RaiseStatus";

/** Lets a contributor give one wallet a time-limited look at their own amount. Hidden from wallets with no contribution. */
export function ShareAmount({ raise, owner }: { raise: RaiseSnapshot; owner: Address }) {
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const [joined, setJoined] = useState(false);
  const [viewer, setViewer] = useState("");
  const [days, setDays] = useState<ShareDays>(7);
  const [share, setShare] = useState<{ viewer: Address; status: ShareStatus } | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [hash, setHash] = useState("");

  const to = viewer.trim();
  const problem = shareProblem({ viewer, owner, launcher: raise.address, auditor: raise.auditor });
  const status = share && share.viewer === to ? share.status : null;

  useEffect(() => {
    if (!publicClient) return;
    let live = true;
    publicClient.readContract({ address: raise.address, abi: LAUNCHER_ABI, functionName: "contributions", args: [owner] })
      .then(handle => { if (live) setJoined(handle !== ZERO_HANDLE); }, () => {});
    return () => { live = false; };
  }, [publicClient, raise.address, owner]);

  // Look the address up as soon as it is complete, so an active share offers "Stop sharing" instead of "Share".
  useEffect(() => {
    if (!publicClient || problem || !isAddress(to)) return;
    let live = true;
    sharedUntil({ publicClient, launcher: raise.address, owner, viewer: to }).then(
      expiry => { if (live) setShare({ viewer: to, status: shareStatus(expiry, new Date()) }); },
      err => { if (live) setMessage(describeError(err, "Could not check this address")); },
    );
    return () => { live = false; };
  }, [publicClient, problem, to, raise.address, owner]);

  if (!joined) return null;

  const run = async (stop: boolean) => {
    if (!publicClient || !walletClient || problem || !isAddress(to)) return;
    setBusy(true);
    setHash("");
    setMessage("Confirm in your wallet, then wait for BSC Testnet.");
    try {
      const call = { publicClient, walletClient, launcher: raise.address, viewer: to };
      const until = shareExpiry(new Date(), days);
      setHash(stop ? await stopSharing(call) : await shareReading({ ...call, until }));
      setShare({ viewer: to, status: stop ? { kind: "none" } : { kind: "active", until } });
      setMessage(stop ? "Sharing stopped. New reads are refused." : "Shared. Send them the link.");
    } catch (err) {
      setMessage(describeError(err, stop ? "Could not stop sharing" : "Could not share"));
    } finally {
      setBusy(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(status?.kind === "active");
  };
  const copy = async () => {
    const link = `${window.location.origin}${sharedPath(raise.address, owner)}`;
    try {
      await navigator.clipboard.writeText(link);
      setMessage("Link copied.");
    } catch {
      setMessage(link);
    }
  };

  const wait = busy ? "Wait for the current wallet request to finish." : !walletClient && "Reconnect your wallet.";
  return (
    <details className="share-amount" data-testid="share-amount">
      <summary><Share2 size={16} aria-hidden="true" /> Share my amount</summary>
      <form className="stack-sm" onSubmit={submit}>
        <label className="field-group">
          <span className="label-txt">Wallet that can see it</span>
          <input className="input num" value={viewer} placeholder="0x..." spellCheck={false} autoComplete="off"
            aria-invalid={!!to && !!problem} disabled={busy}
            onChange={event => { setViewer(event.target.value); setMessage(""); setHash(""); }} />
        </label>
        {status?.kind === "active" ? (
          <>
            <p className="meta-txt">{status.until ? `Shared until ${status.until.toLocaleString()}` : "Shared with no end date"}</p>
            <div className="row-wrap">
              <button type="button" className="btn btn--primary btn--sm" onClick={copy}><Copy size={14} aria-hidden="true" /> Copy link</button>
              <HintButton type="submit" className="btn btn--secondary btn--sm" reason={wait}>Stop sharing</HintButton>
            </div>
          </>
        ) : (
          <>
            <label className="field-group">
              <span className="label-txt">For</span>
              <select className="input" value={days} disabled={busy} onChange={event => setDays(Number(event.target.value) as ShareDays)}>
                {SHARE_DAYS.map(n => <option key={n} value={n}>{n === 1 ? "1 day" : `${n} days`}</option>)}
              </select>
            </label>
            <div className="with-hint">
              <HintButton type="submit" className="btn btn--primary btn--sm" reason={problem || wait || (!status && "Checking this address.")}>Share</HintButton>
              <Hint label="About sharing">
                They can read what you contributed here{raise.priced && ", your highest price"}, and work out your token share and dividends from public figures. They
                cannot move your funds. The share itself is public: anyone can see both addresses. You can stop it, but not take
                back what they already read.
              </Hint>
            </div>
          </>
        )}
        {message && <p className="meta-txt" role="status">
          {message}{" "}
          {hash && <a className="accent-link" href={txUrl(hash)} target="_blank" rel="noreferrer">Receipt</a>}
        </p>}
      </form>
    </details>
  );
}
