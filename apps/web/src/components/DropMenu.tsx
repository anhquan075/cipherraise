import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { ChevronDown } from "lucide-react";

/** A button that opens a small panel under it. Escape, a click outside, tabbing out or following a link closes it. */
export function DropMenu({ label, name, className, panelClassName = "", current, children }: {
  label: ReactNode; name: string; className: string; panelClassName?: string; current?: boolean; children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const { pathname } = useLocation();

  useEffect(() => setOpen(false), [pathname]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);

  return (
    <div className="drop" ref={root} onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget as Node)) setOpen(false);
    }}>
      <button type="button" ref={button} className={className} aria-label={name} aria-expanded={open} aria-controls={id}
        data-current={current || undefined} onClick={() => setOpen(!open)}>
        {label}
        <ChevronDown size={14} className="drop__chevron" aria-hidden="true" />
      </button>
      <div id={id} className={`drop__panel ${panelClassName}`} data-open={open}
        onClick={(event) => { if ((event.target as HTMLElement).closest("a")) setOpen(false); }}>
        {children}
      </div>
    </div>
  );
}
