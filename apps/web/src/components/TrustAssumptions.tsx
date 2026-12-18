/**
 * Who can do what in a CipherRaise raise. Every row cites the file that backs it, so a reader
 * can check the claim. Facts come from the contracts and from docs/mainnet-readiness.md.
 */
const TRUST_ROWS = [
  {
    who: "Anyone watching the chain",
    can: "See which wallets sent to a raise and when, the amounts wrapped into the confidential quote token, the pool total at close, and the recipient of every claim.",
    cannot: "Read any wallet's contribution, share or dividend.",
    source: "docs/mainnet-readiness.md, section 3",
  },
  {
    who: "A contributor",
    can: "Read their own running contribution and dividend payout, claim their share to any address, or sign a claim that someone else submits.",
    cannot: "Read another wallet's contribution or dividend.",
    source: "ConfidentialCrowdLauncher.sol:336, 511-554; CrowdTaxVault.sol:290",
  },
  {
    who: "The raise creator",
    can: "Choose the caps, the sale length, one auditor (which can be the creator's own address) and an optional public creator share of up to 20% that vests over 30 days to 4 years, all when creating the raise. The share is paid to the wallet that creates the raise.",
    cannot: "Change the auditor or the creator share once the raise exists, read amounts without being named as auditor, or speed up the vesting. The vesting wallet's owner can hand the right to the vested tokens to another address.",
    source: "ConfidentialCrowdLauncher.sol:58, 280-282; ShareTokenDeployer.sol",
  },
  {
    who: "The auditor, if one is named",
    can: "Decrypt each wallet's running contribution. The auditor's address is public on chain.",
    cannot: "Decrypt claimed shares or tax dividends. The auditor is granted access to contribution handles only, and the claim and dividend code grants it none.",
    source: "ConfidentialCrowdLauncher.sol:338, 534-554; CrowdTaxVault.sol:290",
  },
  {
    who: "Zama's key holders",
    can: "Decrypt together, as a threshold. Close and unwrap both depend on their service.",
    cannot: "Be worked around on chain. If the unwrap never finishes, launch and abort both revert and the funds wait in the launcher.",
    source: "docs/mainnet-readiness.md, section 2",
  },
  {
    who: "Flap's Guardian",
    can: "Upgrade the launcher and vault implementation that existing launchers run, and change which quote adapters are allowed. Contributors trust it as well as the code.",
    cannot: "Call a launcher or vault function directly. The upgrade is the lever, and it can change what a launcher does.",
    source: "ConfidentialCrowdLauncherFactory.sol:85,129; CrowdTaxVaultFactory.sol:85,171",
  },
  {
    who: "The keeper",
    can: "Make the calls anyone may make: close, finalize, launch, abort and revenue sync. Its wallet only pays gas.",
    cannot: "Hold special rights or move anyone's funds.",
    source: "docs/keeper.md",
  },
  {
    who: "A relayer of a signed claim",
    can: "Submit a claim the contributor signed naming that relayer, and pay the gas for it. The contract pays the relayer nothing.",
    cannot: "Change the recipient or the deadline, or use a signature that names someone else as relayer. All of those are inside the signature.",
    source: "ConfidentialCrowdLauncher.sol:543-566",
  },
];

export function TrustAssumptions() {
  return (
    <section className="wb-section" aria-labelledby="trust-title" data-testid="trust-assumptions">
      <div className="stack-xs">
        <h2 id="trust-title" className="wb-section__title">Who can do what</h2>
        <p className="meta-txt">
          The trust you place in each party, from the contracts and the docs. Addresses stay public in every row.
        </p>
      </div>
      <table className="data-table data-table--stack">
        <thead>
          <tr>
            <th>Who</th>
            <th>Can</th>
            <th>Cannot</th>
            <th>Where this comes from</th>
          </tr>
        </thead>
        <tbody>
          {TRUST_ROWS.map((r) => (
            <tr key={r.who}>
              <td data-label="Who">{r.who}</td>
              <td data-label="Can">{r.can}</td>
              <td data-label="Cannot">{r.cannot}</td>
              <td data-label="Where this comes from">
                <code>{r.source}</code>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
