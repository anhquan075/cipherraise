import { usePageMeta } from "../lib/use-page-meta";
import { EVIDENCE_DEPLOYMENT, shortHex, txUrl } from "../lib/contracts";
import { buildProofRows, type ProofRow, type ProofStatus } from "../lib/proof-ledger";

const ROWS = buildProofRows({ ...EVIDENCE_DEPLOYMENT.livePhase3E2E.txHashes, ...EVIDENCE_DEPLOYMENT.evidence.txHashes }, undefined, EVIDENCE_DEPLOYMENT.verification);

const SECTIONS: { status: ProofStatus; title: string; lead: string }[] = [
  {
    status: "testnet",
    title: "Shown on testnet",
    lead: "Each claim links to the transactions on BSC testnet that show it.",
  },
  {
    status: "tests",
    title: "Passes in tests only",
    lead: "These run on a mock or a fork. They show the logic, not the live service.",
  },
  {
    status: "open",
    title: "Not shown yet",
    lead: "Said plainly, with the reason. Nothing here is claimed.",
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
  usePageMeta(
    "Proof",
    "What CipherRaise has shown on BSC testnet, what only passes in tests, and what is not shown yet, each with its evidence.",
  );
  return (
    <div className="section-pad-tight">
      <div className="container stack-xl">
        <div className="stack-xs">
          <h1>Proof</h1>
          <p className="lead">What has been shown, what has only been tested, and what has not been shown yet.</p>
          <p className="meta-txt" data-testid="proof-deployment-note">
            The transactions below come from a live run on 19 Dec 2026 against the {EVIDENCE_DEPLOYMENT.version} launcher, the one with
            the creator share and relayer-bound claims. The earlier run on the 18 Dec v2.0.0 launcher is kept in the deployment record.
          </p>
        </div>

        {SECTIONS.map((section) => {
          const rows = ROWS.filter((r) => r.status === section.status);
          const titleId = `proof-${section.status}-title`;
          return (
            <section
              key={section.status}
              className="wb-section"
              aria-labelledby={titleId}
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
          );
        })}
      </div>
    </div>
  );
}
