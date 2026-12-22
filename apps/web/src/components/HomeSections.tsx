import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ExternalLink, Eye, Lock, Rocket, Wallet, Undo2, Scale, Users } from "lucide-react";
import { FactStrip } from "./FactStrip";
import { MotionSwap } from "./MotionSwap";
import { HomeLens } from "./HomeLens";
import { DEPLOYMENTS, txUrl } from "../lib/contracts";
import { oversubscribedRaise, refundedRaise } from "../lib/recorded-raises";
import { dividendDemo, flapDemo, flapTokenUrl, matchedDividends } from "../lib/flap-demo";
import { Hint } from "./HintButton";

const OUTCOMES = [
  {
    label: "Goal met",
    steps: [[Lock, "Contribute", "Encrypted deposit"], [Eye, "Reveal total", "Minimum met"], [Rocket, "Launch", "Claim shares"]],
    action: "See Flap claims", href: "/proof?run=10&step=shares",
  },
  {
    label: "Above the cap",
    steps: [[Lock, "Contribute", "Encrypted deposit"], [Rocket, "Launch", "Pool takes the cap"], [Undo2, "Get the rest", "With your shares"]],
    action: "View this raise", href: `/raise/${oversubscribedRaise.address}`,
  },
  {
    label: "Wallet limit",
    steps: [[Lock, "Send", "Encrypted transfer"], [Scale, "Check limit", "No credit"], [Undo2, "Full return", "Same transaction"]],
    action: "Try both deposits", href: "/sandbox?tour=1",
  },
  {
    label: "Minimum missed",
    steps: [[Lock, "Contribute", "Encrypted deposit"], [Users, "Check minimums", "Too few wallets or funds"], [Undo2, "Claim refund", "Original wallet"]],
    action: "View refund raise", href: `/raise/${refundedRaise.address}`,
  },
] as const;

export function HomeHowItWorks() {
  const [index, setIndex] = useState(0);
  const outcome = OUTCOMES[index];
  return (
    <section id="how-it-works" className="section-pad" data-reveal>
      <div className="container stack-lg">
        <div className="row-between">
          <h2>How a raise works</h2>
          <div className="seg-group outcome-switch" role="group" aria-label="Raise outcome">
            {OUTCOMES.map(({ label }, i) => (
              <button type="button" key={label} className="seg-btn" aria-pressed={index === i} onClick={() => setIndex(i)}>{label}</button>
            ))}
          </div>
        </div>
        <div aria-live="polite">
          <MotionSwap swapKey={index} className="stack-md">
            <ol className="home-steps">
              {outcome.steps.map(([Icon, title, detail]) => (
                <li key={title} className="home-step">
                  <h3 className="home-step__title">
                    <span className="home-step__icon"><Icon size={20} aria-hidden="true" /></span>
                    {title}
                  </h3>
                  <span className="home-step__detail">{detail}</span>
                </li>
              ))}
            </ol>
            <Link to={outcome.href} className="accent-link outcome-link">{outcome.action} <ArrowRight size={16} aria-hidden="true" /></Link>
          </MotionSwap>
        </div>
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
            [Wallet, <span className="with-hint">Our own scripted wallets<Hint label="About this run">
              The claims are public, their amounts are not. This run used v3.0.0; new raises use {DEPLOYMENTS.cipherraise.version}.
            </Hint></span>],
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
            <FactStrip label="Wallet visibility" items={[
              [Lock, "Encrypted deposits and shares"], [Eye, "Public addresses"],
              [Users, "Small pool totals can reveal deposits"],
            ]} />
            <Link to="/visible" className="accent-link row-wrap">Check privacy limits <ArrowRight size={14} aria-hidden="true" /></Link>
          </div>
          <HomeLens />
        </div>
      </div>
    </section>
  );
}
