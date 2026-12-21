import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown, Eye, Lock, Play } from "lucide-react";
import { Odometer } from "../components/Odometer";
import { FactStrip } from "../components/FactStrip";
import { MotionCollapse, MotionSwap } from "../components/MotionSwap";
import { usePageMeta } from "../lib/use-page-meta";
import { VERIFIED_E2E_RUN1 } from "../lib/contracts";
import { TrustAssumptions } from "../components/TrustAssumptions";

/** Aggregate figures from the verified BSC Testnet run, stored with 6 decimals. */
const REVEALED_POOL_TOTAL = Number(VERIFIED_E2E_RUN1.revealedTotal) / 1_000_000;
const VAULT_REVENUE_SYNCED = Number(VERIFIED_E2E_RUN1.vaultTotalRevenueSynced) / 1_000_000;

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
      "Wrapping public USD or BNB into cQUOTE exposes the wrapped amount. Wrap earlier or in round numbers to avoid narrowing your deposit.",
  },
  {
    title: "Final pool total at close",
    kind: "public",
    tag: "Public once",
    detail:
      "Closing lets anyone decrypt the total, even if finalization stalls.",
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
      "A failed raise still exposes its total after close. With one contributor, that reveals the deposit.",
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
      "Zama KMS handles threshold decryption (mitigated by a 7-day abortStalledClose timeout); Flap's Guardian controls factory Beacon upgrades.",
  },
];

const MISUSE_RISKS = [
  {
    risk: "Insiders quietly capturing the raise",
    mitigation:
      "Per-wallet cap and hard cap are enforced under encryption on every deposit; creator share is public and vests. (Does not prevent Sybil wallets.)",
  },
  {
    risk: "Creator stalling after close",
    mitigation:
      "Anyone can abort a stalled close after 7 days. Launch abort needs 24 hours from finalization and the full quote. Each wallet claims its own refund.",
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
        <section className="privacy-split" aria-label="Encrypted versus public on-chain data">
          <div className="privacy-split__col" data-kind="encrypted">
            <div className="privacy-split__head">
              <Lock size={15} aria-hidden="true" />
              <span>Encrypted by Zama</span>
            </div>
            <ul className="privacy-split__list">
              <li className="privacy-split__item">
                <span>Deposit amounts</span>
                <span className="cipher-mask" aria-hidden="true" />
              </li>
              <li className="privacy-split__item">
                <span>Token shares</span>
                <span className="cipher-mask" aria-hidden="true" />
              </li>
              <li className="privacy-split__item">
                <span>Tax dividends</span>
                <span className="cipher-mask" aria-hidden="true" />
              </li>
            </ul>
          </div>
          <div className="privacy-split__col" data-kind="public">
            <div className="privacy-split__head">
              <Eye size={15} aria-hidden="true" />
              <span>Public on BSC</span>
            </div>
            <ul className="privacy-split__list">
              <li className="privacy-split__item">
                <span>Wallet addresses and timing</span>
              </li>
              <li className="privacy-split__item">
                <span>Wrap and unwrap amounts</span>
              </li>
              <li className="privacy-split__item">
                <span>Pool total after close</span>
              </li>
            </ul>
          </div>
        </section>

        <section className="stack-md" data-testid="visible-figures" aria-labelledby="visible-figs-title">
          <div className="row-between">
            <h2 id="visible-figs-title" className="wb-section__title">What two wallets revealed</h2>
            <Link to={`/raise/${VERIFIED_E2E_RUN1.launcher}`} className="accent-link row-wrap">
              Inspect Run 1 <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
          <div className="vis-figures">
            <div className="vis-fig">
              <span className="label-txt">Pool total at close</span>
              <span className="vis-fig__value fig">
                <Odometer value={REVEALED_POOL_TOTAL} width={String(REVEALED_POOL_TOTAL).length} />
                <span className="vis-fig__unit">cUSD</span>
              </span>
            </div>
            <div className="vis-fig">
              <span className="label-txt">Trading tax sent to the vault</span>
              <span className="vis-fig__value fig">
                <Odometer value={VAULT_REVENUE_SYNCED} decimals={2} />
                <span className="vis-fig__unit">cUSD</span>
              </span>
            </div>
          </div>
          <p className="meta-txt">
            Each wallet can subtract its deposit from the total to infer the other deposit.
          </p>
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

        <Link id="visible-next-title" to="/sandbox" className="accent-link row-wrap">
          <Play size={14} aria-hidden="true" />
          Compare wallet views in Sandbox
        </Link>
      </div>
    </div>
  );
}
