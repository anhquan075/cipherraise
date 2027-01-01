import { lazy, Suspense, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useInView } from "motion/react";
import { Eye, Play } from "lucide-react";
import { useMediaQuery } from "../lib/use-media-query";
import { RaiseRows, useRaiseList } from "../components/RaiseList";
import { SignalCore } from "../components/SignalCore";
import { HeroReadout } from "../components/HeroReadout";
import { PortalTelemetry } from "../components/PortalTelemetry";
import { LeakComparator } from "../components/LeakComparator";
import { FlapMark } from "../components/FlapMark";
import { FourMemeMark } from "../components/FourMemeMark";
import { HomeHowItWorks, HomeProof, HomeVisibility } from "../components/HomeSections";

const ChainBackdrop = lazy(() =>
  import("../components/ChainBackdrop")
    .then(({ ChainBackdrop }) => ({ default: ChainBackdrop }))
    .catch(() => ({ default: () => <></> }))
);

function HeroMotion() {
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const desktop = useMediaQuery("(width > 57rem) and (pointer: fine)");
  const [held, setHeld] = useState(false);
  if (reduced) return null;
  return (
    <>
      {desktop && (
        <Suspense fallback={null}>
          <ChainBackdrop paused={held} />
        </Suspense>
      )}
      <button type="button" className="btn btn--ghost btn--sm hero-motion-toggle"
        aria-pressed={held} onClick={() => setHeld((v) => !v)}>
        {held ? "Play motion" : "Pause motion"}
      </button>
    </>
  );
}

export function Home() {
  const raisesRef = useRef<HTMLElement>(null);
  const portalRef = useRef<HTMLElement>(null);
  const showRaises = useInView(raisesRef, { once: true, margin: "480px" });
  const showPortal = useInView(portalRef, { once: true, margin: "480px" });

  const raises = useRaiseList(showRaises, 3).slice(0, 4);

  return (
    <div>
      <section className="hero-stage">
        <HeroMotion />
        <div className="container hero-console">
          <div className="hero-copy settle">
            <h1>
              <span>
                Raise in private.
              </span>{" "}
              <span className="hero-launch">Launch on BSC Testnet</span>{" "}
              <span className="hero-partners">
                <span className="hero-flap">
                  <FlapMark className="hero-flap__mark" />
                  Flap
                </span>{" "}
                <span className="hero-amp">&amp;</span>{" "}
                <span className="hero-four">
                  <FourMemeMark className="hero-four__mark" />
                  Four.meme <small>fork</small>
                </span>
              </span>
            </h1>
            <p className="lead">Encrypted amounts. Public addresses.</p>
            <div className="hero-actions">
              <Link to="/guest" className="btn btn--primary">
                <Play size={14} aria-hidden="true" />
                <span>Try a raise</span>
              </Link>
              <Link to="/sandbox?tour=1" className="btn btn--secondary">
                <Eye size={14} aria-hidden="true" />
                <span>See how it works</span>
              </Link>
              <Link to="/proof?run=23" className="accent-link hero-more">
                <span>View proof</span>
              </Link>
              <Link to="/create" className="accent-link hero-more">
                <span>Create a raise</span>
              </Link>
            </div>
          </div>
          <SignalCore />
        </div>
        <HeroReadout />
      </section>

      <HomeHowItWorks />
      <HomeProof />
      <HomeVisibility />

      <section className="band-2" ref={raisesRef}>
        <div className="container stack-lg">
          <h2>Raises on BSC Testnet</h2>
          <RaiseRows raises={raises} />
          <div><Link to="/raises" className="btn btn--secondary btn--sm">See all raises</Link></div>
        </div>
      </section>

      <section className="section-pad">
        <div className="container stack-lg">
          <h2>Compare public and encrypted transfers</h2>
          <LeakComparator />
        </div>
      </section>

      <section className="band-2" ref={portalRef}>
        <div className="container stack-lg">
          <div className="chain-head">
            <h2 className="chain-head__title">Flap Portal status</h2>
            <p className="chain-head__on">
              <img
                src="/partners/bnb-chain-logo-yellow.svg"
                alt="BNB Chain"
                width={319}
                height={56}
                className="chain-head__logo"
              />
            </p>
          </div>
          {showPortal && <PortalTelemetry />}
        </div>
      </section>
    </div>
  );
}
