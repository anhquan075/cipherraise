import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Eye, Lock, Play } from "lucide-react";
import { Odometer } from "../components/Odometer";
import { MotionSwap } from "../components/MotionSwap";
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
      "Every wrap, contribution, and claim address is public on BSC Testnet. Zama FHE hides amounts, never wallet anonymity.",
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
      "After the deadline, close() reveals totalRaised once so Flap or OpenFour can seed launch liquidity.",
  },
  {
    title: "Small-crowd subtraction",
    kind: "inference",
    tag: "Inferable",
    detail:
      "With very few wallets, anyone controlling the other wallets can subtract their own deposits from totalRaised.",
  },
  {
    title: "Failed or aborted raises",
    kind: "size",
    tag: "Reveals total",
    detail:
      "Closing or aborting still publishes totalRaised. With a single contributor, that total equals their deposit.",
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
      "Unwrapping back to plain ERC-20 exposes the unwrapped size — and a full cTOKEN unwrap reveals your original deposit. Unwrap in stages or hold cTOKEN.",
  },
  {
    title: "Optional read-only auditor",
    kind: "inference",
    tag: "If named",
    detail:
      "A named auditor can permanently decrypt each wallet's contribution (and derive shares/dividends from public figures). Shown before you contribute.",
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
      "Every post-deadline action (close, finalize, launch, abort after 24h/7d, refund) is completely permissionless.",
  },
  {
    risk: "Claiming FHE provides wallet anonymity",
    mitigation:
      "CipherRaise hides contribution, share, and dividend amounts only — wallet addresses and public wraps stay transparent on-chain.",
  },
];

export function Visible() {
  const [tab, setTab] = useState<VisibleTab>("limits");
  usePageMeta(
    "What stays visible",
    "What a CipherRaise observer can and cannot learn: wallet addresses and the final pool total are public; each wallet's amount, token share and dividend stay encrypted.",
  );
  return (
    <div className="section-pad-tight">
      <div className="container stack-xl">
        <div className="stack-xs">
          <h1>What stays visible</h1>
          <p className="lead">
            Amounts stay encrypted. Wallet addresses, wraps, and the final pool total stay public.
          </p>
          <p className="meta-txt">
            Full technical threat model in{" "}
            <a href="https://github.com/anhquan075/cipherraise/blob/main/docs/limits.md" target="_blank" rel="noreferrer" className="accent-link">
              docs/limits.md
            </a>
            .
          </p>
        </div>

        <section className="privacy-split" aria-label="Encrypted versus public on-chain data">
          <div className="privacy-split__col" data-kind="encrypted">
            <div className="privacy-split__head">
              <Lock size={15} className="visual-strip__icon" aria-hidden="true" />
              <span>Encrypted on-chain (Zama FHE)</span>
            </div>
            <ul className="privacy-split__list">
              <li className="privacy-split__item">
                <span>Each wallet&apos;s deposit size</span>
                <span className="privacy-split__tag num" data-kind="encrypted">euint64</span>
              </li>
              <li className="privacy-split__item">
                <span>Individual cTOKEN allocation</span>
                <span className="privacy-split__tag num" data-kind="encrypted">euint64</span>
              </li>
              <li className="privacy-split__item">
                <span>Tax dividend share per holder</span>
                <span className="privacy-split__tag num" data-kind="encrypted">euint64</span>
              </li>
            </ul>
          </div>
          <div className="privacy-split__col" data-kind="public">
            <div className="privacy-split__head">
              <Eye size={15} aria-hidden="true" />
              <span>Public on BSC ledger</span>
            </div>
            <ul className="privacy-split__list">
              <li className="privacy-split__item">
                <span>Participating wallet addresses</span>
                <span className="privacy-split__tag num" data-kind="public">plaintext</span>
              </li>
              <li className="privacy-split__item">
                <span>ERC-20 wrap &amp; unwrap amounts</span>
                <span className="privacy-split__tag num" data-kind="public">plaintext</span>
              </li>
              <li className="privacy-split__item">
                <span>Final pool total revealed at close</span>
                <span className="privacy-split__tag num" data-kind="public">plaintext</span>
              </li>
            </ul>
          </div>
        </section>

        <section className="stack-md" data-testid="visible-figures" aria-labelledby="visible-figs-title">
          <h2 id="visible-figs-title" className="wb-section__title">Public in the verified run</h2>
          <div className="vis-figures">
            <div className="vis-fig">
              <span className="label-txt">Pool total, revealed once at close</span>
              <span className="vis-fig__value fig">
                <Odometer value={REVEALED_POOL_TOTAL} width={String(REVEALED_POOL_TOTAL).length} />
                <span className="vis-fig__unit">cUSD</span>
              </span>
            </div>
            <div className="vis-fig">
              <span className="label-txt">Vault revenue synced from swap tax</span>
              <span className="vis-fig__value fig">
                <Odometer value={VAULT_REVENUE_SYNCED} decimals={2} />
                <span className="vis-fig__unit">cUSD</span>
              </span>
            </div>
          </div>
          <p className="meta-txt">
            Aggregate totals only — per-wallet deposits and shares stayed encrypted.{" "}
            <Link to={`/raise/${VERIFIED_E2E_RUN1.launcher}`} className="accent-link">
              Inspect this run
            </Link>
            .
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
                <div className="vis-grid" data-testid="visible-list">
                  {VISIBLE_ITEMS.map((item, i) => (
                    <article key={item.title} className="vis-card" data-lead={i === 0 ? "" : undefined}>
                      <span className="vis-tag" data-kind={item.kind}>
                        {item.tag}
                      </span>
                      <h3 className="vis-card__title">{item.title}</h3>
                      <p className="meta-txt">{item.detail}</p>
                    </article>
                  ))}
                </div>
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

        <section className="wb-section vis-next" aria-labelledby="visible-next-title">
          <div className="stack-xs">
            <h2 id="visible-next-title" className="wb-section__title">See it on a real raise</h2>
            <p className="meta-txt">Every figure on the Raise page is tagged locked or public.</p>
          </div>
          <div className="row-wrap">
            <Link to={`/raise/${VERIFIED_E2E_RUN1.launcher}`} className="btn btn--primary">
              <span>Open verified raise</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <Link to="/sandbox" className="btn btn--secondary">
              <Play size={14} aria-hidden="true" />
              <span>30s sandbox</span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
