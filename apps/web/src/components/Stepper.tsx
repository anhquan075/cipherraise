import { createContext, useContext, useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";
import { HintButton } from "./HintButton";
import { Check } from "lucide-react";

/**
 * A vertical stepper in the ReUI compound shape (Stepper, StepperItem, StepperTrigger, StepperIndicator,
 * StepperSeparator, StepperContent), rebuilt on the project's tokens with plain CSS. The current step is
 * controlled through `value`, and arrow keys move focus between the step triggers.
 *
 * With `followScroll`, the current step follows the page as it scrolls: whichever step crosses a band near the
 * top of the viewport becomes current, clicking a trigger scrolls that step into view, and each step's header
 * stays pinned under the nav while its panel scrolls past. The observer approach (an IntersectionObserver band
 * that picks the most visible card, plus a short lock while a click-initiated scroll runs) is taken from the
 * "Process Sticky Steps" component by StaticMania, MIT licensed, retrieved through PODIE
 * (https://podie.dev/components/tween-ui--process-sticky-steps). None of its code is copied; it is rewritten
 * for this stepper and plain CSS.
 */

/**
 * The observer watches a band across the viewport (the top 20% and bottom 45% are ignored). It only signals that a
 * step crossed the band; which step is current is then worked out from positions, so tall steps work as well as
 * short ones. A step is current once its top has risen above FOLLOW_LINE, a fraction of the viewport height
 * measured from the top (the lower edge of the band).
 */
const FOLLOW_ROOT_MARGIN = "-20% 0px -45% 0px";
const FOLLOW_LINE = 0.55;
/** How long scroll events are ignored after a click scrolls a step into view. */
const CLICK_LOCK_MS = 650;

interface StepperContextValue {
  value: number;
  onValueChange: (step: number) => void;
  /** Move the page to a step and make it current. Plain selection when `followScroll` is off. */
  selectStep: (step: number) => void;
}

interface ItemContextValue {
  step: number;
  completed: boolean;
}

const StepperContext = createContext<StepperContextValue | null>(null);
const ItemContext = createContext<ItemContextValue | null>(null);

function useStepper() {
  const ctx = useContext(StepperContext);
  if (!ctx) throw new Error("Stepper parts must sit inside <Stepper>");
  return ctx;
}

function useItem() {
  const ctx = useContext(ItemContext);
  if (!ctx) throw new Error("Step parts must sit inside <StepperItem>");
  return ctx;
}

export function Stepper({
  value,
  onValueChange,
  label,
  followScroll = false,
  children,
}: {
  value: number;
  onValueChange: (step: number) => void;
  label: string;
  followScroll?: boolean;
  children: ReactNode;
}) {
  const listRef = useRef<HTMLOListElement | null>(null);
  const changeRef = useRef(onValueChange);
  const lockRef = useRef(false);
  const lockTimer = useRef(0);
  // Ignore the observer until the visitor has scrolled, so loading the page never overrides the current step.
  const armedRef = useRef(false);

  useEffect(() => {
    changeRef.current = onValueChange;
  }, [onValueChange]);

  useEffect(() => {
    const list = listRef.current;
    if (!followScroll || !list || typeof IntersectionObserver === "undefined") return;
    const items = Array.from(list.querySelectorAll<HTMLElement>("[data-step]"));
    if (items.length === 0) return;

    const arm = () => {
      armedRef.current = true;
    };
    window.addEventListener("scroll", arm, { once: true, passive: true });

    const observer = new IntersectionObserver(
      () => {
        if (!armedRef.current || lockRef.current) return;
        const line = window.innerHeight * FOLLOW_LINE;
        let current: HTMLElement | undefined;
        for (const item of items) {
          if (item.getBoundingClientRect().top <= line) current = item;
        }
        const step = current ? Number(current.dataset.step) : NaN;
        if (Number.isFinite(step)) changeRef.current(step);
      },
      { rootMargin: FOLLOW_ROOT_MARGIN, threshold: 0 },
    );
    items.forEach((item) => observer.observe(item));

    return () => {
      window.removeEventListener("scroll", arm);
      observer.disconnect();
      window.clearTimeout(lockTimer.current);
    };
  }, [followScroll]);

  const selectStep = (step: number) => {
    changeRef.current(step);
    if (!followScroll) return;
    const target = listRef.current?.querySelector<HTMLElement>(`[data-step="${step}"]`);
    if (!target) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    lockRef.current = true;
    window.clearTimeout(lockTimer.current);
    lockTimer.current = window.setTimeout(
      () => {
        lockRef.current = false;
      },
      reduced ? 50 : CLICK_LOCK_MS,
    );
    target.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
  };

  const onKeyDown = (ev: KeyboardEvent<HTMLOListElement>) => {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (!keys.includes(ev.key)) return;
    const triggers = Array.from(ev.currentTarget.querySelectorAll<HTMLButtonElement>("[data-step-trigger]"));
    const at = triggers.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    ev.preventDefault();
    const next =
      ev.key === "Home" ? 0 : ev.key === "End" ? triggers.length - 1 : (at + (ev.key === "ArrowDown" ? 1 : -1) + triggers.length) % triggers.length;
    triggers[next]?.focus();
  };

  return (
    <StepperContext.Provider value={{ value, onValueChange, selectStep }}>
      <ol
        className="stepper"
        aria-label={label}
        data-follow={followScroll || undefined}
        ref={listRef}
        onKeyDown={onKeyDown}
      >
        {children}
      </ol>
    </StepperContext.Provider>
  );
}

export function StepperItem({
  step,
  completed = false,
  last = false,
  children,
}: {
  step: number;
  completed?: boolean;
  last?: boolean;
  children: ReactNode;
}) {
  const { value } = useStepper();
  const state = completed ? "completed" : value === step ? "active" : "inactive";
  return (
    <ItemContext.Provider value={{ step, completed }}>
      <li className="step" data-step={step} data-state={state} data-last={last || undefined}>
        {children}
      </li>
    </ItemContext.Provider>
  );
}

export function StepperTrigger({ children }: { children: ReactNode }) {
  const { value, selectStep } = useStepper();
  const { step, completed } = useItem();
  return (
    <HintButton
      reason={null}
      type="button"
      className="step__trigger"
      data-step-trigger
      aria-current={value === step ? "step" : undefined}
      onClick={() => selectStep(step)}
    >
      <span className="step__indicator" aria-hidden="true">
        {completed ? <Check size={14} /> : step}
      </span>
      <span className="step__title">{children}</span>
      {completed && <span className="visually-hidden">completed</span>}
    </HintButton>
  );
}

export function StepperContent({ children }: { children: ReactNode }) {
  return <div className="step__panel">{children}</div>;
}
