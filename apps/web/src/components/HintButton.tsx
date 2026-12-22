import { createContext, useContext, useId, useLayoutEffect, useRef, useState, type ComponentProps, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info } from "lucide-react";

type Reason = string | false | null | undefined;
type Props = Omit<ComponentProps<"button">, "disabled"> & { reason: Reason };

export const ActionBlock = createContext<Reason>(null);

export function walletHint(busy: boolean, connected: boolean | string | object | undefined) {
  if (busy) return "Wait for the current wallet request to finish.";
  return !connected && "Connect your wallet with Connect testnet and select BSC Testnet.";
}

export function HintButton({ reason, ...props }: Props) {
  const blocked = useContext(ActionBlock) || reason;
  return blocked ? <DisabledButton {...props} reason={blocked} /> : <button {...props} />;
}

/** The bubble both hints share: it opens on hover, tap and focus, stays on screen, and closes on Escape or a scroll. */
function useBubble(text: ReactNode) {
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);

  useLayoutEffect(() => {
    if (!open || !tip.current || !anchor.current) return;
    const box = anchor.current.getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = tip.current;
    const left = Math.min(window.innerWidth - width - 8, box.left + (box.width - width) / 2);
    const above = (!anchor.current.closest("form[role=search]") && box.top >= height + 96)
      || box.bottom + height + 12 > window.innerHeight;
    const top = above ? box.top - height - 6 : box.bottom + 6;
    tip.current.dataset.side = above ? "above" : "below";
    tip.current.style.left = `${Math.max(8, left)}px`;
    tip.current.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;

    const close = () => setOpen(false);
    // The browser also scrolls to hold the page still while content loads above. The hint is still in place then.
    const scrolled = () => {
      const now = anchor.current?.getBoundingClientRect();
      if (!now || Math.abs(now.top - box.top) > 1 || Math.abs(now.left - box.left) > 1) close();
    };
    const outside = (event: globalThis.PointerEvent) => {
      if (!anchor.current?.contains(event.target as Node)) close();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    window.addEventListener("scroll", scrolled, true);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("scroll", scrolled, true);
      window.removeEventListener("resize", close);
    };
  }, [open, text]);

  return {
    anchor,
    handlers: {
      onFocus: () => setOpen(true),
      onBlur: () => setOpen(false),
      onPointerEnter: (event: PointerEvent) => { if (event.pointerType === "mouse") setOpen(true); },
      onPointerLeave: (event: PointerEvent) => { if (event.pointerType === "mouse") setOpen(false); },
      onClick: () => setOpen(true),
    },
    bubble: open && createPortal(
      <span role="tooltip" className="button-hint" ref={tip}>{text}</span>,
      anchor.current?.closest("dialog") ?? document.body,
    ),
  };
}

/** An info mark beside a term. The page keeps the short version; this holds the reason. Text only, no links. */
export function Hint({ label, children, testId }: { label: string; children: ReactNode; testId?: string }) {
  const id = useId();
  const { anchor, handlers, bubble } = useBubble(children);
  return (
    <span ref={anchor} className="info-hint" {...handlers}>
      <button type="button" aria-label={label} aria-describedby={id}><Info size={15} aria-hidden="true" /></button>
      <span id={id} hidden data-testid={testId}>{children}</span>
      {bubble}
    </span>
  );
}

// Keep the native button disabled, including implicit form submission with Enter.
function DisabledButton({ reason, ...props }: Props & { reason: string }) {
  const id = useId();
  const { anchor, handlers, bubble } = useBubble(reason);

  return (
    <span ref={anchor} className="hint-anchor" tabIndex={0} role="group" aria-labelledby={props.id ?? id}
      aria-describedby={`${id}-reason`} {...handlers}>
      <button {...props} id={props.id ?? id} disabled aria-describedby={`${id}-reason`}>
        {props.children}
        {props.className?.split(" ").includes("btn") && !props["aria-label"] &&
          <Info className="hint-icon" size={14} aria-hidden="true" />}
      </button>
      <span id={`${id}-reason`} hidden>{reason}</span>
      {bubble}
    </span>
  );
}
