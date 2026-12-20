import { Link } from "react-router-dom";
import { ArrowUp } from "lucide-react";
import { BrandMark } from "./BrandMark";
import { FlapMark } from "./FlapMark";
import { FourMemeMark } from "./FourMemeMark";
import { FooterWordmark } from "./FooterWordmark";
import { addressUrl, DEPLOYMENTS, shortHex, VERIFIED_E2E_RUN1 } from "../lib/contracts";

/**
 * Site footer. Structure follows the dense-columns-plus-status-strip pattern seen in 21st's Tinybird and Machined
 * Footer entries, closed by a cropped oversized wordmark in the manner of the Amplitude and Acme Studio footers.
 * Only layout ideas are used; every value shown here comes from the deployment record or the verified run.
 */

const numberFormat = new Intl.NumberFormat("en-US");
const REVEALED_POOL_TOTAL = Number(VERIFIED_E2E_RUN1.revealedTotal) / 1_000_000;

/**
 * The stack the product is built on, each with the role it plays here. Flap's logomark is drawn inline; the others
 * are the partners' own logo files, served unmodified from /partners (see the partner marks section of
 * brand/guidelines.md for sources and terms).
 */
interface StackEntry {
  name: string;
  role: string;
  href: string;
  /** Logo file under /partners, or inline mark key for Flap / Four.meme. */
  logo: { src: string; width: number; height: number } | null;
  inlineMark?: "flap" | "four";
}

const STACK: StackEntry[] = [
  { name: "Flap", role: "Pool launch", href: "https://flap.sh", logo: null, inlineMark: "flap" },
  { name: "Four.meme", role: "Bonding curve launch", href: "https://four.meme", logo: null, inlineMark: "four" },
  {
    name: "Powered by Zama",
    role: "Encrypted amounts",
    href: "https://www.zama.org",
    logo: { src: "/partners/powered-by-zama-dark.svg", width: 392, height: 81 },
  },
  {
    name: "BNB Chain",
    role: "Building on BSC Testnet",
    href: "https://www.bnbchain.org",
    logo: { src: "/partners/bnb-chain-logo-yellow.svg", width: 319, height: 56 },
  },
  {
    name: "Pancake",
    role: "Launch liquidity",
    href: "https://pancakeswap.finance",
    logo: { src: "/partners/pancake-logo-colored-white.svg", width: 880, height: 198 },
  },
];

function scrollToTop() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
}

export function SiteFooter() {
  const { cipherraise, flap } = DEPLOYMENTS;
  return (
    <footer className="footer-mast">
      <div className="container footer-stack">
        <div className="footer-grid">
          <div className="footer-brand stack-sm">
            <span className="footer-lockup">
              <BrandMark size={28} className="brand-prism" />
              <span>CipherRaise</span>
            </span>
            <p className="meta-txt">
              A confidential crowd launcher and tax vault built with Zama FHE and Flap Pool Launch.
            </p>
          </div>

          <nav className="footer-col stack-xs" aria-label="Explore">
            <span className="label-txt">Explore</span>
            <Link to="/sandbox" className="footer-link">
              30-second judge sandbox
            </Link>
            <Link to={`/raise/${VERIFIED_E2E_RUN1.launcher}`} className="footer-link">
              Raise page, verified live run
            </Link>
            <Link to="/create" className="footer-link">
              Create a confidential raise
            </Link>
            <Link to="/visible" className="footer-link">
              What stays visible
            </Link>
            <Link to="/proof" className="footer-link">
              Proof: shown and not shown
            </Link>
          </nav>

          <nav className="footer-col stack-xs" aria-label="Contracts on BSC Testnet">
            <span className="label-txt">Contracts</span>
            <a href={addressUrl(cipherraise.launcherFactory)} target="_blank" rel="noreferrer" className="footer-link">
              Launcher factory <span className="num footer-link__hex">{shortHex(cipherraise.launcherFactory)}</span>
            </a>
            <a href={addressUrl(cipherraise.crowdTaxVaultFactory)} target="_blank" rel="noreferrer" className="footer-link">
              Tax vault factory <span className="num footer-link__hex">{shortHex(cipherraise.crowdTaxVaultFactory)}</span>
            </a>
            <a href={addressUrl(flap.portal)} target="_blank" rel="noreferrer" className="footer-link">
              Flap portal <span className="num footer-link__hex">{shortHex(flap.portal)}</span>
            </a>
          </nav>

          <nav className="footer-col stack-xs" aria-label="Built with">
            <span className="label-txt">Built with</span>
            {STACK.map((tech) => (
              <a key={tech.name} href={tech.href} target="_blank" rel="noreferrer" className="footer-link footer-stack-item">
                {tech.logo ? (
                  <img
                    className="footer-stack-item__logo"
                    src={tech.logo.src}
                    width={tech.logo.width}
                    height={tech.logo.height}
                    alt={tech.name}
                    loading="lazy"
                  />
                ) : tech.inlineMark === "four" ? (
                  <span className="hero-four footer-stack-item__flap">
                    <FourMemeMark className="hero-four__mark" />
                    {tech.name}
                  </span>
                ) : (
                  <span className="hero-flap footer-stack-item__flap">
                    <FlapMark className="hero-flap__mark" />
                    {tech.name}
                  </span>
                )}
                <span className="footer-link__hex">{tech.role}</span>
              </a>
            ))}
          </nav>
        </div>

        <dl className="footer-facts" aria-label="Deployment facts">
          <div className="footer-fact">
            <dt className="label-txt">Network</dt>
            <dd>BSC Testnet, chain 97</dd>
          </div>
          <div className="footer-fact">
            <dt className="label-txt">Release</dt>
            <dd className="num">{cipherraise.version}</dd>
          </div>
          <div className="footer-fact">
            <dt className="label-txt">Deployed at block</dt>
            <dd className="num">{numberFormat.format(cipherraise.blockNumber)}</dd>
          </div>
          <div className="footer-fact">
            <dt className="label-txt">Verified run, revealed once</dt>
            <dd className="num">{numberFormat.format(REVEALED_POOL_TOTAL)} cUSD</dd>
          </div>
        </dl>

        <div className="footer-legal">
          <p className="meta-txt">Zama FHE hides amounts, never wallet addresses. Runs only on BSC Testnet.</p>
          <button type="button" className="btn btn--ghost btn--sm" onClick={scrollToTop}>
            <ArrowUp size={14} aria-hidden="true" />
            <span>Back to top</span>
          </button>
        </div>
      </div>

      <div className="footer-signature">
        <FooterWordmark text="CipherRaise" />
      </div>
    </footer>
  );
}
