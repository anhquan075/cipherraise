import { Link } from "react-router-dom";
import { ArrowRight, ExternalLink, Eye, Lock, Rocket } from "lucide-react";
import type { ReactNode } from "react";
import { HomeLens } from "./HomeLens";
import { addressUrl, txUrl } from "../lib/contracts";
import { dividendDemo, flapDemo, flapTokenUrl, matchedDividends } from "../lib/flap-demo";

interface Step {
  icon: ReactNode;
  title: string;
  body: string;
}

const STEPS: Step[] = [
  {
    icon: <Lock size={20} aria-hidden="true" />,
    title: "Contribute",
    body: "If your deposit exceeds a cap, the contract sends it back.",
  },
  {
    icon: <Eye size={20} aria-hidden="true" />,
    title: "Close the pool",
    body: "Only the total is revealed. Below the minimum, contributors can claim refunds.",
  },
  {
    icon: <Rocket size={20} aria-hidden="true" />,
    title: "Claim your share",
    body: "After launch, send your share to a wallet you choose.",
  },
];

export function HomeHowItWorks() {
  return (
    <section id="how-it-works" className="section-pad" data-reveal>
      <div className="container stack-lg">
        <h2>How a raise works</h2>
        <ol className="home-steps">
          {STEPS.map((step) => (
            <li key={step.title} className="home-step">
              <h3 className="home-step__title">
                <span className="home-step__icon">{step.icon}</span>
                {step.title}
              </h3>
              <p className="meta-txt">{step.body}</p>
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
          <p>After a buy and a sell, each scripted wallet checked its dividend. Public receipts show the claims, not the amounts.</p>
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
          <a href={addressUrl(flapDemo.token)} target="_blank" rel="noreferrer" className="accent-link row-wrap">
            Token on BscScan <ExternalLink size={12} aria-hidden="true" />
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
            <p>Switch to the wallet view to see its deposit and share. The address stays public.</p>
            <p className="meta-txt">
              In a small pool, the public total can give away deposits.
            </p>
            <Link to="/visible" className="accent-link row-wrap">Check privacy limits <ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
          <HomeLens />
        </div>
      </div>
    </section>
  );
}
