import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ShieldCheck } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { describeError } from "../lib/friendly-error";
import { joinList } from "../lib/join-list";
import { codesFromHash, codesProblem, listLink, parseCodes, readCodes, saveCodes } from "../lib/member-list";
import { TEMPORARY_WALLET } from "../lib/wagmi";
import { GasFaucet } from "./GasFaucet";
import { Hint, HintButton, walletHint } from "./HintButton";
import { CopyButton, RestoreMember, localStorageOrNothing, useMember } from "./MemberCode";
import type { RaiseSnapshot } from "./RaiseStatus";

/** Chat apps cut links longer than about 4,000 characters. Above this many members the button copies the codes instead. */
const MOST_IN_LINK = 90;
const ARTIFACTS = { wasm: "/semaphore/semaphore-16.wasm", zkey: "/semaphore/semaphore-16.zkey" };

/** The step before the contribution in a raise with a private list: prove that you are on it, for the connected wallet. */
export function PrivateList({ raise, list, onJoined }: {
  raise: RaiseSnapshot; list: NonNullable<RaiseSnapshot["list"]>; onJoined: () => void;
}) {
  const { address, connector } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const { member, keep } = useMember();
  const [text, setText] = useState(() => {
    const linked = codesFromHash(window.location.hash);
    return (linked.length > 0 ? linked : readCodes(localStorageOrNothing(), raise.address)).join("\n");
  });
  /** The codes that gave the fingerprint on chain. Anything else is never used or kept. */
  const [codes, setCodes] = useState<string[] | null>(null);
  const [problem, setProblem] = useState("");
  const [status, setStatus] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const pasted = parseCodes(text);
    setCodes(null);
    setProblem(pasted.length > 0 ? codesProblem(pasted) ?? "" : "");
    if (pasted.length === 0 || codesProblem(pasted)) return;
    let live = true;
    import("../lib/private-whitelist").then(({ listRoot }) => {
      if (!live) return;
      if (BigInt(listRoot(pasted)) !== list.root) return setProblem("These codes are not the list of this raise. Ask the creator for the member link.");
      saveCodes(localStorageOrNothing(), raise.address, pasted);
      setCodes(pasted);
    }).catch(() => { if (live) setProblem("Could not check the list. Reload the page."); });
    return () => { live = false; };
  }, [text, list.root, raise.address]);

  const isMember = !!codes && !!member && codes.includes(member.code);

  async function join() {
    if (!publicClient || !walletClient || !address || !member || !codes) return;
    setBusy(true);
    setFailed(false);
    try {
      const { proveMembership } = await import("../lib/private-whitelist");
      await joinList({ client: publicClient, wallet: walletClient, account: address, onStatus: setStatus }, raise, {
        secret: member.secret, codes, prove: (input) => proveMembership({ ...input, artifacts: ARTIFACTS }),
      });
      setStatus("This wallet is in.");
      onJoined();
    } catch (err) {
      setFailed(true);
      setStatus(describeError(err, "Could not join"));
    } finally {
      setBusy(false);
    }
  }

  const share = codes && (codes.length > MOST_IN_LINK
    ? <CopyButton text={codes.join("\n")} label="Copy member codes" />
    : <CopyButton text={listLink(window.location.origin, raise.address, codes)} label="Copy member link" />);

  if (list.admitted) {
    return (
      <div className="row-between" data-testid="private-list">
        <p className="ok-txt meta-txt row-wrap"><Check size={14} aria-hidden="true" />This wallet is on the private list.</p>
        {share}
      </div>
    );
  }
  return (
    <div className="well stack-md" data-testid="private-list">
      <div className="row-between">
        <h3 className="with-hint">Members only
          <Hint label="About the private list">
            Only people on the creator’s list can contribute. You prove that you are on it without saying which member you are. Everybody sees that
            this wallet joined, and when. In a short list people can guess. Each member gets one wallet.
          </Hint>
        </h3>
        {share}
      </div>
      {!codes && (
        <div className="field-group">
          <label htmlFor="list-codes" className="meta-txt">Member codes</label>
          <textarea id="list-codes" className="input num" rows={3} value={text} spellCheck={false} autoComplete="off"
            placeholder="Open the creator’s member link, or paste the codes here" aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "list-codes-help" : undefined} onChange={(event) => setText(event.target.value)} />
          {problem && <p id="list-codes-help" className="err-txt meta-txt">{problem}</p>}
        </div>
      )}
      {codes && !isMember && (
        <div className="stack-xs">
          <p>{member ? "Your code is not on this list. The list cannot change." : "This browser has no member code."}</p>
          <div className="row-wrap">
            <RestoreMember onMember={keep} />
            <Link className="accent-link meta-txt" to="/member">About member codes</Link>
          </div>
        </div>
      )}
      {isMember && (
        <>
          <p className="ok-txt row-wrap"><Check size={14} aria-hidden="true" />You are on this list of {codes.length}.</p>
          {address && <GasFaucet auto={connector?.id === TEMPORARY_WALLET} />}
          <HintButton type="button" className="btn btn--primary" onClick={join} reason={walletHint(busy, walletClient)}>
            <ShieldCheck size={16} aria-hidden="true" /> {busy ? "Joining" : "Join with this wallet"}
          </HintButton>
        </>
      )}
      {status && <p className={failed ? "err-txt" : "meta-txt"} role="status">{status}</p>}
    </div>
  );
}
