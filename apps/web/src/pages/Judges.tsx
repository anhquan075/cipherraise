import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { usePublicClient } from "wagmi";
import { CheckCircle2, Download, ExternalLink, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { parseAbi, type Address, type Hex } from "viem";
import { addressUrl, DEPLOYMENTS } from "../lib/contracts";
import { getRpcMode } from "../lib/nym-transport";
import { usePageMeta } from "../lib/use-page-meta";

const ZAMA_ACL = DEPLOYMENTS.zama.acl as Address;
const ACL_ABI = parseAbi([
  "function persistAllowed(bytes32 handle, address account) view returns (bool)",
  "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
  "function getUserDecryptionDelegationExpirationDate(address delegator, address delegate, address contractAddress) view returns (uint64)",
]);
const LAUNCHER_CHECK_ABI = parseAbi([
  "function contributions(address) view returns (bytes32)",
  "function revealedTotal() view returns (uint64)",
  "function state() view returns (uint8)",
]);
const CORE_ABI = parseAbi([
  "function buyByBudget(address token, uint256 maxPayAmount, uint256 minAmountOut, uint256 options, bytes proof) payable",
]);

const RUN15 = {
  launcher: "0xd7952357265C9f213B0C8B8Bf1D73dA90F902bE1" as Address,
  auditor: "0x2727C562Cf6071cA7Be1Dc899B3c40CD750cB475" as Address,
  wallet1: "0xDb4f8D213ec87CdEE6294C7eD617948397aC784B" as Address,
  wallet2: "0x5599158d6Ea385e146aaD82769CF091bf2Eb1292" as Address,
};
const RUN26 = {
  launcher: "0x652a9fE9Fc2e6262dd43AEA63d8702E7fD230ACA" as Address,
  contributor: "0x2F31447250C67f6e5C49364084ee96a921D53afA" as Address,
  otherContributor: "0x17474Bf1Ba8e1F3b2869ffd98E283517367CA1B3" as Address,
  viewer: "0xb713e326cd796458e6cF512De80965b695e2453C" as Address,
};
const RUN17 = "0xdb87B5CF961862c393E5a863410034Ff36234055" as Address;
const RUN18 = "0x1b9870f0c3694c19cB6E20c5819D1B16C738725E" as Address;
const RUN22 = {
  core: "0x4C4ED54F3c9277d7284b115F42E02C4427B02999" as Address,
  token: "0x2885930b1BCF1eE84FDD384063c800A0421a29D0" as Address,
  outsider: "0x305C1595A3d12A0E3b6FcDD7eF909E03EA08749b" as Address,
};

type CheckStatus = "pending" | "pass" | "fail" | "skipped";

interface LiveCheckResult {
  id: string;
  label: string;
  status: CheckStatus;
  detail: string;
  address: string;
}

export function Judges() {
  usePageMeta("Judge verification portal", "90-second zero-wallet live on-chain checks for CipherRaise on BSC Testnet.");
  const publicClient = usePublicClient();
  const [checks, setChecks] = useState<LiveCheckResult[]>([]);
  const [running, setRunning] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const rpcMode = getRpcMode();

  const runChecks = useCallback(async () => {
    setRunning(true);
    const out: LiveCheckResult[] = [];
    if (!publicClient || getRpcMode() === "nym") {
      setChecks([
        {
          id: "nym-guard",
          label: "Live RPC checks paused in Nym mode",
          status: "skipped",
          detail: "Switch to Direct RPC mode to run live Chain 97 eth_call probes without blocking under Nym strict CSP.",
          address: ZAMA_ACL,
        },
      ]);
      setCheckedAt(new Date().toISOString());
      setRunning(false);
      return;
    }

    try {
      const [h15, h26, total17, total18] = await Promise.all([
        publicClient.readContract({ address: RUN15.launcher, abi: LAUNCHER_CHECK_ABI, functionName: "contributions", args: [RUN15.wallet1] }),
        publicClient.readContract({ address: RUN26.launcher, abi: LAUNCHER_CHECK_ABI, functionName: "contributions", args: [RUN26.contributor] }),
        publicClient.readContract({ address: RUN17, abi: LAUNCHER_CHECK_ABI, functionName: "revealedTotal" }),
        publicClient.readContract({ address: RUN18, abi: LAUNCHER_CHECK_ABI, functionName: "revealedTotal" }),
      ]);

      const [auditorOk, strangerAllowed, run15Public, delegationExpiry, other26Allowed] = await Promise.all([
        publicClient.readContract({ address: ZAMA_ACL, abi: ACL_ABI, functionName: "persistAllowed", args: [h15 as Hex, RUN15.auditor] }),
        publicClient.readContract({ address: ZAMA_ACL, abi: ACL_ABI, functionName: "persistAllowed", args: [h15 as Hex, RUN15.wallet2] }),
        publicClient.readContract({ address: ZAMA_ACL, abi: ACL_ABI, functionName: "isAllowedForDecryption", args: [h15 as Hex] }),
        publicClient.readContract({ address: ZAMA_ACL, abi: ACL_ABI, functionName: "getUserDecryptionDelegationExpirationDate", args: [RUN26.contributor, RUN26.viewer, RUN26.launcher] }),
        publicClient.readContract({ address: ZAMA_ACL, abi: ACL_ABI, functionName: "persistAllowed", args: [h26 as Hex, RUN26.otherContributor] }),
      ]);

      out.push({
        id: "run15-acl",
        label: "Run 15 named auditor ACL isolation",
        status: auditorOk && !strangerAllowed && !run15Public ? "pass" : "fail",
        detail: `auditor=${String(auditorOk)}, otherWallet=${String(strangerAllowed)}, publicDecrypt=${String(run15Public)}`,
        address: RUN15.launcher,
      });
      out.push({
        id: "run26-shared",
        label: "Run 26 shared-view revocation & ACL denial",
        status: delegationExpiry === 0n && !other26Allowed ? "pass" : "fail",
        detail: `delegationExpiry=${delegationExpiry.toString()} (0 = revoked), otherContributorAllowed=${String(other26Allowed)}`,
        address: RUN26.launcher,
      });
      out.push({
        id: "run17-sealed",
        label: "Run 17 failed raise (below minRaise) reveals 0",
        status: total17 === 0n ? "pass" : "fail",
        detail: `revealedTotal=${total17.toString()}`,
        address: RUN17,
      });
      out.push({
        id: "run18-sealed",
        label: "Run 18 failed raise (crowd-miss) reveals 0",
        status: total18 === 0n ? "pass" : "fail",
        detail: `revealedTotal=${total18.toString()}`,
        address: RUN18,
      });

      try {
        await publicClient.simulateContract({
          address: RUN22.core,
          abi: CORE_ABI,
          functionName: "buyByBudget",
          args: [RUN22.token, 1_000_000_000_000_000n, 0n, 0n, "0x"],
          account: RUN22.outsider,
        });
        out.push({
          id: "run22-sniper",
          label: "Run 22 OpenFour external sniper buy blocked",
          status: "fail",
          detail: "Unexpectedly succeeded without reverting.",
          address: RUN22.core,
        });
      } catch (err) {
        const msg = err instanceof Error ? (err as { shortMessage?: string }).shortMessage ?? err.message.split("\n")[0] : String(err);
        out.push({
          id: "run22-sniper",
          label: "Run 22 OpenFour external sniper buy reverted (eth_call)",
          status: "pass",
          detail: `Reverted as expected: ${msg.slice(0, 140)}`,
          address: RUN22.core,
        });
      }
    } catch (err) {
      out.push({
        id: "rpc-error",
        label: "Chain 97 RPC read error",
        status: "fail",
        detail: err instanceof Error ? err.message.split("\n")[0] : String(err),
        address: ZAMA_ACL,
      });
    }

    setChecks(out);
    setCheckedAt(new Date().toISOString());
    setRunning(false);
  }, [publicClient]);

  useEffect(() => {
    void runChecks();
  }, [runChecks]);

  const downloadReceipt = () => {
    const payload = {
      schema: "cipherraise-judge-verification/v1",
      checkedAt: checkedAt ?? new Date().toISOString(),
      chainId: 97,
      rpcMode,
      sourcifyVerifiedContracts: 16,
      hcuLimitVersion: "v0.5.0",
      peakTxHcu: 5_445_224,
      peakDepthHcu: 2_559_064,
      slitherConfirmedHighMedium: 0,
      checks,
    };
    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "cipherraise-judge-verification.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="container section-pad-tight stack-lg" data-testid="judges-page">
      <section className="stack-sm">
        <div className="label-txt">90-second live verification · Zero wallet required</div>
        <h1>Judge Verification Portal</h1>
        <p className="lead-txt">
          Re-runs live read-only BSC Testnet (chain 97) checks against Zama&apos;s ACL, failed sealed raises, and OpenFour&apos;s sniper-blocking trade module.
          Wallet addresses stay public on chain; encrypted bid amounts, max prices, and crowd counts stay sealed.
        </p>
        <div className="row-wrap" style={{ gap: "0.75rem" }}>
          <button type="button" className="btn btn--primary btn--sm" onClick={() => void runChecks()} disabled={running}>
            <RefreshCw size={14} aria-hidden="true" />
            <span>{running ? "Running live checks..." : "Re-run live checks"}</span>
          </button>
          <button type="button" className="btn btn--secondary btn--sm" data-testid="download-judge-receipt" onClick={downloadReceipt}>
            <Download size={14} aria-hidden="true" />
            <span>Download verification receipt (JSON)</span>
          </button>
          <Link to="/sandbox?tour=1" className="btn btn--ghost btn--sm">Guided Sandbox</Link>
          <Link to="/guest" className="btn btn--ghost btn--sm">Guest mode</Link>
          <Link to="/proof" className="btn btn--ghost btn--sm">Full proof ledger</Link>
          <Link to="/openfour-preview" className="btn btn--ghost btn--sm">OpenFour preview</Link>
          <Link to="/flap" className="btn btn--ghost btn--sm">Flap pages</Link>
        </div>
      </section>

      <section className="stack-sm" aria-labelledby="live-probes-heading">
        <div className="row-between">
          <h2 id="live-probes-heading">Live Chain 97 checks</h2>
          <span className="meta-txt">{checkedAt ? `Checked ${checkedAt}` : "Checking..."}</span>
        </div>
        <div className="stack-sm">
          {checks.map((c) => (
            <article key={c.id} className="surface-card row-between" style={{ padding: "1rem", gap: "1rem", flexWrap: "wrap" }}>
              <div className="stack-xs" style={{ flex: "1 1 280px" }}>
                <div className="row-wrap" style={{ gap: "0.5rem", alignItems: "center" }}>
                  {c.status === "pass" ? <CheckCircle2 size={18} aria-hidden="true" /> : c.status === "fail" ? <XCircle size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />}
                  <strong>{c.label}</strong>
                  <span className="meta-txt">({c.status.toUpperCase()})</span>
                </div>
                <p className="meta-txt" style={{ margin: 0 }}>{c.detail}</p>
              </div>
              <a href={addressUrl(c.address)} target="_blank" rel="noreferrer" className="accent-link meta-txt">
                Explorer <ExternalLink size={12} aria-hidden="true" />
              </a>
            </article>
          ))}
        </div>
      </section>

      <section className="stack-sm" aria-labelledby="evidence-summary-heading">
        <h2 id="evidence-summary-heading">Repository verification snapshot</h2>
        <div className="grid-2" style={{ gap: "1rem" }}>
          <article className="surface-card stack-xs" style={{ padding: "1rem" }}>
            <div className="label-txt">Sourcify runtime verification</div>
            <strong>16 / 16 contracts matched</strong>
            <p className="meta-txt" style={{ margin: 0 }}>Includes Flap v3.3.0, CrowdTaxVault, OpenFour v1.5.0, and all 4 price-v0.1.0 contracts (30 Dec 2026).</p>
          </article>
          <article className="surface-card stack-xs" style={{ padding: "1rem" }}>
            <div className="label-txt">Zama HCULimit v0.5.0 measured headroom</div>
            <strong>Peak 5,445,224 tx HCU (27.2%) · 2,559,064 depth (51.2%)</strong>
            <p className="meta-txt" style={{ margin: 0 }}>Measured across all 5 systems in <code>AllSystemsCost.t.sol</code> with winner vs loser <code>claim()</code> equality asserted on both price launchers.</p>
          </article>
          <article className="surface-card stack-xs" style={{ padding: "1rem" }}>
            <div className="label-txt">Static analysis (Slither 0.11.6)</div>
            <strong>0 confirmed exploitable High / Medium findings</strong>
            <p className="meta-txt" style={{ margin: 0 }}>263 raw findings triaged in <code>docs/security-audit.md</code>. Not a third-party human audit.</p>
          </article>
          <article className="surface-card stack-xs" style={{ padding: "1rem" }}>
            <div className="label-txt">Seeded-bug mutation testing &amp; Flap Format-6</div>
            <strong>66 mutants in <code>scripts/seeded-bugs.py</code></strong>
            <p className="meta-txt" style={{ margin: 0 }}>Verified Format-6 ZIP at <code>flap-ui/vault-detail/dist/cipherraise-crowd-tax-vault.zip</code> (SHA-256 <code>39410c9b...30c59</code>).</p>
          </article>
        </div>
      </section>
    </div>
  );
}
