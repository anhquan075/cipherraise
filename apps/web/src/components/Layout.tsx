import { HintButton } from "./HintButton";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { MotionConfig } from "motion/react";
import { AlertTriangle, Menu, X } from "lucide-react";
import { BrandMark, Wordmark } from "./BrandMark";
import { DropMenu } from "./DropMenu";
import { HeaderSearch } from "./HeaderSearch";
import { SiteFooter } from "./SiteFooter";
import { useAccount, useDisconnect, useSwitchChain } from "wagmi";
import { ConnectButton, WalletConnection } from "./WalletConnection";
import { WalletMenu } from "./WalletMenu";
import { bscTestnet } from "wagmi/chains";
import { isCurrent, MAIN_PAGES, MORE_PAGES, type PageLink } from "../lib/navigation";
import { usePageTransition } from "../lib/use-page-transition";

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

  const pageLink = (page: PageLink) => (
    <Link key={page.path} to={page.path} className="nav-link" aria-current={isCurrent(page, pathname) ? "page" : undefined}>{page.label}</Link>
  );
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
                  {MAIN_PAGES.map((page) => <li key={page.path}>{pageLink(page)}</li>)}
                  <li className="nav-more">
                    <DropMenu
                      name="More pages"
                      label="More"
                      className="nav-link"
                      panelClassName="nav-more__panel"
                      current={MORE_PAGES.some(({ pages }) => pages.some((page) => isCurrent(page, pathname)))}
                    >
                      {MORE_PAGES.map(({ group, pages }) => (
                        <div key={group} className="nav-more__group" role="group" aria-label={group}>
                          <span className="meta-txt" aria-hidden="true">{group}</span>
                          {pages.map(pageLink)}
                        </div>
                      ))}
                    </DropMenu>
                  </li>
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
                <HintButton
                  type="button"
                  className="btn btn--primary btn--sm"
                  aria-label="Switch to BSC Testnet"
                  reason={switching && "Confirm the switch to BSC Testnet in your wallet."}
                  onClick={() => switchChain({ chainId: bscTestnet.id })}
                >
                  <AlertTriangle size={14} aria-hidden="true" />
                  <span>Switch<span className="nav-connect__more"> to testnet</span></span>
                </HintButton>
              ) : isConnected && address ? (
                <WalletMenu address={address} />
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
