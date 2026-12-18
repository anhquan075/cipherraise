import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Columns3, Pickaxe, Radio, ShieldAlert } from "lucide-react";
import { VERIFIED_E2E_RUN1 } from "../lib/contracts";
import { ThreatModel } from "./ThreatModel";
import { SaltMiner } from "./SaltMiner";
import { LeakComparator } from "./LeakComparator";
import { PortalTelemetry } from "./PortalTelemetry";
import { TrustReads } from "./TrustReads";

/**
 * Four proofs, one visible at a time: a numbered list on the left whose active entry opens its description, the
 * working panel on the right.
 *
 * The list pattern (numbered entries, a rail on the active one, the description opening under it) comes from the
 * "Vertical Tabs" component by Urvish Mali (uselayouts.com), MIT licensed, retrieved through PODIE
 * (https://podie.dev/components/uselayouts--vertical-tabs). It is rebuilt here in plain CSS without its autoplay, its
 * image gallery or its animation library; none of that source is included.
 */
interface Proof {
  id: string;
  title: string;
  summary: string;
  icon: ReactNode;
  panel: ReactNode;
}

const PROOFS: Proof[] = [
  {
    id: "threat",
    title: "Threat model",
    summary: "Who can read what, and which attacks stop where.",
    icon: <ShieldAlert size={18} aria-hidden="true" />,
    panel: (
      <>
        {VERIFIED_E2E_RUN1.tamperReverted && (
          <div className="well stack-xs">
            <h3>Recipient-swap attack, rejected</h3>
            <p className="meta-txt">
              In the verified run, someone tried to redirect a signed claim to a different wallet. The contract
              rejected it, because the signature covers the recipient.
            </p>
          </div>
        )}
        <ThreatModel />
      </>
    ),
  },
  {
    id: "miner",
    title: "Vanity-address miner",
    summary: "Mine a 0x7777 salt in your browser.",
    icon: <Pickaxe size={18} aria-hidden="true" />,
    panel: <SaltMiner />,
  },
  {
    id: "compare",
    title: "Design comparison",
    summary: "A plain presale, a commit-reveal and CipherRaise, stage by stage.",
    icon: <Columns3 size={18} aria-hidden="true" />,
    panel: <LeakComparator />,
  },
  {
    id: "reads",
    title: "Live contract reads",
    summary: "Flap's Portal and the launcher, read from the chain.",
    icon: <Radio size={18} aria-hidden="true" />,
    panel: (
      <>
        <PortalTelemetry />
        <TrustReads />
      </>
    ),
  },
];

export function TechnicalProofs() {
  const [active, setActive] = useState(0);
  // A panel is built the first time it is opened and kept after that, so the miner's result and the comparator's
  // chosen stage survive a switch, and the chain reads of a panel nobody opens are never made.
  const [opened, setOpened] = useState<Set<number>>(() => new Set([0]));
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const panelRefs = useRef<(HTMLDivElement | null)[]>([]);

  const select = (index: number, focus = false) => {
    const next = (index + PROOFS.length) % PROOFS.length;
    setActive(next);
    setOpened((prev) => (prev.has(next) ? prev : new Set(prev).add(next)));
    panelRefs.current[next]?.scrollTo({ top: 0 });
    if (focus) tabRefs.current[next]?.focus();
  };

  // Arrow keys move between tabs, Home and End jump to the ends, as in a tab list.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowRight") select(active + 1, true);
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") select(active - 1, true);
    else if (event.key === "Home") select(0, true);
    else if (event.key === "End") select(PROOFS.length - 1, true);
    else return;
    event.preventDefault();
  };

  return (
    <section className="proofs" data-testid="sandbox-technical" aria-labelledby="proofs-title">
      <div className="stack-xs proofs__head">
        <h2 id="proofs-title">Technical proofs for judges and developers</h2>
        <p className="meta-txt">Check the claims yourself: the threat model, a miner you can run, and reads from the chain.</p>
      </div>

      <div className="proofs__layout">
        <div className="proofs__tabs" role="tablist" aria-orientation="vertical" aria-label="Technical proofs" onKeyDown={onKeyDown}>
          {PROOFS.map((proof, index) => {
            const selected = index === active;
            return (
              <button
                key={proof.id}
                ref={(node) => {
                  tabRefs.current[index] = node;
                }}
                type="button"
                role="tab"
                id={`proof-tab-${proof.id}`}
                aria-selected={selected}
                aria-controls={`proof-panel-${proof.id}`}
                tabIndex={selected ? 0 : -1}
                className="proofs__tab"
                onClick={() => select(index)}
              >
                <span className="proofs__num num" aria-hidden="true">
                  {String(index + 1).padStart(2, "0")}
                </span>
                <span className="proofs__tab-text">
                  <span className="proofs__tab-title">
                    {proof.icon}
                    {proof.title}
                  </span>
                  <span className="proofs__tab-summary">{proof.summary}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="proofs__stage">
          {PROOFS.map((proof, index) => (
            <div
              key={proof.id}
              ref={(node) => {
                panelRefs.current[index] = node;
              }}
              role="tabpanel"
              id={`proof-panel-${proof.id}`}
              aria-labelledby={`proof-tab-${proof.id}`}
              data-active={index === active ? "true" : undefined}
              // Lenis smooth scrolling takes over the wheel for the whole page; this tells it to leave this pane alone.
              data-lenis-prevent
              tabIndex={index === active ? 0 : -1}
              className="proofs__panel stack-lg"
            >
              {opened.has(index) && proof.panel}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
