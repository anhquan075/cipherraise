import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronDown, ExternalLink, FileCheck2, ListChecks, Receipt, ScanLine } from "lucide-react";
import { DeploymentChecks } from "../components/DeploymentChecks";
import { PresetChecks } from "../components/PresetChecks";
import { MotionCollapse, MotionSwap } from "../components/MotionSwap";
import { ReceiptTrail } from "../components/ReceiptTrail";
import { acceptsContributions, openRaise } from "../lib/open-raise";
import { largeRaise } from "../lib/recorded-raises";
import { usePageMeta } from "../lib/use-page-meta";
import deployment from "../data/bsc-testnet.json";
import { addressUrl, shortHex, txUrl } from "../lib/contracts";
import { buildProofRows, proofHashes, unmatchedSources, verifiedSources, type ProofRow, type ProofStatus } from "../lib/proof-ledger";
import "../styles/receipt-trail.css";
import { Hint } from "../components/HintButton";

const ROWS = buildProofRows(
  proofHashes(deployment),
  undefined,
  verifiedSources(deployment),
);

const SECTIONS: { status: ProofStatus; title: string; lead: string }[] = [
  {
    status: "testnet",
    title: "Shown on testnet",
    lead: "BSC Testnet receipts and verified source",
  },
  {
    status: "tests",
    title: "Tests only",
    lead: "Passes in our tests, not yet shown live",
  },
  {
    status: "open",
    title: "Not shown yet",
    lead: "Explicitly unverified items and why.",
  },
];

function EvidenceLinks({ title, items }: {
  title: string;
  items: { label: string; address: string; url: string }[];
}) {
  return (
    <div>
      <div className="label-txt">{title}</div>
      <ul className="proof-hashes" aria-label={title}>
        {items.map(({ url, label, address }) => (
          <li key={url}>
            <a href={url} target="_blank" rel="noreferrer">
              <span>{label}</span>
              <span className="num">{shortHex(address)}</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Evidence({ row }: { row: ProofRow }) {
  if (row.status === "testnet") {
    return (
      <div className="stack-sm">
        {row.links ? (
          <>
            <EvidenceLinks title="Sourcify runtime matches" items={row.links} />
            <strong>No Sourcify record on 22 Dec 2026</strong>
            <EvidenceLinks title="Unmatched addresses on BscScan"
              items={unmatchedSources(deployment).map(([label, address]) => ({ label, address, url: addressUrl(address) }))} />
          </>
        ) : (
          <EvidenceLinks title="BscScan receipts"
            items={row.receipts.map(({ label, hash }) => ({ label, address: hash, url: txUrl(hash) }))} />
        )}
      </div>
    );
  }
  if (row.status === "tests") {
    return (
      <div className="stack-xs">
        <code>{row.path}</code>
        {row.note ? <span className="meta-txt">{row.note}</span> : null}
      </div>
    );
  }
  return <span className="meta-txt">{row.reason}</span>;
}

function EvidenceEntry({ row, linked }: { row: ProofRow; linked: boolean }) {
  const [expanded, setExpanded] = useState(linked);
  const item = useRef<HTMLLIElement>(null);
  useEffect(() => {
    if (linked) item.current?.scrollIntoView({ block: "center" });
  }, [linked]);
  const Icon = row.links ? FileCheck2 : Receipt;
  const count = row.links?.length ?? row.receipts.length;
  return (
    <li ref={item} id={row.id && `proof-${row.id}`}>
      <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
        <Icon size={18} aria-hidden="true" />
        <span>{row.title ?? row.claim}</span>
        <span className="meta-txt">{count} {row.links ? "sources" : count === 1 ? "receipt" : "receipts"}</span>
        <ChevronDown size={18} aria-hidden="true" />
      </button>
      <MotionCollapse open={expanded}>
        <div className="ledger-entry evidence-detail">
          <div className="stack-sm">
            <p>{row.claim}</p>
            {row.note && <div className="evidence-scope">
              <span className="label-txt">Scope</span>
              <p>{row.note}</p>
            </div>}
          </div>
          <Evidence row={row} />
        </div>
      </MotionCollapse>
    </li>
  );
}

/** Enough rows to see the range without a wall of them. */
const FIRST_ROWS = 8;

export function Proof() {
  const reduced = useReducedMotion();
  const [params] = useSearchParams();
  const presets = params.get("view") === "presets";
  const contracts = params.get("view") === "contracts";
  const [active, setActive] = useState<ProofStatus>("testnet");
  usePageMeta(
    contracts ? "Contract checks" : presets ? "Preset checks" : "Proof",
    "What CipherRaise has shown on BSC testnet, what only passes in tests, and what is not shown yet, each with its evidence.",
  );

  const section = SECTIONS.find((s) => s.status === active) ?? SECTIONS[0];
  const rows = ROWS.filter((r) => r.status === section.status);
  const [all, setAll] = useState(() => rows.findIndex((r) => r.id && r.id === params.get("row")) >= FIRST_ROWS);

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg">
        <header className="proof-header row-between">
          <div className="stack-xs">
            <h1>Proof</h1>
                      </div>
          <nav aria-label="Proof views">
            <Link aria-current={!presets && !contracts ? "page" : undefined} to="/proof">
              <Receipt size={16} aria-hidden="true" /> Recorded runs
            </Link>
            <Link aria-current={presets ? "page" : undefined} to="/proof?view=presets">
              <ListChecks size={16} aria-hidden="true" /> Preset checks
            </Link>
            <Link aria-current={contracts ? "page" : undefined} to="/proof?view=contracts">
              <ScanLine size={16} aria-hidden="true" /> Contracts
            </Link>
          </nav>
        </header>
        {contracts ? <DeploymentChecks /> : presets ? <PresetChecks /> : <ReceiptTrail />}
        {!contracts && !presets && (
          <section className="notice-band row-between" aria-labelledby="proof-join">
            <div className="stack-xs">
              <div className="with-hint">
                <h2 id="proof-join" className="wb-section__title">Test it yourself</h2>
                <Hint label="About testing it">
                  Connect a testnet wallet and take a guest raise from your encrypted amount to the token launch by yourself. Two of its
                  three wallets are ours. We give you test USD and test BNB. Then check on BscScan that the amount you contributed is not
                  there.
                </Hint>
              </div>
            </div>
            <div className="row-wrap">
              <Link className="btn btn--primary" to="/guest">Start a guest raise</Link>
              {acceptsContributions() && <Link className="btn btn--secondary" to={`/raise/${openRaise.address}`}>Join the open raise</Link>}
              <Link className="btn btn--secondary" to={`/raise/${largeRaise.address}`}>See {largeRaise.contributorCount.toString()} test wallets</Link>
            </div>
          </section>
        )}
        <div className="proof-ledger stack-md">
          <div className="row-between">
            <div className="with-hint">
              <h2 className="wb-section__title">All evidence</h2>
              <Hint label="About the versions" testId="proof-deployment-note">
                19 to 22 Dec 2026: Flap {deployment.cipherraise.version} (earlier runs on v3.0.0 and v3.2.0) and OpenFour fork ({deployment.openfour.version}; earlier runs on v1.1, v1.3 and v1.4)
              </Hint>
            </div>
          </div>
          {/* Podie ericts segmented tabs, with persistent labels for discoverability. */}
          <div className="proof-tabs" role="tablist" aria-label="Proof category">
            {SECTIONS.map((s, idx) => {
              const count = ROWS.filter((r) => r.status === s.status).length;
              const isSelected = active === s.status;
              return (
                <motion.button
                  key={s.status}
                  id={`proof-tab-${s.status}`}
                  type="button"
                  role="tab"
                  whileTap={reduced ? undefined : { scale: 0.97 }}
                  aria-selected={isSelected}
                  aria-controls={`proof-panel-${s.status}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={() => setActive(s.status)}
                  onKeyDown={(e) => {
                    let nextIdx = idx;
                    if (e.key === "ArrowRight") nextIdx = (idx + 1) % SECTIONS.length;
                    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + SECTIONS.length) % SECTIONS.length;
                    else if (e.key === "Home") nextIdx = 0;
                    else if (e.key === "End") nextIdx = SECTIONS.length - 1;
                    else return;
                    e.preventDefault();
                    const next = SECTIONS[nextIdx]!;
                    setActive(next.status);
                    document.getElementById(`proof-tab-${next.status}`)?.focus();
                  }}
                >
                  {isSelected && <motion.span className="proof-indicator" aria-hidden="true"
                    initial={reduced ? false : { scale: 0.96, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: reduced ? 0 : 0.28, ease: [0.77, 0, 0.175, 1] }} />}
                  {s.title} <span className="num">{count}</span>
                </motion.button>
              );
            })}
          </div>

          <MotionSwap swapKey={section.status}>
            <section
              id={`proof-panel-${section.status}`}
              role="tabpanel"
              tabIndex={0}
              aria-labelledby={`proof-tab-${section.status}`}
              className="wb-section"
              data-testid={`proof-${section.status}`}
            >
              <h2 className="wb-section__title">{section.lead}</h2>
              {active === "testnet" ? (
                <div className="stack-md">
                  <ul className="ledger-list">
                    {rows.slice(0, all ? undefined : FIRST_ROWS).map(row => <EvidenceEntry key={row.claim} row={row} linked={!!row.id && row.id === params.get("row")} />)}
                  </ul>
                  <button type="button" className="btn btn--secondary btn--sm show-all" aria-expanded={all} onClick={() => setAll(!all)}>
                    {all ? "Show fewer" : `Show all ${rows.length}`}
                  </button>
                </div>
              ) : (
              <table className="data-table data-table--stack">
                <thead>
                  <tr>
                    <th>Claim</th>
                    <th>{active === "tests" ? "Where" : "Why not yet"}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.claim}>
                      <td data-label="Claim">{row.claim}</td>
                      <td data-label={active === "tests" ? "Where" : "Why not yet"}>
                        <Evidence row={row} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              )}
            </section>
          </MotionSwap>
        </div>
      </div>
    </div>
  );
}
