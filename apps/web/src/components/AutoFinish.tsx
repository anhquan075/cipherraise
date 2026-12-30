import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { nextFinishStep, readFinish, runFinishStep, type FinishRaise, type FinishStep } from "../lib/auto-finish";
import { txUrl } from "../lib/contracts";
import { describeError } from "../lib/friendly-error";
import type { RaiseReceipt } from "../lib/raise-receipts";
import { TEMPORARY_WALLET } from "../lib/wagmi";
import type { RaiseSnapshot } from "./RaiseStatus";

const doing = (step: FinishStep, priced: boolean) => ({
  refund: "Taking your refund...",
  claim: priced ? "Claiming your tokens or your money back..." : "Claiming your share...",
  leftover: "Claiming your part of the returned quote...",
  trade: "Our contract trades the token once, so there is trading tax to share...",
  dividend: "Claiming your dividend...",
}[step]);

const DONE: Record<FinishStep, string> = {
  refund: "Your refund arrived.", claim: "Claimed.", leftover: "Returned quote claimed.", trade: "Traded.", dividend: "Dividend claimed.",
};

/**
 * Finishes a raise for the connected wallet: its refund, or its claim and dividend. A temporary wallet needs no press at
 * all. A wallet that contributed in this tab gets each request at the right moment, and its owner confirms it there.
 */
export function AutoFinish({ raise, receipts, blocked, reload }: {
  raise: RaiseSnapshot; receipts: RaiseReceipt[]; blocked: boolean; reload: () => Promise<void>;
}) {
  const { address, connector } = useAccount();
  const client = usePublicClient({ chainId: bscTestnet.id });
  const { data: wallet } = useWalletClient({ chainId: bscTestnet.id });
  const temporary = connector?.id === TEMPORARY_WALLET;
  // Kept for the tab, so a reload does not bring back requests the visitor turned off.
  const key = `cipherraise:finish:${raise.address}:${address}`.toLowerCase();
  const [choice, setChoice] = useState<boolean | undefined>(() => {
    try { return { on: true, off: false }[sessionStorage.getItem(key) ?? ""]; } catch { return undefined; }
  });
  const on = choice ?? (temporary || receipts.some(({ action, status }) => action === "contribute" && status !== "reverted"));
  const [running, setRunning] = useState<FinishStep>();
  const [done, setDone] = useState<{ step: FinishStep; hash: string }[]>([]);
  const [error, setError] = useState("");
  /** Each step opens the wallet once. After a refusal it waits for the visitor to ask again. */
  const tried = useRef(new Set<FinishStep>());

  const target: FinishRaise = { ...raise, trader: raise.guestContract?.priced ? raise.guestContract.address : undefined };
  const { data: state, refetch } = useQuery({
    queryKey: ["finish", raise.address, address, raise.state],
    queryFn: () => readFinish(client!, target, address!),
    enabled: !!client && !!address,
    placeholderData: keepPreviousData,
    refetchInterval: on ? 6_000 : false,
  });
  const step = state && nextFinishStep(state);

  useEffect(() => {
    if (!on || !step || running || blocked || !client || !wallet || !address || tried.current.has(step)) return;
    tried.current.add(step);
    setRunning(step);
    setError("");
    runFinishStep({ client, wallet, account: address }, step, target)
      .then((hash) => setDone((old) => [...old, { step, hash }]))
      .catch((err) => setError(describeError(err, "That step did not go through")))
      .finally(async () => {
        await Promise.all([refetch(), reload()]).catch(() => undefined);
        setRunning(undefined);
      });
  });

  function choose(next: boolean) {
    tried.current.clear();
    setError("");
    setChoice(next);
    try { sessionStorage.setItem(key, next ? "on" : "off"); } catch { /* This page only. */ }
  }

  if (!state?.contributed || (!step && done.length === 0 && (raise.state === 2 || raise.state === 4))) return null;
  const settled = raise.state === 2 || raise.state === 4;
  const text = running ? doing(running, raise.priced)
    : error ? error
    : step ? on ? doing(step, raise.priced) : "This page can claim for you."
    : settled ? "All done. Decrypt mine shows what you got."
    : on ? `You are in. ${temporary ? "This page does the rest." : "Your wallet will ask you to confirm what is left."}`
    : "You are in.";
  return (
    <section className="notice-band auto-finish" aria-label="Automatic finish" data-testid="auto-finish" data-step={running ?? step ?? (settled ? "done" : "wait")}>
      <div className="stack-xs">
        <p role="status">{text}</p>
        {done.length > 0 && <p className="meta-txt row-wrap">
          {done.map(({ step: finished, hash }) => (
            <a key={hash} className="accent-link" href={txUrl(hash)} target="_blank" rel="noreferrer">{DONE[finished]}</a>
          ))}
        </p>}
      </div>
      {error && !running && <button type="button" className="btn btn--primary btn--sm" onClick={() => { tried.current.clear(); setError(""); }}>Try again</button>}
      {(step || !settled) && <label className="auto-finish__switch meta-txt">
        <input type="checkbox" checked={on} onChange={(event) => choose(event.target.checked)} />
        Finish it for me
      </label>}
    </section>
  );
}
