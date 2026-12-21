import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";

export function SandboxIntro({ realRaiseHref, tour }: { realRaiseHref: string; tour: boolean }) {
  const Heading = tour ? "h2" : "h1";
  return (
    <header className="sandbox-intro" data-testid="sandbox-banner">
      <Heading>Follow one raise in five steps</Heading>
      <div className="sandbox-intro__links meta-txt">
        <span>Testnet simulation · No wallet · Press Play or pick a step</span>
        <Link to={realRaiseHref} className="accent-link">
          Run 1 raise <ArrowUpRight size={14} aria-hidden="true" />
        </Link>
      </div>
    </header>
  );
}
