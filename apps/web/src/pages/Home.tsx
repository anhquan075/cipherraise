import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useInView } from "motion/react";
import { ArrowRight, Play, Receipt } from "lucide-react";
import { parseAbiItem, type Address } from "viem";
import { useMediaQuery } from "../lib/use-media-query";
import { dividendDemo, flapDemo, matchedDividends } from "../lib/flap-demo";
import { HeroGrid } from "../components/HeroGrid";
import { SignalCore } from "../components/SignalCore";
import { HeroReadout } from "../components/HeroReadout";
import { PortalTelemetry } from "../components/PortalTelemetry";
import { ContainerScroll } from "../components/ContainerScroll";
import { LeakComparator } from "../components/LeakComparator";
import {
  DEPLOYMENTS,
  LAUNCHER_ABI,
  LAUNCHER_FACTORY_ADDRESS,
  RAISE_STATE_LABELS,
  VERIFIED_E2E_RUN1,
  VERIFIED_E2E_RUN2,
  shortHex,
} from "../lib/contracts";
import { formatUnits6 } from "../lib/zama";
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

interface RaiseListItem {
  address: Address;
  name: string;
  symbol: string;
  state: number;
  minRaise: bigint;
  contributorCount: bigint;
  note: string;
}

const FALLBACK_RAISES: RaiseListItem[] = [
  {
    address: flapDemo.launcher as Address,
    name: "CipherRaise Five",
    symbol: "CRFIVE",
    state: 4,
    minRaise: 2_000_000_000n,
    contributorCount: 5n,
    note: "Run 10 · Scripted payout checks",
  },
  {
    address: VERIFIED_E2E_RUN1.launcher as Address,
    name: "CipherRaiseLive",
    symbol: "CRLIVE",
    state: 4,
    minRaise: 1_600_000_000n,
    contributorCount: 2n,
    note: "Launch and tax vault verified",
  },
  {
    address: VERIFIED_E2E_RUN2.launcher as Address,
    name: "CipherRefund",
    symbol: "CREF",
    state: 2,
    minRaise: 1_600_000_000n,
    contributorCount: 1n,
    note: "Refund verified",
  },
];

export function Home() {
  const [raises, setRaises] = useState<RaiseListItem[]>(FALLBACK_RAISES);
  const pageRef = useRef<HTMLDivElement | null>(null);
  const raisesRef = useRef<HTMLElement>(null);
  const portalRef = useRef<HTMLElement>(null);
  const showRaises = useInView(raisesRef, { once: true, margin: "480px" });
  const showPortal = useInView(portalRef, { once: true, margin: "480px" });

  useEffect(() => {
    if (!showRaises) return;
    async function discoverRaises() {
      try {
        const { testnetClient: client } = await import("../lib/public-reads");
        const latestBlock = await client.getBlockNumber();
        const deployBlock = BigInt(DEPLOYMENTS.cipherraise.blockNumber);
        const fromBlock = latestBlock - deployBlock > 40_000n ? latestBlock - 40_000n : deployBlock;
        const logs = await client.getLogs({
          address: LAUNCHER_FACTORY_ADDRESS,
          event: parseAbiItem(
            "event ConfidentialLauncherCreated(address indexed factory, address indexed launcher, address indexed creator, bytes32 launchSalt)"
          ),
          fromBlock,
          toBlock: latestBlock,
        });

        if (logs.length === 0) return;

        const uniqueAddrs = Array.from(
          new Set(
            logs
              .map((l) => l.args.launcher)
              .filter((x): x is Address => Boolean(x))
              .reverse()
          )
        ).slice(0, 6);

        const loaded = await Promise.all(
          uniqueAddrs.map(async (addr): Promise<RaiseListItem> => {
            const [name, symbol, st, minRaise, count] = await Promise.all([
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "name" }),
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "symbol" }),
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "state" }),
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "minRaise" }),
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "contributorCount" }),
            ]);
            return {
              address: addr,
              name,
              symbol,
              state: Number(st),
              minRaise,
              contributorCount: count,
              note: "Latest factory events",
            };
          })
        );
        if (loaded.length > 0) setRaises(loaded);
      } catch {
        // Public RPC log range limits gracefully fall back to verified deployment records.
      }
    }

    void discoverRaises();
  }, [showRaises]);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !pageRef.current) return;

    const observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        target.classList.add("settle");
        observer.unobserve(target);
      }
    });
    pageRef.current.querySelectorAll("[data-reveal]").forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  function scrollToBody() {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("how-it-works")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

  return (
    <div ref={pageRef}>
      <section className="hero-stage">
        <HeroMotion />
        <HeroGrid />
        <div className="container hero-console">
          <div className="hero-copy settle">
            <h1>
              <span>
                Raise in <span className="hero-private">private.</span>
              </span>{" "}
              <span className="hero-launch">Launch on</span>{" "}
              <span className="hero-partners">
                <span className="hero-flap">
                  <FlapMark className="hero-flap__mark" />
                  Flap
                </span>{" "}
                <span className="hero-amp">&amp;</span>{" "}
                <span className="hero-four">
                  <FourMemeMark className="hero-four__mark" />
                  Four.meme.
                </span>
              </span>
            </h1>
            <p className="lead">
              Pool funds for a token launch. Deposit amounts stay encrypted. Wallet addresses stay public.
            </p>
            <div className="hero-actions">
              <Link to="/sandbox?tour=1" className="btn btn--primary">
                <Play size={14} aria-hidden="true" />
                <span>Try without a wallet</span>
              </Link>
              <Link to="/proof?run=10" className="btn btn--secondary">
                <Receipt size={16} aria-hidden="true" />
                <span>View proof</span>
              </Link>
              <Link to="/create" className="btn btn--secondary">
                <span>Create a raise</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
            <div className="hero-evidence">
              <Link to={dividendDemo} className="accent-link row-wrap">
                <span className="num">{matchedDividends}/5</span> Flap payout checks <ArrowRight size={15} aria-hidden="true" />
              </Link>
              <span>BSC Testnet · Four.meme demo uses our fork</span>
            </div>
          </div>
          <SignalCore />
        </div>
        <HeroReadout />
        <button type="button" className="scroll-cue" onClick={scrollToBody} aria-label="Scroll to how it works">
          <span className="scroll-cue__label">Scroll</span>
          <span className="scroll-cue__line" aria-hidden="true" />
        </button>
      </section>

      <HomeHowItWorks />
      <HomeProof />
      <HomeVisibility />

      <section className="band-2" ref={raisesRef} data-reveal>
        <div className="container stack-lg">
          <h2>Raises on BSC Testnet</h2>
          <div className="stack-xs">
            {raises.map((item) => (
              <div key={item.address} className="hair-row">
                <div className="stack-xs">
                  <Link to={`/raise/${item.address}`} className="accent-link">
                    <strong>
                      {item.name} ({item.symbol})
                    </strong>
                  </Link>
                  <span className="meta-txt num">
                    Launcher {shortHex(item.address)} {item.note}
                  </span>
                </div>
                <div className="row-wrap num">
                  <span className="meta-txt">Min {formatUnits6(item.minRaise)}</span>
                  <span className="meta-txt">Wallets {item.contributorCount.toString()}</span>
                  <span>{RAISE_STATE_LABELS[item.state] ?? "Unknown"}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section-pad">
        <div className="container stack-lg">
          <h2>Compare public and encrypted transfers</h2>
          <ContainerScroll>
            <LeakComparator />
          </ContainerScroll>
        </div>
      </section>

      <section className="band-2" ref={portalRef} data-reveal>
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
