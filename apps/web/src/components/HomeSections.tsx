import { Link } from "react-router-dom";
import { ArrowRight, ExternalLink, Eye, Lock, Rocket } from "lucide-react";
import type { ReactNode } from "react";
import { HomeLens } from "./HomeLens";
import { EVIDENCE_DEPLOYMENT, VERIFIED_E2E_RUN1, addressUrl, txUrl } from "../lib/contracts";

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
  const run = EVIDENCE_DEPLOYMENT;
  const figures = [
    { value: (Number(VERIFIED_E2E_RUN1.revealedTotal) / 1_000_000).toLocaleString("en-US"), unit: "cUSD", label: "Pool total" },
    { value: 2, unit: "wallets", label: "Contributors" },
    {
      value: (Math.floor(Number(VERIFIED_E2E_RUN1.vaultTotalRevenueSynced) / 10_000) / 100).toFixed(2),
      unit: "cUSD",
      label: "Tax revenue synced",
    },
    { value: run.blockNumber.toLocaleString("en-US"), unit: "", label: "Factory deployment block" },
  ];
  return (
    <section className="band-2" data-reveal>
      <div className="container stack-lg">
        <h2>Flap launch on BSC Testnet</h2>
        <dl className="home-figures">
          {figures.map((f) => (
            <div key={f.label} className="home-figure">
              <dt className="meta-txt">{f.label}</dt>
              <dd className="fig fig--stat num">
                {f.value}
                {f.unit && <span className="home-figure__unit"> {f.unit}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <div className="row-wrap">
          <Link to={`/raise/${VERIFIED_E2E_RUN1.launcher}`} className="btn btn--secondary btn--sm">
            <span>View raise</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
          <a
            href={txUrl(run.livePhase3E2E.txHashes.run1_launch)}
            target="_blank"
            rel="noreferrer"
            className="accent-link row-wrap"
          >
            <span>Launch transaction</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
          <a href={addressUrl(VERIFIED_E2E_RUN1.launchedToken)} target="_blank" rel="noreferrer" className="accent-link row-wrap">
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
