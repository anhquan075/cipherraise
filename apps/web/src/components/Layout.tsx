import { useEffect, type ReactNode } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionConfig } from "motion/react";
import { Wallet as WalletIcon, AlertTriangle } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { HeaderSearch } from "./HeaderSearch";
import { SiteFooter } from "./SiteFooter";
import { useAccount, useChainId, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { shortHex } from "../lib/contracts";
import { usePageTransition } from "../lib/use-page-transition";

gsap.registerPlugin(ScrollTrigger);

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { address, isConnected } = useAccount();
  const chainId = useChainId();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();
  usePageTransition();

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;

    const lenis = new Lenis({ smoothWheel: true, lerp: 0.1 });
    lenis.on("scroll", ScrollTrigger.update);

    const onTick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(onTick);
    gsap.ticker.lagSmoothing(0);

    return () => {
      gsap.ticker.remove(onTick);
      lenis.destroy();
    };
  }, []);

  const wrongChain = isConnected && chainId !== bscTestnet.id;

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
        <header className="nav-bar">
          <div className="container nav-bar__rail">
          <div className="nav-inner">
            <div className="nav-left">
              <Link to="/" className="brand-mark">
                <BrandMark size={26} className="brand-prism" />
                <span>CipherRaise</span>
              </Link>
              <nav aria-label="Primary navigation">
                <ul className="nav-links">
                  <li>
                    <NavLink to="/sandbox" className="nav-link">
                      Sandbox
                    </NavLink>
                  </li>
                  <li>
                    <NavLink to="/create" className="nav-link">
                      Create
                    </NavLink>
                  </li>
                  <li>
                    <NavLink to="/wallet" className="nav-link">
                      Wallet
                    </NavLink>
                  </li>
                  <li>
                    <NavLink to="/visible" className="nav-link">
                      Visibility
                    </NavLink>
                  </li>
                </ul>
              </nav>
            </div>

            <HeaderSearch />

            <div className="nav-actions">

              {wrongChain ? (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => switchChain({ chainId: bscTestnet.id })}
                >
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>Switch to BSC Testnet</span>
                </button>
              ) : isConnected && address ? (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm num"
                  onClick={() => disconnect()}
                  title="Disconnect wallet"
                >
                  <WalletIcon size={14} aria-hidden="true" />
                  <span>{shortHex(address, 4, 4)}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={isPending || connectors.length === 0}
                  onClick={() => connect({ connector: connectors[0], chainId: bscTestnet.id })}
                >
                  <WalletIcon size={14} aria-hidden="true" />
                  <span>{isPending ? "Connecting" : "Connect testnet"}</span>
                </button>
              )}
            </div>
          </div>

          {wrongChain && (
            <div className="notice-band notice-band--warn" role="alert">
              <div className="row-between">
                <span>Wrong network selected. CipherRaise operates strictly on BSC Testnet (chain 97).</span>
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => switchChain({ chainId: bscTestnet.id })}
                >
                  Switch to chain 97
                </button>
              </div>
            </div>
          )}
          </div>
        </header>

        <main className={pathname === "/" ? "app-main app-main--hero" : "app-main"}>{children}</main>

        <SiteFooter />
      </div>
    </MotionConfig>
  );
}
