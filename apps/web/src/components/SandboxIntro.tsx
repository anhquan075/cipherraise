import { Link } from "react-router-dom";
import { ArrowRight, Eye, FlaskConical, MousePointerClick, WalletMinimal, Waypoints } from "lucide-react";
import { RichText } from "./RichText";

/**
 * The sandbox's opening: what it is (a simulation, no wallet), then the three things to do, each with its own icon,
 * so the page reads as a quick start before the diagram, not as a paragraph.
 */
export function SandboxIntro({ realRaiseHref }: { realRaiseHref: string }) {
  return (
    <header className="sandbox-intro" data-testid="sandbox-banner">
      <div className="sandbox-intro__top">
        <div className="sandbox-intro__copy">
          <h1>Follow one raise in five steps</h1>
          <p className="sandbox-intro__lead">
            <RichText>Alice and Bob raise money together.</RichText>
          </p>
          <ul className="sandbox-intro__facts" aria-label="About this demo">
            <li>
              <FlaskConical size={14} aria-hidden="true" />
              <span>
                A <b>simulation</b> of a real BSC Testnet run
              </span>
            </li>
            <li>
              <WalletMinimal size={14} aria-hidden="true" />
              <span>No wallet needed</span>
            </li>
          </ul>
        </div>
        <Link to={realRaiseHref} className="btn btn--secondary btn--sm sandbox-intro__link">
          See the real raise
          <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </div>

      <ol className="sandbox-intro__how" aria-label="How to use it">
        <li>
          <span className="sandbox-intro__icon">
            <MousePointerClick size={18} aria-hidden="true" />
          </span>
          <span>
            Press <b className="sandbox-intro__key">Next call</b>
          </span>
        </li>
        <li>
          <span className="sandbox-intro__icon">
            <Waypoints size={18} aria-hidden="true" />
          </span>
          <span>Watch the amounts move</span>
        </li>
        <li>
          <span className="sandbox-intro__icon">
            <Eye size={18} aria-hidden="true" />
          </span>
          <span>
            Switch <b>who is looking</b>
          </span>
        </li>
      </ol>
    </header>
  );
}
