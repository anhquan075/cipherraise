import { Link } from "react-router-dom";
import { ArrowUp } from "lucide-react";
import { BrandMark, Wordmark } from "./BrandMark";
import { FlapMark } from "./FlapMark";
import { FourMemeMark } from "./FourMemeMark";
import { addressUrl, DEPLOYMENTS, shortHex } from "../lib/contracts";
import { MAIN_PAGES, MORE_PAGES } from "../lib/navigation";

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
  { name: "Four.meme", role: "OpenFour testnet fork", href: "https://four.meme", logo: null, inlineMark: "four" },
  {
    name: "Powered by Zama",
    role: "Encrypted amounts",
    href: "https://www.zama.org",
    logo: { src: "/partners/powered-by-zama-dark.svg", width: 392, height: 81 },
  },
  {
    name: "BNB Chain",
    role: "BSC Testnet",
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
  const { cipherraise, flap, openfour } = DEPLOYMENTS;
  return (
    <footer className="footer-mast">
      <div className="container footer-stack">
        <div className="footer-grid">
          <div className="footer-brand stack-sm">
            <span className="footer-lockup">
              <BrandMark size={28} className="brand-prism" />
              <Wordmark />
            </span>
            <p className="meta-txt">
              Flap {cipherraise.version} · OpenFour {openfour.version} on BSC Testnet (chain {DEPLOYMENTS.chainId})
            </p>
          </div>

          <nav className="footer-col footer-pages stack-xs" aria-label="Explore">
            <span className="label-txt">Explore</span>
            {[{ label: "Home", path: "/" }, ...MAIN_PAGES].map(({ label, path }) => (
              <Link key={path} to={path} className="footer-link">{label}</Link>
            ))}
          </nav>

          <nav className="footer-col footer-pages stack-xs" aria-label="More pages">
            <span className="label-txt">More</span>
            {MORE_PAGES.flatMap(({ pages }) => pages).map(({ label, path }) => (
              <Link key={path} to={path} className="footer-link">{label}</Link>
            ))}
          </nav>

          <nav className="footer-col stack-xs" aria-label="Contracts on BSC Testnet">
            <span className="label-txt">Contracts</span>
            <a href={addressUrl(cipherraise.launcherFactory)} target="_blank" rel="noreferrer" className="footer-link">
              Flap launcher factory <span className="num footer-link__hex">{shortHex(cipherraise.launcherFactory)}</span>
            </a>
            <a href={addressUrl(openfour.launcherFactory)} target="_blank" rel="noreferrer" className="footer-link">
              OpenFour factory <span className="num footer-link__hex">{shortHex(openfour.launcherFactory)}</span>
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

        <div className="footer-legal">
          <p className="meta-txt">Zama encrypts deposits. Wallet addresses remain public.</p>
          <div className="row-wrap" style={{ gap: "1rem" }}>
            <button type="button" className="btn btn--ghost btn--sm" onClick={scrollToTop}>
              <ArrowUp size={14} aria-hidden="true" />
              <span>Back to top</span>
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
