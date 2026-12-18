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
    title: "Send a sealed amount",
    body: "Each wallet sends an encrypted contribution. The caps are checked on the ciphertext, so nobody reads an amount.",
  },
  {
    icon: <Eye size={20} aria-hidden="true" />,
    title: "Reveal only the total",
    body: "When the raise closes, one number is decrypted: the pool total. Individual amounts never are.",
  },
  {
    icon: <Rocket size={20} aria-hidden="true" />,
    title: "Launch on Flap",
    body: "The pooled quote starts a Flap token. Each contributor's share is pro-rata, claimable to any wallet.",
  },
];

/** The raise in three steps, joined by a hairline so the order reads left to right. */
export function HomeHowItWorks() {
  return (
    <section id="how-it-works" className="section-pad" data-reveal>
      <div className="container stack-lg">
        <h2>One raise, three steps</h2>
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

/**
 * A number that rolls up once, when it first scrolls into view, after a short delay so a row of them lands one
 * after another. Until then it holds at zero with its full width, so the layout does not shift. Without
 * IntersectionObserver it rolls at once.
 */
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

/** The verified run's own figures, as a strip, with the two links that let a visitor check them. */
export function HomeProof() {
  const run = EVIDENCE_DEPLOYMENT;
  const figures: { value: ReactNode; unit: string; label: string }[] = [
    { value: <RollingNumber value={2000} />, unit: "cUSD", label: "revealed pool total" },
    { value: <RollingNumber value={2} delayMs={160} />, unit: "wallets", label: "contributed, amounts sealed" },
    {
      value: <RollingNumber value={123.74} decimals={2} delayMs={320} />,
      unit: "cUSD",
      label: "dividends synced to the tax vault",
    },
    { value: run.blockNumber.toLocaleString("en-US"), unit: "", label: "block of the recorded run" },
  ];
  return (
    <section className="band-2" data-reveal>
      <div className="container stack-lg">
        <div className="stack-sm">
          <h2>A real raise, already run on BSC Testnet</h2>
          <p className="meta-txt">
            One reveal seeded real PancakeSwap V2 liquidity for the 0xca4E…7777 token. Every figure below can be
            checked on chain.
          </p>
        </div>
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
            <span>Inspect the live raise</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
          <a
            href={txUrl(run.livePhase3E2E.txHashes.run1_launch)}
            target="_blank"
            rel="noreferrer"
            className="accent-link row-wrap"
          >
            <span>Portal launch transaction</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  );
}

const HIDDEN = ["Each contribution amount", "Each contributor's token share", "Each tax dividend payout"];
const PUBLIC = ["Wallet addresses", "The final pool total", "The caps and the minimum raise"];

/** What stays encrypted and what stays public, side by side, so nothing here reads as anonymity. */
export function HomeVisibility() {
  return (
    <section className="section-pad" data-reveal>
      <div className="container stack-lg">
        <div className="home-lens-row">
          <div className="stack-sm">
            <h2>Amounts are hidden. Addresses are not.</h2>
            <p className="meta-txt">
              Encryption hides what each wallet put in, not who it is. With only one or two contributors the public
              total gives their amounts away.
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

/** The closing band: one quiet action and the token to inspect, so the page ends on a real thing to open. */
export function HomeClose() {
  return (
    <section className="section-pad" data-reveal>
      <div className="container">
        <div className="home-close well--raised">
          <div className="stack-xs">
            <h2>Read the whole raise before you trust it</h2>
            <p className="meta-txt">Step through it in the sandbox, then open the token on BscScan.</p>
          </div>
          <div className="row-wrap">
            <Link to="/sandbox" className="btn btn--secondary btn--sm">
              <span>Open the sandbox</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
            <a
              href={addressUrl(VERIFIED_E2E_RUN1.launchedToken)}
              target="_blank"
              rel="noreferrer"
              className="accent-link row-wrap"
            >
              <span>The 0x7777 token on BscScan</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          </div>
        </div>
      </div>
    </section>
  );
}
