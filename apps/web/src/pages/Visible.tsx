import { Link } from "react-router-dom";
import { ArrowRight, Play } from "lucide-react";
import { Odometer } from "../components/Odometer";
import { usePageMeta } from "../lib/use-page-meta";
import { VERIFIED_E2E_RUN1 } from "../lib/contracts";
import { TrustAssumptions } from "../components/TrustAssumptions";

/** Aggregate figures from the verified BSC Testnet run, stored with 6 decimals. */
const REVEALED_POOL_TOTAL = Number(VERIFIED_E2E_RUN1.revealedTotal) / 1_000_000;
const VAULT_REVENUE_SYNCED = Number(VERIFIED_E2E_RUN1.vaultTotalRevenueSynced) / 1_000_000;

const VISIBLE_ITEMS = [
  {
    title: "Wallet addresses and timestamps",
    kind: "public",
    tag: "Always public",
    detail:
      "Who wrapped, who contributed, and who claims to whom stay public on BSC Testnet. Even with claimTo(recipient) or EIP-712 gasless relay, contributor and recipient addresses appear in calldata while transfer amounts stay encrypted. Zama FHE hides amounts, never wallet anonymity.",
  },
  {
    title: "Quote wrap transactions",
    kind: "public",
    tag: "Wrapped amount is public",
    detail:
      "Wrapping public USD or BNB into cQUOTE exposes the wrapped amount on-chain. Wrap earlier, in round numbers, or more than you intend to contribute so a public wrap does not narrow your deposit size.",
  },
  {
    title: "Aggregate total raised and DEX launch",
    kind: "public",
    tag: "Public once, at close",
    detail:
      "After saleDeadline, close() and finalize() reveal totalRaised once so Flap Portal can seed the PancakeSwap V2 liquidity pool with exact transparent quote reserves.",
  },
  {
    title: "Few honest contributors subtraction limit",
    kind: "inference",
    tag: "Can be worked out",
    detail:
      "When only a small set of wallets participates, anyone controlling all the other wallets can subtract their own contributions from totalRaised to deduce the remaining wallet's amount.",
  },
  {
    title: "A failed raise still reveals its total",
    kind: "size",
    tag: "Reveals the total",
    detail:
      "close() publishes the total whether or not the raise reached its minimum, and a stalled raise that is aborted leaves it public too. With one contributor, the total is that wallet's amount.",
  },
  {
    title: "The hard cap lets a contributor probe the running total",
    kind: "inference",
    tag: "Can be worked out",
    detail:
      "A contributor can decrypt whether its own contribution was accepted, and a refused one costs gas only. Within one wallet limit of the hard cap, a few refused tries narrow the room left, and with the public cap that gives the running total before the close.",
  },
  {
    title: "Converting a dividend or a refund back to plain tokens",
    kind: "size",
    tag: "Reveals your size",
    detail:
      "Unwrapping a dividend or a refund shows its size, and from it your contribution. Unwrapping from a fresh recipient address hides which wallet it was, not how much.",
  },
  {
    title: "The auditor can calculate shares and dividends",
    kind: "inference",
    tag: "Can be worked out",
    detail:
      "A named auditor decrypts each wallet's contribution. It is granted nothing on shares or dividends, but both follow from the contribution and public figures. The grant is permanent and the creator may name its own wallet.",
  },
  {
    title: "Full cTOKEN unwrap back to plain tokens",
    kind: "size",
    tag: "Reveals your size",
    detail:
      "Unwrapping your entire encrypted share into plain ERC-20 tokens discloses your share size, and with it your original contribution (share * total / reserved). Unwrap only in stages or hold as cTOKEN.",
  },
  {
    title: "Key holder and Guardian trust boundaries",
    kind: "trust",
    tag: "Trust assumption",
    detail:
      "Zama KMS key holders can decrypt collectively via threshold signatures (this is an operational trust assumption, mitigated during Closing via a 7-day abortStalledClose timeout). Factory Beacon upgrades are gated exclusively to Flap's Guardian address.",
  },
];

const MISUSE_RISKS = [
  {
    risk: "Insiders quietly capturing the entire raise",
    mitigation:
      "A per-wallet limit and a hard cap checked under encryption on every transfer (the two limits are public numbers; what is encrypted is each amount and the check). The creator's share, if any, is public and vests. An optional read-only auditor is named when the raise is created. None of this stops one party using many wallets.",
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
            Exact cryptographic boundaries documented from CipherRaise&apos;s architecture and threat model.
          </p>
          <p className="meta-txt">
            Every limit, with the code behind it, is in{" "}
            <a href="https://github.com/anhquan075/cipherraise/blob/main/docs/limits.md" target="_blank" rel="noreferrer" className="accent-link">
              docs/limits.md
            </a>
            .
          </p>
        </div>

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
            These are aggregate totals, not per-wallet amounts. Each wallet&apos;s contribution and share stayed encrypted, and
            every wallet address stayed visible.{" "}
            <Link to={`/raise/${VERIFIED_E2E_RUN1.launcher}`} className="accent-link">
              See this run on the Raise page
            </Link>
            .
          </p>
        </section>

        <section className="stack-md" aria-labelledby="visible-list-title">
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

        <section className="wb-section" aria-labelledby="visible-risks-title">
          <h2 id="visible-risks-title" className="wb-section__title">Documented misuse risks and mitigations</h2>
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

        <TrustAssumptions />

        <section className="wb-section vis-next" aria-labelledby="visible-next-title">
          <div className="stack-xs">
            <h2 id="visible-next-title" className="wb-section__title">See it on a real raise</h2>
            <p className="meta-txt">The Raise page marks every figure as locked or public, using the verified run.</p>
          </div>
          <div className="row-wrap">
            <Link to={`/raise/${VERIFIED_E2E_RUN1.launcher}`} className="btn btn--primary">
              <span>Open the verified raise</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <Link to="/sandbox" className="btn btn--secondary">
              <Play size={14} aria-hidden="true" />
              <span>Try the 30-second sandbox</span>
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
