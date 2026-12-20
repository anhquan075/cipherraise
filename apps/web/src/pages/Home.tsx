import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowRight, Play } from "lucide-react";
import { createPublicClient, http, parseAbiItem, type Address } from "viem";
import { bscTestnet } from "wagmi/chains";
import { ChainBackdrop } from "../components/ChainBackdrop";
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
import { BSC_TESTNET_RPC } from "../lib/wagmi";
import { formatUnits6 } from "../lib/zama";
import { FlapMark } from "../components/FlapMark";
import { FourMemeMark } from "../components/FourMemeMark";
import { HomeClose, HomeHowItWorks, HomeProof, HomeVisibility } from "../components/HomeSections";

gsap.registerPlugin(ScrollTrigger);

interface RaiseListItem {
  address: Address;
  name: string;
  symbol: string;
  state: number;
  minRaise: bigint;
  contributorCount: bigint;
  launchedToken: Address;
  note: string;
}

const FALLBACK_RAISES: RaiseListItem[] = [
  {
    address: VERIFIED_E2E_RUN1.launcher as Address,
    name: "CipherRaiseLive",
    symbol: "CRLIVE",
    state: 4,
    minRaise: 1_600_000_000n,
    contributorCount: 2n,
    launchedToken: VERIFIED_E2E_RUN1.launchedToken as Address,
    note: "Verified live v2.0.0 launch and tax vault E2E",
  },
  {
    address: VERIFIED_E2E_RUN2.launcher as Address,
    name: "CipherRefund",
    symbol: "CREF",
    state: 2,
    minRaise: 1_600_000_000n,
    contributorCount: 1n,
    launchedToken: "0x0000000000000000000000000000000000000000",
    note: "Verified live below-minimum refund run",
  },
];

export function Home() {
  const [raises, setRaises] = useState<RaiseListItem[]>(FALLBACK_RAISES);
  const pageRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const client = createPublicClient({ chain: bscTestnet, transport: http(BSC_TESTNET_RPC) });

    async function discoverRaises() {
      try {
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
            const [name, symbol, st, minRaise, count, launchedToken] = await Promise.all([
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "name" }),
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "symbol" }),
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "state" }),
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "minRaise" }),
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "contributorCount" }),
              client.readContract({ address: addr, abi: LAUNCHER_ABI, functionName: "launchedToken" }),
            ]);
            return {
              address: addr,
              name,
              symbol,
              state: Number(st),
              minRaise,
              contributorCount: count,
              launchedToken,
              note: "Indexed from factory events on BSC Testnet",
            };
          })
        );
        if (loaded.length > 0) setRaises(loaded);
      } catch {
        // Public RPC log range limits gracefully fall back to verified deployment records.
      }
    }

    void discoverRaises();
  }, []);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || !pageRef.current) return;

    const ctx = gsap.context(() => {
      gsap.utils.toArray<HTMLElement>("[data-reveal]").forEach((el) => {
        gsap.from(el, {
          y: 22,
          opacity: 0.25,
          duration: 0.65,
          ease: "power3.out",
          clearProps: "transform,opacity",
          scrollTrigger: {
            trigger: el,
            start: "top 86%",
            once: true,
          },
        });
      });
    }, pageRef);

    return () => ctx.revert();
  }, []);

  function scrollToBody() {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("how-it-works")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  }

  return (
    <div ref={pageRef}>
      <section className="hero-stage">
        <ChainBackdrop />
        <HeroGrid />
        <div className="container hero-console">
          <div className="hero-copy settle">
            <h1>
              Raise in <span className="hero-stealth">private</span>. Launch on{" "}
              <span className="hero-flap">
                <FlapMark className="hero-flap__mark" />
                Flap
              </span>{" "}
              &amp;{" "}
              <span className="hero-four">
                <FourMemeMark className="hero-four__mark" />
                Four.meme
              </span>
              .
            </h1>
            <p className="lead">
              Encrypted amounts. Public addresses. BSC Testnet.
            </p>
            <div className="hero-actions">
              <Link to="/sandbox" className="btn btn--primary">
                <Play size={14} aria-hidden="true" />
                <span>Open 30s sandbox</span>
              </Link>
              <Link to="/create" className="btn btn--secondary">
                <span>Create a raise</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          </div>
          <SignalCore hero />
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

      <section className="band-2" data-reveal>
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
                  <span className="seg-btn" aria-pressed="true">
                    {RAISE_STATE_LABELS[item.state] ?? "Active"}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="section-pad">
        <div className="container stack-lg">
          <h2>Compare the designs</h2>
          <ContainerScroll>
            <LeakComparator />
          </ContainerScroll>
        </div>
      </section>

      <section className="band-2" data-reveal>
        <div className="container stack-lg">
          <div className="chain-head">
            <h2 className="chain-head__title">
              Check the <mark className="chain-head__mark">chain</mark>
            </h2>
            <p className="chain-head__on">
              <span>Building on</span>
              <img
                src="/partners/bnb-chain-logo-yellow.svg"
                alt="BNB Chain"
                width={319}
                height={56}
                className="chain-head__logo"
              />
            </p>
          </div>
          <PortalTelemetry />
        </div>
      </section>

      <HomeClose />
    </div>
  );
}
