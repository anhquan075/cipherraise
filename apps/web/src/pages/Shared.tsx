import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Eye } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, isAddressEqual, type Address, type Hex } from "viem";
import { bscTestnet } from "wagmi/chains";
import { ConnectPrompt } from "../components/ConnectPrompt";
import { DetailRows } from "../components/DetailRows";
import { Hint, HintButton } from "../components/HintButton";
import { CQUOTE_ABI, LAUNCHER_ABI, ZERO_HANDLE, addressUrl } from "../lib/contracts";
import { describeError } from "../lib/friendly-error";
import { shareStatus, type ShareStatus } from "../lib/share-view";
import { usePageMeta } from "../lib/use-page-meta";
import { decryptShared, formatUnits6, sharedUntil } from "../lib/zama";

export function Shared() {
  usePageMeta("Shared amount", "Read a contribution that its owner shared with your wallet.");
  const { address: launcher = "", owner = "" } = useParams<{ address: string; owner: string }>();
  const { address: viewer } = useAccount();
  return (
    <div className="section-pad-tight">
      <div className="container stack-lg shared-page">
        <h1>Shared amount</h1>
        {isAddress(launcher) && isAddress(owner)
          ? <SharedAmount key={`${launcher}:${owner}:${viewer}`} launcher={launcher} owner={owner} viewer={viewer} />
          : <p role="alert">This link is incomplete. Ask the contributor to send it again.</p>}
      </div>
    </div>
  );
}

function SharedAmount({ launcher, owner, viewer }: { launcher: Address; owner: Address; viewer?: Address }) {
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const [raise, setRaise] = useState<{ name: string; symbol: string; unit: string; handle: Hex } | null>(null);
  const [share, setShare] = useState<ShareStatus | null>(null);
  const [amount, setAmount] = useState<bigint | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!publicClient) return;
    let live = true;
    Promise.all([
      publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "name" }),
      publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "symbol" }),
      publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "cQuote" })
        .then(cQuote => publicClient.readContract({ address: cQuote, abi: CQUOTE_ABI, functionName: "symbol" })),
      publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "contributions", args: [owner] }),
      viewer ? sharedUntil({ publicClient, launcher, owner, viewer }) : null,
    ]).then(([name, symbol, unit, handle, expiry]) => {
      if (!live) return;
      setRaise({ name, symbol, unit, handle });
      if (expiry !== null) setShare(shareStatus(expiry, new Date()));
    }, err => { if (live) setError(describeError(err, "Could not read this raise")); });
    return () => { live = false; };
  }, [publicClient, launcher, owner, viewer]);

  if (error) return <p role="alert">{error}</p>;
  if (!raise) return <p className="meta-txt" role="status">Reading the raise</p>;
  if (raise.handle === ZERO_HANDLE) return <p>This wallet has no contribution in this raise.</p>;

  const own = !!viewer && isAddressEqual(viewer, owner);
  const access = !viewer ? "Connect to check"
    : own ? <>This is your own amount. <Link className="accent-link" to={`/raise/${launcher}`}>Read it on the raise page</Link></>
    : !share ? "Checking"
    : share.kind === "none" ? "Not shared with this wallet, or sharing was stopped"
    : share.kind === "ended" ? `Sharing ended ${share.until.toLocaleString()}`
    : share.until ? `Shared with you until ${share.until.toLocaleString()}` : "Shared with you, with no end date";
  const reason = busy ? "Wait for the current request to finish."
    : !viewer ? "Connect the wallet this amount was shared with."
    : own ? "This page is for the wallet you shared with."
    : share?.kind !== "active" ? "Ask the contributor to share with this wallet."
    : !walletClient && "Select BSC Testnet in your wallet.";

  const decrypt = async () => {
    if (!publicClient || !walletClient) return;
    setBusy(true);
    setMessage("Sign in your wallet to read this amount. It costs no gas.");
    try {
      setAmount(await decryptShared({ publicClient, walletClient, launcher, owner, handle: raise.handle }));
      setMessage("Decrypted in this browser. Keep it private.");
    } catch (err) {
      setMessage(describeError(err, "Could not decrypt this amount"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="raise-card stack-md" data-testid="shared-amount">
      <DetailRows rows={[
        ["Raise", <Link className="accent-link" to={`/raise/${launcher}`}>{raise.name} ({raise.symbol})</Link>],
        ["Contributor", <a className="accent-link raise-mono" href={addressUrl(owner)} target="_blank" rel="noreferrer"><span>{owner}</span></a>],
        ["Contributed", <span className="num">{amount === null ? "Encrypted" : `${formatUnits6(amount)} ${raise.unit}`}</span>],
        ["Access", <span className="with-hint">{access}<Hint label="About this access">
          You can read what this wallet contributed to this raise. You cannot move its funds or read anyone else's amount.
        </Hint></span>],
      ]} />
      <ConnectPrompt primary>Connect the wallet this amount was shared with.</ConnectPrompt>
      <div>
        <HintButton type="button" className="btn btn--primary btn--sm" reason={reason} onClick={decrypt}>
          <Eye size={14} aria-hidden="true" /> {busy ? "Decrypting" : "Decrypt this amount"}
        </HintButton>
      </div>
      {message && <p className="meta-txt" role="status">{message}</p>}
    </section>
  );
}
