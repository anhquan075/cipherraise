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
import { useAccount, useDisconnect, useSwitchChain } from "wagmi";
import { ConnectButton, WalletConnection } from "./WalletConnection";
import { bscTestnet } from "wagmi/chains";
import { shortHex } from "../lib/contracts";
import { PAGES } from "../lib/navigation";
import { usePageTransition } from "../lib/use-page-transition";

gsap.registerPlugin(ScrollTrigger);

const HEADER_PAGES = PAGES.filter(({ path }) => path !== "/");

export function Layout({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const { address, chainId, isConnected } = useAccount();
  const { disconnect } = useDisconnect();
  const { switchChain, error: switchError, isPending: switching } = useSwitchChain();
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
      <WalletConnection onOpen={closeMenu}>
      <div className="app-shell">
        <header className="nav-bar">
          <div className="container nav-bar__rail">
          <div className="nav-inner" data-menu-open={menuOpen}>
            <div className="nav-left">
              <Link to="/" className="brand-mark" aria-label="CipherRaise home" aria-current={pathname === "/" ? "page" : undefined}>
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
                  {HEADER_PAGES.map(({ label, path, to }) => (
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
                  disabled={switching}
                  onClick={() => switchChain({ chainId: bscTestnet.id })}
                >
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>Switch<span className="nav-connect__more"> to testnet</span></span>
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
                <ConnectButton header />
              )}
            </div>
          </div>

          {wrongChain && (
            <div className="notice-band notice-band--warn" role="alert">
              <div className="row-between">
                <span>{switching ? "Approve the network switch in your wallet."
                  : switchError ? "Network switch failed. Select BSC Testnet (chain 97) in your wallet or retry."
                  : "Wrong network. Switch to BSC Testnet (chain 97)."}</span>
                <button
                  type="button"
                  className="btn btn--secondary btn--sm"
                  onClick={() => disconnect()}
                >
                  Disconnect
                </button>
              </div>
            </div>
          )}
          </div>
        </header>

        <main className={pathname === "/" ? "app-main app-main--hero" : "app-main"}>{children}</main>

        <SiteFooter />
      </div>
      </WalletConnection>
    </MotionConfig>
  );
}
