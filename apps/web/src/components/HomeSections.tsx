import { Link } from "react-router-dom";
import { ArrowRight, ExternalLink, Eye, Lock, Rocket, Receipt, Wallet } from "lucide-react";
import { FactStrip } from "./FactStrip";
import { HomeLens } from "./HomeLens";
import { txUrl, VERIFIED_E2E_RUN2 } from "../lib/contracts";
import { dividendDemo, flapDemo, flapTokenUrl, matchedDividends } from "../lib/flap-demo";

const STEPS = [
  [Lock, "Contribute", "Over cap", "Full return", "/sandbox?tour=1"],
  [Eye, "Reveal total", "Below minimum", "Claim refund", `/raise/${VERIFIED_E2E_RUN2.launcher}`],
  [Rocket, "Launch", "Contributors", "Claim shares", "/proof?run=10&step=shares"],
] as const;

export function HomeHowItWorks() {
  return (
    <section id="how-it-works" className="section-pad" data-reveal>
      <div className="container stack-lg">
        <h2>How a raise works</h2>
        <ol className="home-steps">
          {STEPS.map(([Icon, title, condition, result, href]) => (
            <li key={title} className="home-step">
              <h3 className="home-step__title">
                <span className="home-step__icon"><Icon size={20} aria-hidden="true" /></span>
                {title}
              </h3>
              <Link to={href} className="home-step__branch">
                {condition} <ArrowRight size={14} aria-hidden="true" /> <span>{result}</span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function HomeProof() {
  const figures = [
    { value: flapDemo.wallets.length, label: "Test wallets" },
    { value: flapDemo.results.filter(r => r.claim === "direct").length, label: "Direct claims" },
    { value: flapDemo.results.filter(r => r.claim === "relayed").length, label: "Relayed claims" },
    { value: `${matchedDividends}/5`, label: "Local balance checks passed" },
  ];
  return (
    <section className="band-2" data-reveal>
      <div className="container stack-lg">
        <div className="stack-sm">
          <h2>CRFIVE on BSC Testnet</h2>
          <FactStrip label="Dividend evidence" items={[
            [Receipt, "Public claims, not amounts"],
            [Wallet, "Scripted wallet checks"],
          ]} />
        </div>
        <dl className="home-figures">
          {figures.map((f) => (
            <div key={f.label} className="home-figure">
              <dt className="meta-txt">{f.label}</dt>
              <dd className="fig fig--stat num">
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="row-wrap">
          <Link to={dividendDemo} className="btn btn--primary btn--sm">Inspect dividends</Link>
          <a href={flapTokenUrl(flapDemo.token)} target="_blank" rel="noreferrer" className="btn btn--secondary btn--sm">
            CRFIVE on Flap <ExternalLink size={14} aria-hidden="true" />
          </a>
          <Link to={`/raise/${flapDemo.launcher}`} className="accent-link row-wrap">
            <span>View raise</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
          <a
            href={txUrl(flapDemo.txHashes.launch)}
            target="_blank"
            rel="noreferrer"
            className="accent-link row-wrap"
          >
            <span>Launch transaction</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}

export function HomeVisibility() {
  return (
    <section className="section-pad" data-reveal>
      <div className="container stack-lg">
        <div className="home-lens-row">
          <div className="stack-sm">
            <h2>What stays private?</h2>
            <FactStrip label="Wallet visibility" items={[[Lock, "Deposit and share"], [Eye, "Public address"]]} />
            <p className="meta-txt">Small pools can reveal deposits through the public total.</p>
            <Link to="/visible" className="accent-link row-wrap">Check privacy limits <ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
          <HomeLens />
        </div>
      </div>
    </section>
  );
}
