import { useState } from "react";
import { Link } from "react-router-dom";
import { usePublicClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { ShieldCheck } from "lucide-react";
import { Hint } from "../components/HintButton";
import benchmark from "../data/mainnet-empirical-benchmark.json";
import deployments from "../data/bsc-testnet.json";
import { addressUrl, shortHex } from "../lib/contracts";
import { getRpcMode } from "../lib/nym-transport";
import { checkOutsiderBuy } from "../lib/outsider-buy";
import { usePageMeta } from "../lib/use-page-meta";

const { tradeModuleImpl, customDataImpl } = deployments.openfour.nativeModules;
const MODULES = [
  { title: "Only the raise can buy first", name: "CipherRaiseTradeModule", address: tradeModuleImpl, slot: 3,
    text: "Before the launch, it refuses every buyer except the raise contract. Selling stays open." },
  { title: "Anyone can see where a token came from", name: "CipherRaiseCustomData", address: customDataImpl, slot: 5,
    text: "It records the raise and the factory behind the token, and counts its trades." },
];
const CORES = [
  { name: "BSC Testnet", address: "0xd6DAC7815A3B007822E0829bcDB3f193041285Db", chain: 97 },
  { name: "BNB Chain mainnet, local copy only", address: "0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3", chain: 56 },
] as const;
const RESULTS = {
  pass: "Refused. Only the raise contract gets past the check.",
  fail: "The check did not hold. Please tell us.",
  skipped: "No answer from BSC Testnet. Try again in a moment.",
  pending: "Asking BSC Testnet…",
};
const scan = benchmark.venues.fourmeme;

export function OpenFourPreview() {
  usePageMeta("OpenFour modules", "Two contracts that let a sealed raise launch through Four.meme's OpenFour. Tested on our own copy of it, on BSC Testnet.");
  const client = usePublicClient({ chainId: bscTestnet.id });
  const [result, setResult] = useState<{ status: keyof typeof RESULTS; detail: string }>();

  async function tryBuy() {
    if (!client) return;
    if (getRpcMode() === "nym") {
      setResult({ status: "skipped", detail: "Live checks are off in Nym mode." });
      return;
    }
    setResult({ status: "pending", detail: "" });
    setResult(await checkOutsiderBuy(client));
  }

  return (
    <div className="container section-pad-tight stack-lg" data-testid="openfour-preview-page">
      <header className="stack-sm">
        <h1>OpenFour modules</h1>
        <p className="lead with-hint">They let a sealed raise launch through OpenFour.
          <Hint label="Where these run">
            OpenFour is Four.meme's launch system. Both modules run on our own copy of it on BSC Testnet. Four.meme has not registered or approved them.
          </Hint>
        </p>
        <div className="row-wrap">
          <Link to="/create?target=fourmeme" className="btn btn--secondary btn--sm">Create with these modules</Link>
          <Link to="/proof?run=22&step=launch" className="btn btn--ghost btn--sm">See a real launch</Link>
        </div>
      </header>

      <section className="module-list" aria-label="The two modules">
        {MODULES.map(({ title, name, address, slot, text }) => (
          <article key={name} className="well stack-sm">
            <h2>{title}</h2>
            <p>{text}</p>
            <p className="meta-txt">
              {name}, slot {slot}, <a href={addressUrl(address)} target="_blank" rel="noreferrer" className="accent-link num">{shortHex(address)}</a>
            </p>
          </article>
        ))}
      </section>

      <section className="stack-sm" aria-labelledby="early-buy">
        <h2 id="early-buy">Try to buy early</h2>
        <p>This asks the chain if an outside wallet could buy an unlaunched token. Nothing is sent.</p>
        <div className="row-wrap">
          <button type="button" className="btn btn--primary" data-testid="run-sniper-probe" onClick={() => void tryBuy()} disabled={result?.status === "pending"}>
            <ShieldCheck size={16} aria-hidden="true" /> Try an outside buy
          </button>
          <p role="status">{result && RESULTS[result.status]}</p>
        </div>
        {result?.detail && <p className="meta-txt check__raw">{result.detail}</p>}
      </section>

      <section aria-label="Background">
        <details className="advanced">
          <summary>Official OpenFour contracts we tested against</summary>
          <ul className="fact-list">
            {CORES.map(({ name, address, chain }) => (
              <li key={address}>
                <strong>{name}</strong>
                <a href={addressUrl(address, chain)} target="_blank" rel="noreferrer" className="accent-link num meta-txt">{address}</a>
              </li>
            ))}
          </ul>
        </details>
        <details className="advanced">
          <summary>Why early buying matters: our mainnet scan</summary>
          <ul className="fact-list">
            <li><strong>{scan.metrics.launchesSampled} launches on Four.meme</strong><span className="meta-txt">Blocks {scan.fromBlock} to {scan.toBlock}, read only.</span></li>
            <li><strong>{scan.metrics.earlyBuyTxs} buys within five blocks of a launch</strong><span className="meta-txt">From {scan.metrics.uniqueEarlyBuyers} wallets.</span></li>
            <li><strong>{scan.metrics.repeatCrossLaunchSnipers} wallets did it on several launches</strong><span className="meta-txt">That is what the first module stops.</span></li>
          </ul>
        </details>
      </section>
    </div>
  );
}
