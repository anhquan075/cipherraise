import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";

export function SandboxIntro({ realRaiseHref }: { realRaiseHref: string }) {
  return (
    <header className="sandbox-intro" data-testid="sandbox-banner">
      <h1>Follow one raise in five steps</h1>
      <div className="sandbox-intro__links meta-txt">
        <span>Testnet simulation · No wallet</span>
        <Link to={realRaiseHref} className="accent-link">
          Real raise <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}
