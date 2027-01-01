import { useState } from "react";
import { Link } from "react-router-dom";
import { usePublicClient } from "wagmi";
import { ExternalLink, ShieldAlert, ShieldCheck } from "lucide-react";
import { parseAbi, type Address } from "viem";
import benchmark from "../data/mainnet-empirical-benchmark.json";
import deployments from "../data/bsc-testnet.json";
import { addressUrl } from "../lib/contracts";
import { getRpcMode } from "../lib/nym-transport";
import { usePageMeta } from "../lib/use-page-meta";

const CORE_ABI = parseAbi([
  "function buyByBudget(address token, uint256 maxPayAmount, uint256 minAmountOut, uint256 options, bytes proof) payable",
]);
const RUN22_TOKEN = "0x2885930b1BCF1eE84FDD384063c800A0421a29D0" as Address;
const RUN22_OUTSIDER = "0x305C1595A3d12A0E3b6FcDD7eF909E03EA08749b" as Address;

export function OpenFourPreview() {
  usePageMeta("OpenFour × CipherRaise", "Preview of OpenFourCrowdLauncher, OpenFourPriceLauncher, and native Slot-3/5 modules.");
  const publicClient = usePublicClient();
  const [probeState, setProbeState] = useState<{ status: "idle" | "running" | "blocked" | "error"; message: string }>({
    status: "idle",
    message: "Runs a live read-only eth_call simulating an external sniper buy on Run 22's sealed-module token.",
  });

  const runSniperProbe = async () => {
    if (!publicClient || getRpcMode() === "nym") {
      setProbeState({ status: "error", message: "Switch from Nym mode to Direct RPC to run this live eth_call probe." });
      return;
    }
    setProbeState({ status: "running", message: "Calling OpenFour fork Core.buyByBudget via eth_call..." });
    try {
      await publicClient.simulateContract({
        address: deployments.openfour.core as Address,
        abi: CORE_ABI,
        functionName: "buyByBudget",
        args: [RUN22_TOKEN, 1_000_000_000_000_000n, 0n, 0n, "0x"],
        account: RUN22_OUTSIDER,
      });
      setProbeState({ status: "error", message: "Unexpected: external buy did not revert." });
    } catch (err) {
      const msg = err instanceof Error ? (err as { shortMessage?: string }).shortMessage ?? err.message.split("\n")[0] : String(err);
      setProbeState({ status: "blocked", message: `Sniper buy reverted as expected: ${msg.slice(0, 180)}` });
    }
  };

  const fourStats = benchmark.venues.fourmeme;

  return (
    <div className="container section-pad-tight stack-lg" data-testid="openfour-preview-page">
      <section className="stack-sm">
        <div className="label-txt">Four.meme × OpenFour integration preview</div>
        <h1>Sealed Raises &amp; Uniform Clearing on OpenFour</h1>
        <p className="lead-txt">
          Two CipherRaise launchers target Four.meme&apos;s OpenFour bonding curve: <code>openfour-v1.5.0</code> (fixed raise, deployed on our testnet fork)
          and <code>openfour-price-v0.1.0</code> (8-level hidden price limits, fork-tested against official Testnet &amp; Mainnet Core contracts).
          Neither is registered by Four.meme production governance.
        </p>
        <div className="row-wrap" style={{ gap: "0.75rem" }}>
          <Link to="/judges" className="btn btn--primary btn--sm">Judge verification portal</Link>
          <Link to="/proof" className="btn btn--secondary btn--sm">Proof ledger</Link>
        </div>
      </section>

      <section className="grid-2" style={{ gap: "1rem" }}>
        <article className="surface-card stack-xs" style={{ padding: "1rem" }}>
          <div className="label-txt">Slot 3 · Trade module</div>
          <strong>CipherRaiseTradeModule</strong>
          <code>module.trade.cipherraise_sealed_v1</code>
          <p className="meta-txt" style={{ margin: 0 }}>
            Enforces <code>ctx.trader == linkedLauncher</code> on bonding-curve buys. External buyers receive non-reverting denial payload{" "}
            <code>OnlyLinkedLauncher(trader, expected)</code> while post-launch sells stay open.
          </p>
          <a href={addressUrl(deployments.openfour.nativeModules.tradeModuleImpl)} target="_blank" rel="noreferrer" className="accent-link meta-txt">
            {deployments.openfour.nativeModules.tradeModuleImpl} <ExternalLink size={12} aria-hidden="true" />
          </a>
        </article>
        <article className="surface-card stack-xs" style={{ padding: "1rem" }}>
          <div className="label-txt">Slot 5 · CustomData module</div>
          <strong>CipherRaiseCustomData</strong>
          <code>module.data.cipherraise_sealed_v1</code>
          <p className="meta-txt" style={{ margin: 0 }}>
            Records <code>linkedLauncher</code> &amp; <code>factory</code> provenance, counts trades via <code>afterHook</code>, and attests migration totals via <code>onMigrate</code> (preset <code>{deployments.openfour.sealedPreset.presetId}</code>).
          </p>
          <a href={addressUrl(deployments.openfour.nativeModules.customDataImpl)} target="_blank" rel="noreferrer" className="accent-link meta-txt">
            {deployments.openfour.nativeModules.customDataImpl} <ExternalLink size={12} aria-hidden="true" />
          </a>
        </article>
      </section>

      <section className="surface-card stack-sm" style={{ padding: "1rem" }}>
        <div className="row-between" style={{ flexWrap: "wrap", gap: "0.75rem" }}>
          <div className="stack-xs">
            <h2>Interactive sniper-block check (Chain 97)</h2>
            <p className="meta-txt" style={{ margin: 0 }}>{probeState.message}</p>
          </div>
          <button type="button" className="btn btn--primary btn--sm" data-testid="run-sniper-probe" onClick={() => void runSniperProbe()} disabled={probeState.status === "running"}>
            {probeState.status === "blocked" ? <ShieldCheck size={14} aria-hidden="true" /> : <ShieldAlert size={14} aria-hidden="true" />}
            <span>{probeState.status === "running" ? "Simulating..." : "Simulate sniper buy"}</span>
          </button>
        </div>
      </section>

      <section className="stack-sm">
        <h2>Official Core dual-chain fork coverage</h2>
        <div className="grid-2" style={{ gap: "1rem" }}>
          <article className="surface-card stack-xs" style={{ padding: "1rem" }}>
            <strong>BSC Testnet Official Core (97)</strong>
            <code>0xd6DAC7815A3B007822E0829bcDB3f193041285Db</code>
            <span className="meta-txt">Registry: 0xE5014c0616e528B0ABF7CC120A58032c1FbE7060</span>
          </article>
          <article className="surface-card stack-xs" style={{ padding: "1rem" }}>
            <strong>BNB Chain Mainnet Official Core (56)</strong>
            <code>0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3</code>
            <span className="meta-txt">Registry: 0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94 · saleAmount ≤ 1B tokens</span>
          </article>
        </div>
      </section>

      <section className="surface-card stack-sm" style={{ padding: "1rem" }}>
        <h2>Live BSC Mainnet benchmark ({fourStats.fromBlock}–{fourStats.toBlock})</h2>
        <p className="meta-txt" style={{ margin: 0 }}>
          Scanned via <code>{fourStats.rpc}</code> (read-only, 0 txs).{" "}
          <strong>Four.meme <code>TokenManager2</code>:</strong>{" "}
          {fourStats.metrics.launchesSampled} launches, {fourStats.metrics.earlyBuyTxs} early buys (blocks 0–5),{" "}
          {fourStats.metrics.repeatCrossLaunchSnipers} repeat cross-launch snipers,{" "}
          {fourStats.metrics.avgTop3Concentration !== null ? `${(fourStats.metrics.avgTop3Concentration * 100).toFixed(2)}%` : "N/A"} mean top-3 concentration,{" "}
          {fourStats.metrics.medianPriceSpreadRatio !== null ? `${fourStats.metrics.medianPriceSpreadRatio}x` : "N/A"} median entry spread (max {fourStats.metrics.maxPriceSpreadRatio ?? "N/A"}x).{" "}
          <strong>Flap Bonding Curve Portal:</strong>{" "}
          {benchmark.venues.flap.metrics.launchesSampled} launches, {benchmark.venues.flap.metrics.earlyBuyTxs} early buys,{" "}
          {benchmark.venues.flap.metrics.repeatCrossLaunchSnipers} repeat snipers,{" "}
          {benchmark.venues.flap.metrics.avgTop3Concentration !== null ? `${(benchmark.venues.flap.metrics.avgTop3Concentration * 100).toFixed(2)}%` : "N/A"} mean top-3 concentration,{" "}
          {benchmark.venues.flap.metrics.medianPriceSpreadRatio !== null ? `${benchmark.venues.flap.metrics.medianPriceSpreadRatio}x` : "N/A"} median entry spread (max {benchmark.venues.flap.metrics.maxPriceSpreadRatio ?? "N/A"}x).{" "}
          CipherRaise clears all winning wallets at one uniform price (<code>1.0x</code> spread) with bids encrypted until close.
        </p>
      </section>
    </div>
  );
}
