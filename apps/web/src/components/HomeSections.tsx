import { Link } from "react-router-dom";
import { ArrowRight, ExternalLink, Eye, Lock, LockOpen, Rocket } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { HomeLens } from "./HomeLens";
import { Odometer } from "./Odometer";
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
    body: "The contract checks your encrypted deposit against the caps.",
  },
  {
    icon: <Eye size={20} aria-hidden="true" />,
    title: "Close the pool",
    body: "The public total determines whether the launch goes ahead.",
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
          {STEPS.map((step, index) => (
            <li key={step.title} className="home-step">
              <span className="home-step__num num meta-txt" aria-hidden="true">
                Step {index + 1}
              </span>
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

function RollingNumber({ value, decimals = 0, delayMs = 0 }: { value: number; decimals?: number; delayMs?: number }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    let timer: number | undefined;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        observer.disconnect();
        timer = window.setTimeout(() => setShown(true), delayMs);
      },
      { threshold: 0.6 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, [delayMs]);

  const width = String(Math.floor(value * 10 ** decimals)).length;
  return (
    <span ref={ref}>
      <Odometer value={shown ? value : 0} width={width} decimals={decimals} />
    </span>
  );
}

export function HomeProof() {
  const run = EVIDENCE_DEPLOYMENT;
  const figures: { value: ReactNode; unit: string; label: string }[] = [
    { value: <RollingNumber value={Number(VERIFIED_E2E_RUN1.revealedTotal) / 1_000_000} />, unit: "cUSD", label: "Pool total" },
    { value: <RollingNumber value={2} delayMs={160} />, unit: "wallets", label: "Contributors" },
    {
      value: <RollingNumber value={Number(VERIFIED_E2E_RUN1.vaultTotalRevenueSynced) / 1_000_000} decimals={2} delayMs={320} />,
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
                {f.unit && <span className="home-figure__unit">{f.unit}</span>}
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

const HIDDEN = ["Each contribution amount", "Each contributor's token share", "Each tax dividend payout"];
const PUBLIC = ["Wallet addresses", "The final pool total", "The caps and the minimum raise"];

export function HomeVisibility() {
  return (
    <section className="section-pad" data-reveal>
      <div className="container stack-lg">
        <div className="home-lens-row">
          <div className="stack-sm">
            <h2>What stays private?</h2>
            <p className="meta-txt">
              In a small pool, the public total can give away deposits.
            </p>
          </div>
          <HomeLens />
        </div>
        <div className="home-split">
          <VisibilityColumn title="Stays encrypted" icon={<Lock size={18} aria-hidden="true" />} items={HIDDEN} tone="sealed" />
          <VisibilityColumn title="Stays public" icon={<LockOpen size={18} aria-hidden="true" />} items={PUBLIC} tone="open" />
        </div>
      </div>
    </section>
  );
}

function VisibilityColumn({
  title,
  icon,
  items,
  tone,
}: {
  title: string;
  icon: ReactNode;
  items: string[];
  tone: "sealed" | "open";
}) {
  return (
    <div className={`home-col home-col--${tone} well`}>
      <h3 className="home-col__title">
        {icon}
        {title}
      </h3>
      <ul className="home-col__list">
        {items.map((item) => (
          <li key={item} className="hair-row">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}
