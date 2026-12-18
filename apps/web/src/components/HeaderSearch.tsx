import { useEffect, useId, useRef, useState, type FocusEvent, type KeyboardEvent, type SubmitEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { shortHex, VERIFIED_E2E_RUN1, VERIFIED_E2E_RUN2 } from "../lib/contracts";
import { checkLauncherInput } from "../lib/launcher-address";

const VERIFIED_RAISES = [
  { name: "CipherRaiseLive", address: VERIFIED_E2E_RUN1.launcher },
  { name: "CipherRefund", address: VERIFIED_E2E_RUN2.launcher },
];

/** True when the key press is going into a text field, so the "/" shortcut must not steal it. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/**
 * Header search: a trigger in the nav pill that opens a small panel for jumping to a raise.
 * Opens with "/" or Ctrl/Cmd+K, closes with Esc, a click outside, tabbing away or a route change.
 * Accepts a bare address or a BscScan link, and explains what is wrong with an input that fails.
 */
export function HeaderSearch() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [attempted, setAttempted] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const inputId = useId();
  const helpId = useId();

  const result = checkLauncherInput(value);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
  }, [open]);

  useEffect(() => {
    const onKeyDown = (ev: globalThis.KeyboardEvent) => {
      const mod = ev.metaKey || ev.ctrlKey;
      if (mod && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (ev.key === "/" && !mod && !ev.altKey && !isTypingTarget(ev.target)) {
        ev.preventDefault();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (ev: PointerEvent) => {
      if (!rootRef.current?.contains(ev.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);

  const close = (returnFocus: boolean) => {
    setOpen(false);
    if (returnFocus) triggerRef.current?.focus();
  };

  const handleKeyDown = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key === "Escape" && open) {
      ev.stopPropagation();
      close(true);
    }
  };

  const handleBlur = (ev: FocusEvent<HTMLDivElement>) => {
    const next = ev.relatedTarget as Node | null;
    if (next && !ev.currentTarget.contains(next)) setOpen(false);
  };

  const handleSubmit = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setAttempted(true);
    if (result.status === "valid") {
      setValue("");
      setAttempted(false);
      setOpen(false);
      navigate(`/raise/${result.address}`);
    } else {
      inputRef.current?.focus();
    }
  };

  const typedEnough = value.trim().length >= 42;
  let message = "Paste a launcher address or a BscScan link.";
  let tone: "hint" | "ok" | "error" = "hint";
  if (result.status === "valid") {
    message = "Address found. Press Enter to open this raise.";
    tone = "ok";
  } else if (result.status === "invalid" && (attempted || typedEnough)) {
    message = result.reason;
    tone = "error";
  } else if (result.status === "empty" && attempted) {
    message = "Enter a launcher address to continue.";
    tone = "error";
  }

  return (
    <div className="nav-search" ref={rootRef} onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        type="button"
        ref={triggerRef}
        className="btn btn--ghost btn--sm nav-search-trigger"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        aria-keyshortcuts="/ Control+K Meta+K"
        aria-label="Find a raise"
        onClick={() => setOpen((o) => !o)}
      >
        <Search size={16} aria-hidden="true" />
        <span className="nav-search-label">Find a raise</span>
        <kbd className="nav-search-kbd" aria-hidden="true">
          /
        </kbd>
      </button>

      <div id={panelId} className="search-panel" role="dialog" aria-label="Find a raise" hidden={!open}>
        <form role="search" onSubmit={handleSubmit} noValidate>
          <label htmlFor={inputId} className="search-panel__label">
            Launcher address
          </label>
          <div className="search-panel__row">
            <input
              id={inputId}
              ref={inputRef}
              type="text"
              className="input num"
              placeholder="0x… or a BscScan link"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={tone === "error"}
              aria-describedby={helpId}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="go"
            />
            <button type="submit" className="btn btn--primary btn--sm">
              Open raise
            </button>
          </div>
          <p
            id={helpId}
            className={`meta-txt search-panel__help${tone === "error" ? " err-txt" : tone === "ok" ? " ok-txt" : ""}`}
            aria-live="polite"
          >
            {message}
          </p>
        </form>

        <div className="search-panel__list">
          <p className="meta-txt">Verified runs</p>
          <ul>
            {VERIFIED_RAISES.map((raise) => (
              <li key={raise.address}>
                <Link to={`/raise/${raise.address}`} className="search-panel__item">
                  <span>{raise.name}</span>
                  <span className="num meta-txt">{shortHex(raise.address)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
