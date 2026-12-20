import { useState } from "react";
import { MotionSwap } from "../components/MotionSwap";
import { ReceiptTrail } from "../components/ReceiptTrail";
import { usePageMeta } from "../lib/use-page-meta";
import deployment from "../data/bsc-testnet.json";
import { shortHex, txUrl } from "../lib/contracts";
import { buildProofRows, proofHashes, type ProofRow, type ProofStatus } from "../lib/proof-ledger";

const ROWS = buildProofRows(
  proofHashes(deployment),
  undefined,
  deployment.cipherraise.verification,
);

const SECTIONS: { status: ProofStatus; title: string; lead: string }[] = [
  {
    status: "testnet",
    title: "Shown on testnet",
    lead: "Verified on-chain transactions on BSC Testnet.",
  },
  {
    status: "tests",
    title: "Tests only",
    lead: "Verified on local mocks or forks, not yet live.",
  },
  {
    status: "open",
    title: "Not shown yet",
    lead: "Explicitly unverified items and why.",
  },
];

function Evidence({ row }: { row: ProofRow }) {
  if (row.status === "testnet") {
    return (
      <div className="stack-xs">
        <ul className="proof-hashes">
          {row.hashes.map((h) => (
            <li key={h}>
              <a href={txUrl(h)} target="_blank" rel="noreferrer" className="accent-link">
                <span className="num">{shortHex(h, 8, 6)}</span>
              </a>
            </li>
          ))}
        </ul>
        {row.links?.length ? (
          <ul className="proof-hashes">
            {row.links.map((l) => (
              <li key={l.url}>
                <a href={l.url} target="_blank" rel="noreferrer" className="accent-link">
                  <span className="num">{l.label.replace(/ (0x[0-9a-fA-F]{40})$/, (_, a) => ` ${shortHex(a)}`)}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        {row.note ? <span className="meta-txt">{row.note}</span> : null}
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

export function Proof() {
  const [active, setActive] = useState<ProofStatus>("testnet");
  usePageMeta(
    "Proof",
    "What CipherRaise has shown on BSC testnet, what only passes in tests, and what is not shown yet, each with its evidence.",
  );

  const section = SECTIONS.find((s) => s.status === active) ?? SECTIONS[0];
  const rows = ROWS.filter((r) => r.status === section.status);
  const titleId = `proof-${section.status}-title`;

  return (
    <div className="section-pad-tight">
      <div className="container stack-xl">
        <div className="stack-xs">
          <h1>Proof</h1>
          <p className="lead">Live BSC Testnet evidence, local test coverage, and open gaps.</p>
          <p className="meta-txt" data-testid="proof-deployment-note">
            19 to 20 Dec 2026: Flap {deployment.cipherraise.version} and our OpenFour fork ({deployment.openfour.run.version})
          </p>
        </div>

        <ReceiptTrail />
        <div className="stack-md">
          <div className="seg-group" role="tablist" aria-label="Proof category">
            {SECTIONS.map((s, idx) => {
              const count = ROWS.filter((r) => r.status === s.status).length;
              const isSelected = active === s.status;
              return (
                <button
                  key={s.status}
                  id={`proof-tab-${s.status}`}
                  type="button"
                  role="tab"
                  className="seg-btn"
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
                  {s.title} ({count})
                </button>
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
              <div className="stack-xs">
                <h2 id={titleId} className="wb-section__title">
                  {section.title}
                </h2>
                <p className="meta-txt">{section.lead}</p>
              </div>
              <table className="data-table data-table--stack">
                <thead>
                  <tr>
                    <th>Claim</th>
                    <th>{section.status === "testnet" ? "Transactions" : section.status === "tests" ? "Where" : "Why not yet"}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.claim}>
                      <td data-label="Claim">{row.claim}</td>
                      <td data-label={section.status === "testnet" ? "Transactions" : section.status === "tests" ? "Where" : "Why not yet"}>
                        <Evidence row={row} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          </MotionSwap>
        </div>
      </div>
    </div>
  );
}
