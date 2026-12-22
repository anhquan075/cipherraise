import { useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, ChevronDown, ExternalLink, Receipt, Users, Lock, Wallet, Send } from "lucide-react";
import { FactStrip } from "./FactStrip";
import { DetailRows } from "./DetailRows";
import { Link, useSearchParams } from "react-router-dom";
import { proofHashes, RUN_FOUR, RUN_SEVEN, RUN_EIGHT, RUN_TEN, RUN_THIRTEEN, RUN_TWENTY_THREE, RUN_TWENTY_TWO } from "../lib/proof-ledger";
import { dividendDemo, flapRuns, flapTokenUrl, holdersOf, type FlapRun } from "../lib/flap-demo";
import eight from "../data/openfour-run-8.json";
import thirteen from "../data/openfour-run-13.json";
import twentyTwo from "../data/openfour-run-22.json";
import { currentRuns, type CurrentRun } from "../lib/current-runs";
import { FlapMark } from "./FlapMark";
import { FourMemeMark } from "./FourMemeMark";
import { RecordedCheck } from "./RecordedCheck";
import { PayoutFlow } from "./PayoutFlow";
import { DEPLOYMENTS, shortHex, txUrl } from "../lib/contracts";
import { launcherLabel } from "../lib/launcher-kind";
import { MotionCollapse, MotionSwap } from "./MotionSwap";

const { runs } = DEPLOYMENTS.cipherraise.evidence;
const txHashes = proofHashes(DEPLOYMENTS);

/** The tabs open Runs 23 and 22. Runs 4, 7, 8, 10 and 13 used older contracts and open only from links already shared. */
const forkRuns = {
  7: { trail: RUN_SEVEN, run: DEPLOYMENTS.openfour.run },
  8: { trail: RUN_EIGHT, run: eight },
  13: { trail: RUN_THIRTEEN, run: thirteen },
  22: { trail: RUN_TWENTY_TWO, run: twentyTwo },
};

const glyphs = {
    Close: <>
      <path className="facet" d="M21 25h38v28H21z" />
      <path d="M28 25v-8a12 12 0 0 1 24 0v8M40 38v8" />
      <circle cx="40" cy="35" r="3" />
    </>,
    Unwrap: <>
      <path className="facet" d="M15 27l25 12 25-12v21L40 60 15 48z" />
      <path d="M40 39v21m-25-33 14-7m36 7-14-7M40 28V4m-9 9 9-9 9 9" />
    </>,
    Returns: <>
      <path d="M62 32a23 23 0 1 1-8-17M43 15h12V3" />
      <path className="facet" d="M26 32l14-7 14 7-14 7zM26 32v9l14 7 14-7v-9M40 39v9" />
    </>,
    Raise: <>
      <path d="M16 27 46 14l18 8-29 13zM16 27v21l19 10 29-13V22M35 35v23" />
      <path className="facet" d="M35 35 16 27v21l19 10z" />
      <path d="m65 30-13 6v9l13-6zM56 39l2-1M32 9v16m-6-6 6 6 6-6" />
    </>,
    Launch: <>
      <path d="m15 38 25-12 25 12-25 13zM15 38v7l25 13 25-13v-7M40 51v7" />
      <path className="facet" d="m25 31 15 8 15-8v-9l-15-8-15 8z" />
      <path d="m25 22 15 8 15-8M40 30v9M40 21V3m-7 7 7-7 7 7M19 22v8m42-14v12" />
    </>,
    Shares: <>
      <path d="M40 19v9L20 38v8m20-18 20 10v8M40 28v24" />
      {[[40, 13], [20, 42], [60, 42], [40, 52]].map(([x, y]) => (
        <g key={`${x}:${y}`} transform={`translate(${x} ${y})`}>
          <path className="facet" d="M-10 0 0-5 10 0v6L0 11l-10-5z" />
          <path d="M-10 0 0 5 10 0M0 5v6" />
        </g>
      ))}
    </>,
    Trade: <>
      <path className="facet" d="m10 32 35-18v-6l22 4-22 18v-7L19 37z" />
      <path d="m70 34-35 18v6l-22-4 22-18v7l26-14zM13 54v5l22 4 35-18V34M35 58v5" />
    </>,
    Vault: <>
      <path className="facet" d="m15 21 18-9 32 14v30L47 65 15 51z" />
      <path d="m15 21 32 14 18-9M47 35v30M20 29l22 10v19L20 48zM54 37l6-3m-6 8 6-3" />
      <ellipse cx="31" cy="43" rx="5" ry="6" transform="rotate(-30 31 43)" />
      <path d="m31 43 6-3m-6 3 1 8" />
    </>,
    Dividends: <>
      <path d="M40 15v9L22 33v7m18-16 18 9v7M17 35l5 5 5-5m26 0 5 5 5-5" />
      {[[40, 10], [22, 49], [58, 49]].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <path className="facet" d="M-13 0v8a13 6 0 0 0 26 0V0" />
          <ellipse rx="13" ry="6" />
          <path d="M-13 4a13 6 0 0 0 26 0" />
        </g>
      ))}
    </>,
};

function Milestone({ title }: { title: (typeof RUN_FOUR)[number]["title"] }) {
  return (
    <svg viewBox="0 0 80 80" stroke="currentColor" fill="var(--color-paper-2)" strokeWidth="1.6"
      strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      <path className="pedestal" d="M3 53 40 35l37 18-37 19zM3 58l37 19 37-19" />
      {glyphs[title]}
    </svg>
  );
}

function DividendBreakdown({ run, facts }: { run: FlapRun; facts: (typeof RUN_TEN)[number]["facts"] }) {
  const holders = holdersOf(run);
  const { rule, permissionBlock } = flapRuns[run];
  const direct = holders.filter(holder => holder.result.claim === "direct").length;
  return (
    <div className="dividend-breakdown">
      <FactStrip label="Claim routes" items={[
        [Wallet, `${direct} direct claims`],
        [Send, `${holders.length - direct} relayed`],
      ]} />
      <DetailRows rows={facts} />
      <details className="preset-method">
        <summary>How the wallets checked their payouts <ChevronDown size={16} aria-hidden="true" /></summary>
        <DetailRows rows={[
          ["Local check", "Decrypted cUSD after claim minus balance before"],
          ["Result", "All five increases matched the formula"],
        ]} />
        <code>{rule}</code>
        <DetailRows rows={[
          ["Permissions", `Block ${permissionBlock} · Owner only among five wallets`],
          ["Method", "One operator · Scripted, not a browser extension"],
          ["Receipts", "Cannot prove private amounts"],
        ]} />
      </details>
    </div>
  );
}

export function ReceiptTrail() {
  const reduced = useReducedMotion();
  const timeline = useRef<HTMLDivElement>(null);
  const [params, setParams] = useSearchParams();
  const forkNumber = ([7, 8, 13, 22] as const).find(n => params.get("run") === String(n));
  const fork = forkNumber !== undefined;
  const legacy = params.get("run") === "4" || (!params.has("run") && params.has("step"));
  const five: FlapRun | null = fork || legacy ? null : params.get("run") === "10" ? 10 : 23;
  const number = forkNumber ?? five ?? 4;
  const matched = five ? holdersOf(five).filter(holder => holder.matched).length : 0;
  const trail = forkNumber ? forkRuns[forkNumber].trail : !five ? RUN_FOUR : five === 10 ? RUN_TEN : RUN_TWENTY_THREE;
  const index = Math.max(0, trail.findIndex(({ title }) => title.toLowerCase() === params.get("step")));
  const run = forkNumber ? forkRuns[forkNumber].run : five ? flapRuns[five] : runs.ev4;
  const total = trail.reduce((sum, stage) => sum + stage.receipts.length, 0);
  function select(nextFork: boolean, stage?: string) {
    const next = new URLSearchParams(params);
    if (nextFork) next.set("run", String(forkNumber ?? 22));
    else if (stage || (!fork && five !== 23)) next.set("run", String(number));
    else next.delete("run");
    if (stage) next.set("step", stage.toLowerCase());
    else next.delete("step");
    setParams(next, { replace: true, preventScrollReset: true });
  }
  const step = trail[index];
  const last = index === trail.length - 1;
  function showDividends() {
    select(false, "Dividends");
    const button = timeline.current?.querySelector<HTMLButtonElement>("button:last-child");
    button?.focus({ preventScroll: true });
    timeline.current?.scrollIntoView({ block: "start" });
  }
  return (
    <section className="receipt-trail stack-md" aria-label={fork ? "From raise to returned quote" : "From raise to dividend"}>
      <div className="row-between trail-toolbar">
        <div className="seg-group trail-switch" role="group" aria-label="Recorded launch">
          <button className="seg-btn" type="button" aria-pressed={!fork} onClick={() => select(false)}>
            <FlapMark /> Flap
          </button>
          <button className="seg-btn" type="button" aria-pressed={fork} onClick={() => select(true)}>
            <FourMemeMark /> Four.meme fork
          </button>
        </div>
        <Link to={`/raise/${run.launcher}`} className="accent-link row-wrap">
          <span>Open <span className="trail-number">Run {number} </span>raise</span><ArrowRight size={15} aria-hidden="true" />
        </Link>
      </div>
      <div className="trail-overview">
        <div className="stack-sm">
          <p className="trail-kicker num">BSC Testnet · Run {number}{!fork && ` · ${launcherLabel(five ? flapRuns[five].version : "v3.0.0")}`} · {total} receipts</p>
          <h2>{five ? (
            <a href={flapTokenUrl(flapRuns[five].token)} target="_blank" rel="noreferrer">
              {flapRuns[five].symbol} on Flap <ExternalLink size={20} aria-hidden="true" />
            </a>
          ) : fork ? "From raise to returned quote" : "From raise to dividend"}</h2>
          {five ? <FactStrip label="Scope of verification" items={[
            [Users, "1 operator · 5 scripted wallets"],
            [Receipt, "Public claim receipts"],
            [Lock, "Payout amounts checked locally only"],
          ]} /> : <FactStrip label="Scope of verification" items={fork ? [
            [Users, "3 scripted wallets · Our fork and signer"],
            [Lock, `${launcherLabel(forkRuns[forkNumber].run.version)} · Not Four.meme production`],
          ] : [
            [Users, "Injected test wallets"],
            [Receipt, "Dividend amounts unchecked"],
          ]} />}
        </div>
        {five && <button className="payout-score" type="button" aria-controls="milestone-receipts"
          aria-label={`See dividends. ${matched} of ${flapRuns[five].results.length} local payout checks passed.`}
          onClick={showDividends}>
          <PayoutFlow run={five} />
          <span>See dividends <ArrowRight size={15} aria-hidden="true" /></span>
        </button>}
        <RecordedCheck key={run.launcher} run={number} primary />
      </div>
      <div className="trail-heading row-between">
        <h3>Launch timeline</h3>
        <div className="receipt-distribution" aria-hidden="true">
          {trail.map(({ title, receipts }, i) => (
            <span key={title} data-selected={i === index} style={{ flex: receipts.length }}>
              {receipts.map(([, key]) => <i key={key} />)}
            </span>
          ))}
        </div>
      </div>
      <div className="receipt-map" ref={timeline} role="group" aria-label="Recorded milestones">
        {trail.map(({ title }, i) => (
          <button key={title} type="button" aria-pressed={i === index} aria-controls="milestone-receipts"
            data-traced={i < index} onClick={() => select(fork, title)}>
            <Milestone title={title} />
            <span><span className="num">0{i + 1}</span> {title}</span>
            {i === index && <motion.span className="phase-marker" aria-hidden="true"
              layoutId={reduced ? undefined : "active-receipt-phase"}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} />}
            {i < trail.length - 1 && <span className="receipt-wire" aria-hidden="true" />}
          </button>
        ))}
      </div>
      <div id="milestone-receipts" aria-live="polite">
        <div className="receipt-scene">
          <div className="stack-sm">
            <MotionSwap swapKey={`${run.launcher}-${index}`} className="stack-xs">
              <span className="receipt-count row-wrap">
                <Receipt size={16} aria-hidden="true" />
                Step {index + 1}/{trail.length} · {step.receipts.length} of {total} receipts
              </span>
              <h3 className="row-wrap">{step.route[0]} <ArrowRight aria-label="to" size={21} /> {step.route[1]}</h3>
              {five && last ? <DividendBreakdown run={five} facts={step.facts} /> : <DetailRows rows={step.facts} />}
              {last && <Link className="accent-link inference-link" to="/visible">What can observers infer? <ArrowRight size={14} aria-hidden="true" /></Link>}
            </MotionSwap>
            <button type="button" className={`btn btn--sm ${last ? "btn--ghost" : "btn--primary"}`}
              onClick={() => select(fork, trail[index + 1]?.title)}>
              {last ? "Back to raise" : `Next: ${trail[index + 1].title}`} <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
          <MotionSwap swapKey={`${run.launcher}-${index}`}>
            <div className="receipt-source">BscScan <span>{step.receipts.length} {step.receipts.length === 1 ? "transaction" : "transactions"}</span></div>
            <ol className="receipt-events" aria-label="BscScan transactions">
              {step.receipts.map(([label, key], i) => (
                <li key={key}>
                  <a href={txUrl(txHashes[key])} target="_blank" rel="noreferrer">
                    {label}
                    {five && last && <span className="ok-txt">Local {flapRuns[five].results[i].localCheck}</span>}
                    <span className="num">{shortHex(txHashes[key])}</span>
                    <ExternalLink size={14} aria-hidden="true" />
                  </a>
                </li>
              ))}
            </ol>
          </MotionSwap>
        </div>
      </div>
      <div className="row-between">
        {number === 22 || five === 23 ? <span className="meta-txt">New raises use the same factory and version.</span>
          : fork ? <Link className="accent-link" to={`/proof?run=22&step=${step.title.toLowerCase()}`}>See Run 22 on the current version</Link>
          : legacy ? <Link className="accent-link" to={dividendDemo}>See five checked payouts in Run 23</Link>
          : <Link className="accent-link" to={`/proof?run=23&step=${step.title.toLowerCase()}`}>See Run 23 on the current version</Link>}
        <Link className="accent-link meta-txt" to={fork ? "/create?target=fourmeme" : "/sandbox?tour=1"}>
          {fork ? "Explore fork settings" : "Try the simulation"}
        </Link>
      </div>
      {!fork && <RecoveryPaths />}
    </section>
  );
}

function Refunds({ run }: { run: CurrentRun }) {
  return (
    <div className="row-wrap">
      {run.wallets.map((_, i) =>
        <a key={i} className="accent-link" target="_blank" rel="noreferrer" href={txUrl(run.txHashes[`wallet${i + 1}.refund`])}>Refund {i + 1}</a>)}
    </div>
  );
}

function RecoveryPaths() {
  const [showRecovery, setShowRecovery] = useState(false);
  return (
    <>
      <div className="row-between">
        <button type="button" className="btn btn--ghost btn--sm" aria-expanded={showRecovery}
          onClick={() => setShowRecovery(!showRecovery)}>
          {showRecovery ? "Hide recovery paths" : "What if launch fails?"}
        </button>
      </div>
      <MotionCollapse open={showRecovery}>
        <section className="stack-sm" aria-label="Recovery paths">
          <h3>Recovery paths from other raises</h3>
          <dl className="recovery-paths">
            <div>
              <dt>Too few wallets</dt>
              <dd>
                Refunds open. Neither the total nor the wallet count is published. <Link to={`/raise/${currentRuns.run18.launcher}`} className="accent-link">Run 18</Link>: three of five needed wallets joined, and all three verified their restored balances.
                <Refunds run={currentRuns.run18} />
              </dd>
            </div>
            <div>
              <dt>Minimum missed</dt>
              <dd>
                Refunds open and the total stays sealed. <Link to={`/raise/${currentRuns.run17.launcher}`} className="accent-link">Run 17</Link>: all three wallets verified their restored balances.
                <Refunds run={currentRuns.run17} />
              </dd>
            </div>
            <div>
              <dt>Close stalled</dt>
              <dd>Anyone can abort 7 days after close if Zama has not answered. Each wallet then claims. Testnet proof pending.</dd>
            </div>
            <div>
              <dt>Unwrap stalled</dt>
              <dd>On cancellable v2 wrappers (v3.2.0 / openfour-v1.4.0 and later), anyone can call abortLaunch() (cancelUnwrap) 24 hours after finalization to reopen refunds. Legacy v1 wrappers have no cancelUnwrap exit and wait on Zama’s service.</dd>
            </div>
            <div>
              <dt>Launch rejected after unwrap</dt>
              <dd>Anyone can abort 24 hours after finalization if the full quote arrived and the token never launched.
                {" "}<Link to="/raise/0xd51E6f366bB731cc9308Af6Db84Ccd07C8B48D16" className="accent-link">Run 9</Link>: launch simulation reverted after{" "}
                <a className="accent-link" href={txUrl("0x1a9d2131346d46e5f69aefa0965c4fc81cf4417066721cc4c329775eabba6a93")} target="_blank" rel="noreferrer">unwrap</a>. No refund verified.
                {" "}<Link to={`/raise/${runs.abortLaunch.launcher}`} className="accent-link">Raise A</Link> was deliberately left unlaunched: refund confirmed, balance not checked.</dd>
            </div>
          </dl>
          <RecordedCheck run={17} />
        </section>
      </MotionCollapse>
    </>
  );
}
