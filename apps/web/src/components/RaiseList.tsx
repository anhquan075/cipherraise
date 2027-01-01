import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { FlapTokenLink } from "./FlapTokenLink";
import { ForkTokenLinks } from "./ForkTokenLinks";
import { LAUNCHER_ABI, RAISE_STATE_LABELS } from "../lib/contracts";
import { findNewLaunches, listRaises, type RaiseListItem } from "../lib/new-launches";
import { openRaise, openRaiseClosing } from "../lib/open-raise";

const OPEN_RAISE: RaiseListItem = {
  ...openRaise, note: `Minimum crowd ${openRaise.minContributors} · Contributions close ${openRaiseClosing}`,
};

/** The open raise, the newest launches and the recorded raises. The chain is read once `active` is true. */
export function useRaiseList(active: boolean, newest: number): RaiseListItem[] {
  const [raises, setRaises] = useState<RaiseListItem[]>(() => listRaises(OPEN_RAISE, []));
  useEffect(() => {
    if (!active) return;
    let stopped = false;
    async function discover() {
      const { testnetClient: client } = await import("../lib/public-reads");
      const read = { address: openRaise.address, abi: LAUNCHER_ABI } as const;
      // Either read can fail alone. The recorded raises stay listed whatever happens.
      const [open, launches] = await Promise.all([
        Promise.all([
          client.readContract({ ...read, functionName: "state" }),
          client.readContract({ ...read, functionName: "contributorCount" }),
        ]).then(([state, contributorCount]) => ({ ...OPEN_RAISE, state: Number(state), contributorCount })).catch(() => OPEN_RAISE),
        findNewLaunches(client, newest).catch(() => []),
      ]);
      if (!stopped) setRaises(listRaises(open, launches));
    }
    discover().catch(() => undefined);
    return () => { stopped = true; };
  }, [active, newest]);
  return raises;
}

export function RaiseRows({ raises }: { raises: RaiseListItem[] }) {
  return (
    <div className="stack-xs">
      {raises.map((item) => (
        <div key={item.address} className="hair-row raise-row">
          <div className="stack-xs">
            <Link to={`/raise/${item.address}`} className="accent-link"><strong>{item.name} ({item.symbol})</strong></Link>
            <span className="meta-txt num">{item.note}</span>
          </div>
          <div className="row-wrap num">
            {item.flapToken && <FlapTokenLink token={item.flapToken} symbol={item.symbol} />}
            {item.fork && <ForkTokenLinks {...item.fork} symbol={item.symbol} short />}
            {item.contributorCount !== undefined && <span className="meta-txt">Wallets {item.contributorCount.toString()}</span>}
            <span>{item.state === undefined ? "Not checked yet" : RAISE_STATE_LABELS[item.state] ?? "Unknown"}</span>
          </div>
        </div>
      ))}
    </div>
  );
}
