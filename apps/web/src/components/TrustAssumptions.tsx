import { DetailRows } from "./DetailRows";
import { Ledger } from "./Ledger";

/**
 * Who can do what in a CipherRaise raise. Every row cites the file that backs it, so a reader
 * can check the claim. Facts come from the contracts and from docs/mainnet-readiness.md.
 */
const TRUST_ROWS = [
  {
    who: "Public observer",
    can: "See wallet addresses, timestamps, wrap amounts, final pool total, and claim recipients.",
    cannot: "Read any wallet's contribution, token share, or dividend.",
    source: "docs/mainnet-readiness.md §3",
  },
  {
    who: "Contributor",
    can: "Decrypt their own contribution and dividend, claim to any address, or sign a gasless relay claim.",
    cannot: "Read another wallet's contribution or dividend.",
    source: "ConfidentialCrowdLauncher.sol:336, 511-554",
  },
  {
    who: "Raise creator",
    can: "Set caps, duration, optional auditor, optional MinCrowd (minContributors), and optional public vesting share (up to 20%, 30d–4y) at creation.",
    cannot: "Change auditor, MinCrowd, or share after creation, read amounts without being named auditor, or speed up vesting.",
    source: "ConfidentialCrowdLauncher.sol",
  },
  {
    who: "Named auditor",
    can: "Permanently decrypt each wallet's contribution (and derive shares/dividends from public figures).",
    cannot: "Act secretly (address is public on-chain) or move any funds.",
    source: "ConfidentialCrowdLauncher.sol:351-352",
  },
  {
    who: "Zama KMS",
    can: "Perform threshold decryption required for close() and unwrap().",
    cannot: "Be bypassed on-chain if threshold decryption stalls indefinitely.",
    source: "docs/mainnet-readiness.md §2",
  },
  {
    who: "Flap Guardian",
    can: "Upgrade factory Beacons and change allowed quote adapters in one transaction.",
    cannot: "Call launcher/vault functions directly without an upgrade.",
    source: "ConfidentialCrowdLauncherFactory.sol:85",
  },
  {
    who: "Web app host",
    can: "Access the browser's Zama decryption permit stored in IndexedDB.",
    cannot: "Move funds without a wallet signature. Self-hosting removes this trust.",
    source: "apps/web/src/lib/zama.ts:32",
  },
  {
    who: "Keeper",
    can: "Trigger permissionless lifecycle calls (close, confirmCrowd, finalize, launch, abort/cancelUnwrap, revenue sync) and pay gas.",
    cannot: "Hold special rights or move anyone's funds.",
    source: "docs/keeper.md",
  },
  {
    who: "Claim relayer",
    can: "Submit a contributor's signed claim naming that relayer and pay gas.",
    cannot: "Alter recipient, deadline, or reuse another relayer's signature.",
    source: "ConfidentialCrowdLauncher.sol:543-566",
  },
];

export function TrustAssumptions() {
  return (
    <section className="wb-section stack-sm" aria-labelledby="trust-title" data-testid="trust-assumptions">
      <h2 id="trust-title" className="wb-section__title">Who can do what</h2>
      <Ledger items={TRUST_ROWS.map((r) => ({
        title: r.who,
        body: <DetailRows rows={[["Can", r.can], ["Cannot", r.cannot], ["Source", <code>{r.source}</code>]]} />,
      }))} />
    </section>
  );
}
