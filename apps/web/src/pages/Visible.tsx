import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown, Eye, Lock, Play } from "lucide-react";
import { Odometer } from "../components/Odometer";
import { FactStrip } from "../components/FactStrip";
import { AccessPreview } from "../components/AccessPreview";
import { MotionCollapse, MotionSwap } from "../components/MotionSwap";
import { usePageMeta } from "../lib/use-page-meta";
import { crowdRevealedTotal, currentRaise, refundedRaise } from "../lib/recorded-raises";
import { TrustAssumptions } from "../components/TrustAssumptions";
import { RoutingReport } from "../components/RoutingReport";

type VisibleTab = "limits" | "risks" | "trust";

const VISIBLE_ITEMS = [
  {
    title: "Wallet addresses & timestamps",
    kind: "public",
    tag: "Always public",
    detail:
      "Zama FHE hides amounts, not addresses. Anyone can see who transacted and when.",
  },
  {
    title: "Quote wrap amounts",
    kind: "public",
    tag: "Public on wrap",
    detail:
      "Wrapping public USD or BNB into cQUOTE exposes the wrapped amount. Each raise suggests the same wrap to every wallet, so amounts that follow it look alike. It is a suggestion, not a rule. Unwrapping the remainder shows the difference.",
  },
  {
    title: "Final pool total at close",
    kind: "public",
    tag: "Public once",
    detail:
      "Closing lets anyone decrypt the total, even if finalization stalls. With a minimum crowd, that happens only once enough wallets are counted. The count is public.",
  },
  {
    title: "Deposits in small pools",
    kind: "inference",
    tag: "Inferable",
    detail:
      "In a two-wallet pool, either contributor can subtract their own deposit from the public total to find the other amount.",
  },
  {
    title: "Failed or aborted raises",
    kind: "size",
    tag: "Reveals total",
    detail:
      "A raise that misses its funding goal still exposes its total. With one contributor, that reveals the deposit. A raise that misses its minimum crowd keeps the total sealed.",
  },
  {
    title: "Hard-cap probing",
    kind: "inference",
    tag: "Inferable",
    detail:
      "Rejected deposits near the hard cap cost only gas and can narrow the remaining room before close.",
  },
  {
    title: "Unwrapping shares, dividends, or refunds",
    kind: "size",
    tag: "Reveals size",
    detail:
      "Unwrapping to ERC-20 exposes the amount you unwrap. A full unwrap may reveal your original deposit.",
  },
  {
    title: "Optional read-only auditor",
    kind: "inference",
    tag: "If named",
    detail:
      "A named auditor can permanently decrypt each wallet’s credited contribution and refund, and infer shares and dividends from public figures. Check the auditor before contributing.",
  },
  {
    title: "KMS & Guardian boundaries",
    kind: "trust",
    tag: "Trust boundary",
    detail:
      "Zama KMS handles threshold decryption (7-day abortStalledClose timeout; cancellable ConfidentialQuoteToken v2 handles unwrap stalls on CipherRaise wrappers only, not immutable third-party ERC-7984 tokens); Flap's Guardian controls factory Beacon upgrades.",
  },
  {
    title: "Wallet-extension broadcasts vs Nym app RPC",
    kind: "public",
    tag: "MetaMask clearnet",
    detail:
      "The Nym toggle covers app-originated RPC reads only. Injected wallet extensions (MetaMask/Rabby) broadcast writeContract() calls through the wallet's own RPC unless pointed at a Nym proxy.",
  },
  {
    title: "Stealth claimTo recipients",
    kind: "public",
    tag: "Recipient link",
    detail:
      "Stealth addresses generated in this app use PBKDF2+AES-GCM encrypted keystores and avoid reusing your main wallet post-claim, but the on-chain Claimed event still links contributor and recipient, and unwrapping requires independent tBNB gas funding.",
  },
];

const MISUSE_RISKS = [
  {
    risk: "Insiders quietly capturing the raise",
    mitigation:
      "Per-wallet cap and hard cap are enforced under encryption on every deposit; creator share is public and vests. Optional MinCrowd (v3.2.0 / openfour-v1.4.0) keeps undersized totals sealed. (Does not prevent Sybil wallets.)",
  },
  {
    risk: "Creator stalling after close",
    mitigation:
      "Anyone can abort a stalled close or MinCrowd check after 7 days. After 24 hours from finalization, abortLaunch() cancels a stalled unwrap on cancellable v2 wrappers (v3.2.0 / openfour-v1.4.0); legacy v1 wrappers require the full quote to arrive. Each wallet claims its own refund.",
  },
  {
    risk: "Claiming FHE provides wallet anonymity",
    mitigation:
      "CipherRaise hides contribution, share and dividend amounts. Wallet addresses and wraps stay public.",
  },
];

function ObserverLimits() {
  const [expanded, setExpanded] = useState<number | null>(0);
  return (
    <ul className="ledger-list" data-testid="visible-list">
      {VISIBLE_ITEMS.map((item, i) => (
        <li key={item.title}>
          <button type="button" aria-expanded={expanded === i} onClick={() => setExpanded(i === expanded ? null : i)}>
            <span className="vis-tag" data-kind={item.kind}>{item.tag}</span>
            <span>{item.title}</span>
            <ChevronDown size={18} aria-hidden="true" />
          </button>
          <MotionCollapse open={expanded === i}>
            <p className="ledger-entry">{item.detail}</p>
          </MotionCollapse>
        </li>
      ))}
    </ul>
  );
}

function SmallPoolExample() {
  const [pair, setPair] = useState(true);
  return (
    <section className="wb-section stack-sm" aria-labelledby="small-pool-example">
      <div className="row-between">
        <h2 className="wb-section__title" id="small-pool-example">Can you work out another wallet’s deposit?</h2>
        <div className="seg-group" role="group" aria-label="Example pool size">
          <button type="button" className="seg-btn" aria-pressed={pair} onClick={() => setPair(true)}>2 wallets</button>
          <button type="button" className="seg-btn" aria-pressed={!pair} onClick={() => setPair(false)}>3 wallets</button>
        </div>
      </div>
      <div className="row-between">
        <span className="meta-txt">Fictional pool · Public total</span>
        <strong className="num">2,000 cUSD</strong>
      </div>
      <div aria-live="polite" aria-atomic="true">
        <MotionSwap swapKey={pair ? 2 : 3} className="stack-sm">
          {(pair ? [[1200]] : [[500, 700], [400, 800]]).map(split => (
            <div className="pool-split" key={split[0]}>
              <div className="pool-split__bar" aria-hidden="true">
                {[800, ...split].map((amount, i) => <span key={i} style={{ flex: amount }} />)}
              </div>
              <div className="row-between">
                <span>You · 800</span>
                <span>{pair ? "Other wallet" : "Possible split"} · {split.map(value => value.toLocaleString("en-US")).join(" + ")}</span>
              </div>
            </div>
          ))}
          <strong>{pair ? "The other wallet contributed 1,200 cUSD." : "1,200 cUSD combined. Individual deposits are uncertain."}</strong>
        </MotionSwap>
      </div>
      <span className="meta-txt">Public wraps and withdrawals can reveal more.</span>
    </section>
  );
}

export function Visible() {
  const [tab, setTab] = useState<VisibleTab>("limits");
  usePageMeta(
    "What stays visible",
    "What a CipherRaise observer can and cannot learn: wallet addresses and the final pool total are public; each wallet's amount, token share and dividend stay encrypted.",
  );
  return (
    <div className="section-pad-tight">
      <div className="container stack-xl">
        <div className="row-between">
          <div className="stack-xs">
            <h1>What stays visible</h1>
            <FactStrip label="Privacy boundary" items={[
              [Lock, "FHE encrypts amounts"],
              [Eye, "Addresses stay public"],
            ]} />
          </div>
          <a href={new URL("../../../../docs/limits.md", import.meta.url).href} download="CipherRaise-limits.md" className="accent-link">
            Download limits (.md)
          </a>
        </div>

        <SmallPoolExample />
        <AccessPreview />

        <section className="stack-md" data-testid="visible-figures" aria-labelledby="visible-figs-title">
          <div className="row-between">
            <h2 id="visible-figs-title" className="wb-section__title">What two raises revealed</h2>
          </div>
          <div className="vis-figures">
            <div className="vis-fig">
              <span className="label-txt">Enough wallets · Pool total</span>
              <span className="vis-fig__value fig">
                <Odometer value={crowdRevealedTotal} decimals={2} />
                <span className="vis-fig__unit">cUSD</span>
              </span>
              <Link to={`/raise/${currentRaise.address}`} className="accent-link row-wrap">
                Inspect Run 11 <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            <div className="vis-fig">
              <span className="label-txt">Too few wallets · Pool total</span>
              <span className="vis-fig__value fig">Sealed</span>
              <Link to={`/raise/${refundedRaise.address}`} className="accent-link row-wrap">
                Inspect Run 12 <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </section>

        <div className="stack-md">
          <div className="seg-group" role="tablist" aria-label="Visibility sections">
            {(
              [
                { id: "limits", label: `Observer limits (${VISIBLE_ITEMS.length})` },
                { id: "risks", label: `Misuse risks (${MISUSE_RISKS.length})` },
                { id: "trust", label: "Who can do what" },
              ] as const
            ).map((item, idx, list) => {
              const isSelected = tab === item.id;
              return (
                <button
                  key={item.id}
                  id={`visible-tab-${item.id}`}
                  type="button"
                  role="tab"
                  className="seg-btn"
                  aria-selected={isSelected}
                  aria-controls={`visible-panel-${item.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setTab(item.id)}
                  onKeyDown={(e) => {
                    let nextIdx = idx;
                    if (e.key === "ArrowRight") nextIdx = (idx + 1) % list.length;
                    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + list.length) % list.length;
                    else if (e.key === "Home") nextIdx = 0;
                    else if (e.key === "End") nextIdx = list.length - 1;
                    else return;
                    e.preventDefault();
                    const next = list[nextIdx]!;
                    setTab(next.id);
                    document.getElementById(`visible-tab-${next.id}`)?.focus();
                  }}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <MotionSwap swapKey={tab}>
            {tab === "limits" && (
              <section id="visible-panel-limits" role="tabpanel" tabIndex={0} aria-labelledby="visible-tab-limits" className="stack-md">
                <h2 id="visible-list-title" className="wb-section__title">What an observer can still learn</h2>
                <ObserverLimits />
              </section>
            )}

            {tab === "risks" && (
              <section id="visible-panel-risks" role="tabpanel" tabIndex={0} aria-labelledby="visible-tab-risks" className="wb-section">
                <h2 id="visible-risks-title" className="wb-section__title">Misuse risks &amp; mitigations</h2>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Risk scenario</th>
                      <th>Protocol mitigation</th>
                    </tr>
                  </thead>
                  <tbody>
                    {MISUSE_RISKS.map((r) => (
                      <tr key={r.risk}>
                        <td>{r.risk}</td>
                        <td>{r.mitigation}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}

            {tab === "trust" && (
              <div id="visible-panel-trust" role="tabpanel" tabIndex={0} aria-labelledby="visible-tab-trust">
                <TrustAssumptions />
              </div>
            )}
          </MotionSwap>
        </div>

        <RoutingReport />

        <Link id="visible-next-title" to="/sandbox" className="accent-link row-wrap">
          <Play size={14} aria-hidden="true" />
          Compare wallet views in Sandbox
        </Link>
      </div>
    </div>
  );
}
