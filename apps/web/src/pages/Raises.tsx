import { Link } from "react-router-dom";
import { ArrowRight, Play } from "lucide-react";
import { Hint } from "../components/HintButton";
import { RaiseRows, useRaiseList } from "../components/RaiseList";
import { acceptsContributions, openRaise } from "../lib/open-raise";
import { usePageMeta } from "../lib/use-page-meta";

const REFUNDING = 2;
const LAUNCHED = 4;

export function Raises() {
  usePageMeta("Raises", "Join the open raise, or look inside raises that launched or refunded everyone on BSC Testnet.");
  const [first, ...finished] = useRaiseList(true, 3);
  const open = first!.state === undefined || first!.state === 0 ? acceptsContributions() : false;
  const past = open ? finished : [first!, ...finished];
  const groups = [
    { id: "settling", title: "Closed, not settled yet", raises: past.filter(({ state }) => state !== LAUNCHED && state !== REFUNDING) },
    { id: "launched", title: "Launched", raises: past.filter(({ state }) => state === LAUNCHED) },
    { id: "refunded", title: "Refunded, total never opened", raises: past.filter(({ state }) => state === REFUNDING) },
  ].filter(({ raises }) => raises.length > 0);
  return (
    <div className="container section-pad-tight stack-lg">
      <header className="row-between">
        <div className="stack-sm">
          <h1>Raises</h1>
          <p className="lead with-hint">Each wallet's amount stays encrypted.
            <Hint label="About this list">
              Totals of raises that launched are public. The list holds our recorded runs and the three newest launches on Flap. To open
              any other raise, paste its address or link into Find a raise.
            </Hint>
          </p>
        </div>
        <Link to="/create" className="btn btn--secondary btn--sm">Create a raise</Link>
      </header>

      <section className="stack-sm" aria-labelledby="raises-open">
        <h2 id="raises-open">Open now</h2>
        {open ? <>
          <RaiseRows raises={[first!]} />
          <div className="row-wrap">
            <Link to={`/raise/${openRaise.address}`} className="btn btn--primary">Join this raise <ArrowRight size={16} aria-hidden="true" /></Link>
            <Link to="/guest" className="btn btn--secondary"><Play size={14} aria-hidden="true" /> Or run one by yourself</Link>
          </div>
        </> : <>
          <p>No raise is open to everyone right now. You can still run one by yourself.</p>
          <div><Link to="/guest" className="btn btn--primary"><Play size={14} aria-hidden="true" /> Try a raise</Link></div>
        </>}
      </section>

      {groups.map(({ id, title, raises }) => (
        <section key={id} className="stack-sm" aria-labelledby={`raises-${id}`}>
          <h2 id={`raises-${id}`}>{title}</h2>
          <RaiseRows raises={raises} />
        </section>
      ))}
    </div>
  );
}
