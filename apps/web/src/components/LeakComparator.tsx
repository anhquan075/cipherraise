import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { DESIGNS, STAGES, type StageKey } from "../lib/design-comparison";
import { HighlightedCall } from "./HighlightedCall";
import { ChevronDown } from "lucide-react";
import { MotionCollapse } from "./MotionSwap";
import { Hint } from "./HintButton";

export function LeakComparator() {
  const [showCalls, setShowCalls] = useState(false);
  const [stageKey, setStageKey] = useState<StageKey>("contribute");
  /** Which way the last move went: 1 forward, -1 back, 0 before any move (the first paint does not animate). */
  const [dir, setDir] = useState<0 | 1 | -1>(0);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const tabsRef = useRef<HTMLDivElement | null>(null);
  const index = STAGES.findIndex((s) => s.key === stageKey);
  const stage = STAGES[index];

  /** One entry point for every change of stage, so the direction of the slide is always known. */
  function go(key: StageKey) {
    const nextIndex = STAGES.findIndex((s) => s.key === key);
    if (nextIndex === index) return;
    setDir(nextIndex > index ? 1 : -1);
    setStageKey(key);
  }

  function select(next: number) {
    const target = STAGES[(next + STAGES.length) % STAGES.length];
    go(target.key);
    tabRefs.current[target.key]?.focus({ preventScroll: true });
  }

  // The gold underline is one element that glides to the chosen tab. Its place is measured, so it follows the tabs
  // at any width, and it is moved with a transform (position and scale), never by animating its width or left.
  useLayoutEffect(() => {
    const wrap = tabsRef.current;
    if (!wrap) return;
    const place = () => {
      const tab = tabRefs.current[stageKey];
      if (!tab) return;
      wrap.style.setProperty("--ind-x", `${tab.offsetLeft}px`);
      wrap.style.setProperty("--ind-w", String(tab.offsetWidth));
    };
    place();
    const frame = requestAnimationFrame(() => {
      wrap.dataset.ready = "true";
    });
    const observer = new ResizeObserver(place);
    observer.observe(wrap);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [stageKey]);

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
      <div ref={tabsRef} className="cmp__tabs" role="tablist" aria-label="Lifecycle stage" onKeyDown={onKeyDown}>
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
            onClick={() => go(s.key)}
          >
            <span className="cmp__tab-num num">{i + 1}</span>
            <span className="cmp__tab-name">{s.name}</span>
          </button>
        ))}
        <span className="cmp__indicator" aria-hidden="true" />
      </div>

      <div
        key={stage.key}
        id="cmp-panel"
        className="cmp__panel"
        data-dir={dir === 0 ? undefined : dir}
        role="tabpanel"
        aria-labelledby={`cmp-tab-${stage.key}`}
      >
        <h3 aria-live="polite">{stage.question}</h3>
        {DESIGNS.map((design, column) => {
          const reading = stage.readings[design.key];
          return (
            <article key={design.key} className="cmp__row" data-design={design.key} style={{ "--col": column } as CSSProperties}>
              <h4>{design.name}</h4>
              <strong className="with-hint">{reading.outcome}<Hint label={`About ${design.name}`}>{reading.visibility}</Hint></strong>
              <MotionCollapse open={showCalls} className="cmp__detail">
                <HighlightedCall source={reading.calldata} />
              </MotionCollapse>
            </article>
          );
        })}
      </div>
      <button type="button" className="adv-toggle" aria-expanded={showCalls} onClick={() => setShowCalls(!showCalls)}>
        Example contract calls
        <ChevronDown size={16} className="adv-toggle__chev" aria-hidden="true" />
      </button>
    </div>
  );
}
