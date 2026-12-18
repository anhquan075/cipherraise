import { useRef, useState, type KeyboardEvent } from "react";
import { DESIGNS, STAGES, type StageKey } from "../lib/design-comparison";
import { HighlightedCall } from "./HighlightedCall";

/**
 * The three designs side by side at one lifecycle stage. The stage is chosen on a row of numbered tabs (arrow keys,
 * Home and End move between them); under it each design has the same four rows at the same height: who it is, the
 * call it puts on chain, what an observer can read from that, and what it gives away.
 */
export function LeakComparator() {
  const [stageKey, setStageKey] = useState<StageKey>("contribute");
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const index = STAGES.findIndex((s) => s.key === stageKey);
  const stage = STAGES[index];

  function select(next: number) {
    const target = STAGES[(next + STAGES.length) % STAGES.length];
    setStageKey(target.key);
    tabRefs.current[target.key]?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, number> = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      Home: 0,
      End: STAGES.length - 1,
    };
    if (!(event.key in moves)) return;
    event.preventDefault();
    select(moves[event.key]);
  }

  return (
    <div className="well cmp" data-testid="leak-comparator">
      <div className="stack-xs">
        <h3>Privacy leak comparator</h3>
        <p className="meta-txt">
          Pick a stage of a raise. Each column shows the call that design puts on chain and what an observer can learn
          from it.
        </p>
      </div>

      <div className="cmp__tabs" role="tablist" aria-label="Lifecycle stage" onKeyDown={onKeyDown}>
        {STAGES.map((s, i) => (
          <button
            key={s.key}
            ref={(node) => {
              tabRefs.current[s.key] = node;
            }}
            type="button"
            role="tab"
            id={`cmp-tab-${s.key}`}
            aria-selected={s.key === stageKey}
            aria-controls="cmp-panel"
            tabIndex={s.key === stageKey ? 0 : -1}
            className="cmp__tab"
            onClick={() => setStageKey(s.key)}
          >
            <span className="cmp__tab-num num">{i + 1}</span>
            <span className="cmp__tab-name">{s.name}</span>
          </button>
        ))}
      </div>

      <div
        key={stage.key}
        id="cmp-panel"
        className="cmp__cols"
        role="tabpanel"
        aria-labelledby={`cmp-tab-${stage.key}`}
      >
        {DESIGNS.map((design) => {
          const reading = stage.readings[design.key];
          return (
            <article key={design.key} className="cmp__col" data-tone={design.tone}>
              <header className="cmp__head">
                <div className="cmp__who">
                  <h4 className="cmp__name">{design.name}</h4>
                  <span className="meta-txt">{design.sub}</span>
                </div>
                <span className="cmp__verdict">{design.verdict}</span>
              </header>
              <div className="cmp__block">
                <span className="cmp__label">Call on chain</span>
                <HighlightedCall source={reading.calldata} />
              </div>
              <div className="cmp__block">
                <span className="cmp__label">What an observer sees</span>
                <p className="cmp__text">{reading.visibility}</p>
              </div>
              <div className="cmp__block">
                <span className="cmp__label">What it gives away</span>
                <p className="cmp__text cmp__takeaway">{reading.leak}</p>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
