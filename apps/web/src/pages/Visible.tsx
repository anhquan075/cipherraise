import { Odometer } from "../components/Odometer";
import { VERIFIED_E2E_RUN1 } from "../lib/contracts";

/** Aggregate figures from the verified BSC Testnet run, stored with 6 decimals. */
const REVEALED_POOL_TOTAL = Number(VERIFIED_E2E_RUN1.revealedTotal) / 1_000_000;
const VAULT_REVENUE_SYNCED = Number(VERIFIED_E2E_RUN1.vaultTotalRevenueSynced) / 1_000_000;

const VISIBLE_ITEMS = [
  {
    title: "Wallet addresses and timestamps",
    detail:
      "Who wrapped, who contributed, and who claims to whom stay public on BSC Testnet. Even with claimTo(recipient) or EIP-712 gasless relay, contributor and recipient addresses appear in calldata while transfer amounts stay encrypted. Zama FHE hides amounts, never wallet anonymity.",
  },
  {
    title: "Quote wrap transactions",
    detail:
      "Wrapping public USD or BNB into cQUOTE exposes the wrapped amount on-chain. Wrap earlier, in round numbers, or more than you intend to contribute so a public wrap does not narrow your deposit size.",
  },
  {
    title: "Aggregate total raised and DEX launch",
    detail:
      "After saleDeadline, close() and finalize() reveal totalRaised once so Flap Portal can seed the PancakeSwap V2 liquidity pool with exact transparent quote reserves.",
  },
  {
    title: "Few honest contributors subtraction limit",
    detail:
      "When only a small set of wallets participates, anyone controlling all the other wallets can subtract their own contributions from totalRaised to deduce the remaining wallet's amount.",
  },
  {
    title: "Full cTOKEN unwrap back to plain tokens",
    detail:
      "Unwrapping your entire encrypted share into plain ERC-20 tokens discloses your share size, and with it your original contribution (share * total / reserved). Unwrap only in stages or hold as cTOKEN.",
  },
  {
    title: "Key holder and Guardian trust boundaries",
    detail:
      "Zama KMS key holders can decrypt collectively via threshold signatures (this is an operational trust assumption, mitigated during Closing via a 7-day abortStalledClose timeout). Factory Beacon upgrades are gated exclusively to Flap's Guardian address.",
  },
];

const MISUSE_RISKS = [
  {
    risk: "Insiders quietly capturing the entire raise",
    mitigation:
      "Encrypted per-wallet cap enforced homomorphically on every transfer, creator pool allocation fixed publicly at launch, and optional read-only auditor ACL slot set atomically in RaiseConfig.",
  },
  {
    risk: "Creator stalling after raise close",
    mitigation:
      "Every post-deadline action (close, finalize, finalizeUnwrap, launch, abortLaunch after 24h, abortStalledClose after 7d, refund) is completely permissionless.",
  },
  {
    risk: "Misrepresenting FHE as anonymous mixing",
    mitigation:
      "CipherRaise is scoped solely to raise and tax distribution confidentiality; wallet addresses and public wraps remain transparent on-chain.",
  },
];

export function Visible() {
  return (
    <div className="section-pad-tight">
      <div className="container stack-xl">
        <div className="stack-xs">
          <h1>What stays visible</h1>
          <p className="lead">
            Exact cryptographic boundaries documented from CipherRaise&apos;s architecture and threat model.
          </p>
        </div>

        <div className="well stack-md" data-testid="visible-figures">
          <h3>Public in the verified run</h3>
          <div className="verified-figures">
            <div className="verified-figure">
              <span className="label-txt">Pool total, revealed once at close</span>
              <span className="verified-figure__value fig--stat">
                <Odometer value={REVEALED_POOL_TOTAL} width={String(REVEALED_POOL_TOTAL).length} />
                <span className="verified-figure__unit">cUSD</span>
              </span>
            </div>
            <div className="verified-figure">
              <span className="label-txt">Vault revenue synced from swap tax</span>
              <span className="verified-figure__value fig--stat">
                <Odometer value={VAULT_REVENUE_SYNCED} decimals={2} />
                <span className="verified-figure__unit">cUSD</span>
              </span>
            </div>
          </div>
          <p className="meta-txt">
            These are aggregate totals, not per-wallet amounts. Each wallet&apos;s contribution and share stayed encrypted, and
            every wallet address stayed visible.
          </p>
        </div>

        <div className="well stack-sm" data-testid="visible-list">
          {VISIBLE_ITEMS.map((item) => (
            <div key={item.title} className="hair-row" style={{ alignItems: "flex-start" }}>
              <div className="stack-xs" style={{ maxWidth: "70ch" }}>
                <strong>{item.title}</strong>
                <p className="meta-txt">{item.detail}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="well stack-md">
          <h3>Documented misuse risks and mitigations</h3>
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
        </div>
      </div>
    </div>
  );
}
