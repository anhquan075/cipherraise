import { Link } from "react-router-dom";
import { ArrowRight, FlaskConical, WalletMinimal } from "lucide-react";

export function SandboxIntro({ realRaiseHref }: { realRaiseHref: string }) {
  return (
    <header className="sandbox-intro" data-testid="sandbox-banner">
      <div className="sandbox-intro__top">
        <div className="sandbox-intro__copy">
          <h1>Follow one raise in five steps</h1>
          <ul className="sandbox-intro__facts" aria-label="About this demo">
            <li>
              <FlaskConical size={14} aria-hidden="true" />
              <span>Testnet simulation</span>
            </li>
            <li>
              <WalletMinimal size={14} aria-hidden="true" />
              <span>No wallet</span>
            </li>
          </ul>
        </div>
        <Link to={realRaiseHref} className="btn btn--secondary btn--sm sandbox-intro__link">
          See the real raise
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}
