import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { MotionConfig } from "motion/react";
import { Wallet as WalletIcon, AlertTriangle, Menu, X } from "lucide-react";
import { BrandMark, Wordmark } from "./BrandMark";
import { HeaderSearch } from "./HeaderSearch";
import { SiteFooter } from "./SiteFooter";
import { useAccount, useChainId, useConnect, useDisconnect, useSwitchChain } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { shortHex } from "../lib/contracts";
import { PAGES } from "../lib/navigation";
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
  // Phones only: the page links sit behind a menu button; wider screens always show them.
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const menuButton = useRef<HTMLButtonElement>(null);

  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButton.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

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
          <div className="nav-inner" data-menu-open={menuOpen}>
            <div className="nav-left">
              <Link to="/" className="brand-mark">
                <BrandMark size={26} className="brand-prism" />
                <Wordmark />
              </Link>
              <nav
                id="primary-nav"
                aria-label="Primary navigation"
                onClick={(event) => {
                  if ((event.target as HTMLElement).closest("a")) setMenuOpen(false);
                }}
              >
                <ul className="nav-links">
                  {PAGES.map(({ label, path, to }) => (
                    <li key={path}>
                      <Link
                        to={to ?? path}
                        className="nav-link"
                        aria-current={pathname === path || pathname.startsWith(`${path}/`) ? "page" : undefined}
                      >
                        {label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </nav>
            </div>

            <HeaderSearch onOpen={closeMenu} />

            <button
              type="button"
              ref={menuButton}
              className="nav-menu-btn"
              aria-expanded={menuOpen}
              aria-controls="primary-nav"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              onClick={(event) => {
                setMenuOpen(!menuOpen);
                if (!menuOpen && event.detail === 0) {
                  requestAnimationFrame(() => document.querySelector<HTMLElement>("#primary-nav a")?.focus());
                }
              }}
            >
              {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>

            <div className="nav-actions">

              {wrongChain ? (
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  aria-label="Switch to BSC Testnet"
                  onClick={() => switchChain({ chainId: bscTestnet.id })}
                >
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>Switch to BSC Testnet</span>
                </button>
              ) : isConnected && address ? (
                <button
                  type="button"
                  className="btn btn--secondary btn--sm num"
                  aria-label={`Disconnect wallet ${shortHex(address, 4, 4)}`}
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
                  aria-label={isPending ? "Connecting" : "Connect testnet"}
                  disabled={isPending || connectors.length === 0}
                  onClick={() => connect({ connector: connectors[0], chainId: bscTestnet.id })}
                >
                  <WalletIcon size={14} aria-hidden="true" />
                  <span>{isPending ? "Connecting" : <>Connect<span className="nav-connect__more"> testnet</span></>}</span>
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
