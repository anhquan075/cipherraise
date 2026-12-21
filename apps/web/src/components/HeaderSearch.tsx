import { HintButton } from "./HintButton";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type SubmitEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { createPortal } from "react-dom";
import { ArrowRight, Rocket, RotateCcw, Search, X } from "lucide-react";
import { shortHex, VERIFIED_E2E_RUN1, VERIFIED_E2E_RUN2 } from "../lib/contracts";
import { checkLauncherInput } from "../lib/launcher-address";
import { flapDemo } from "../lib/flap-demo";

const VERIFIED_RAISES = [
  { name: "CipherRaise Five", symbol: "CRFIVE", outcome: "Launched", address: flapDemo.launcher },
  { name: "CipherRaiseLive", outcome: "Launched", address: VERIFIED_E2E_RUN1.launcher },
  { name: "CipherRefund", outcome: "Refunded", address: VERIFIED_E2E_RUN2.launcher },
];

/** True when the key press is going into a text field, so the "/" shortcut must not steal it. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

export function HeaderSearch({ onOpen }: { onOpen: () => void }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [attempted, setAttempted] = useState(false);
  const panelRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelId = useId();
  const inputId = useId();
  const helpId = useId();

  const query = value.trim().toLowerCase();
  const match = VERIFIED_RAISES.find(({ name, symbol }) => name.toLowerCase() === query || symbol?.toLowerCase() === query);
  const result = checkLauncherInput(match?.address ?? value);

  useLayoutEffect(() => {
    panelRef.current?.close();
  }, [pathname]);

  const openSearch = useCallback(() => {
    if (panelRef.current?.open) return;
    onOpen();
    setValue("");
    setAttempted(false);
    setOpen(true);
    panelRef.current?.showModal();
    inputRef.current?.focus();
  }, [onOpen]);

  useEffect(() => {
    const onKeyDown = (ev: globalThis.KeyboardEvent) => {
      if (!panelRef.current?.open && document.querySelector("dialog[open]")) return;
      const mod = ev.metaKey || ev.ctrlKey;
      if (mod && ev.key.toLowerCase() === "k") {
        ev.preventDefault();
        if (panelRef.current?.open) panelRef.current.close();
        else openSearch();
        return;
      }
      if (ev.key === "/" && !mod && !ev.altKey && !isTypingTarget(ev.target)) {
        ev.preventDefault();
        openSearch();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [openSearch]);

  const handleKeyDown = (ev: KeyboardEvent<HTMLDialogElement>) => {
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
    const items = Array.from(ev.currentTarget.querySelectorAll<HTMLElement>("input, a"));
    const index = items.indexOf(ev.target as HTMLElement);
    if (index < 0) return;
    ev.preventDefault();
    items[(index + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
  };

  const handleSubmit = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setAttempted(true);
    if (result.status === "valid") {
      panelRef.current?.close();
      navigate(`/raise/${result.address}`);
    } else {
      inputRef.current?.focus();
    }
  };

  const typedEnough = value.trim().length >= 42;
  let message = "";
  let tone: "hint" | "ok" | "error" = "hint";
  if (result.status === "valid") {
    message = `Open ${match?.name ?? shortHex(result.address)} on BSC Testnet.`;
    tone = "ok";
  } else if (result.status === "invalid" && (attempted || typedEnough)) {
    message = result.reason;
    tone = "error";
  } else if (result.status === "empty" && attempted) {
    message = "Enter a launcher address to continue.";
    tone = "error";
  }

  return (
    <div className="nav-search">
      <button
        type="button"
        className="btn btn--ghost btn--sm nav-search-trigger"
        aria-expanded={open}
        aria-controls={panelId}
        aria-haspopup="dialog"
        aria-keyshortcuts="/ Control+K Meta+K"
        aria-label="Find a raise"
        onClick={openSearch}
      >
        <Search size={16} aria-hidden="true" />
        <span className="nav-search-label">Find a raise</span>
        <kbd className="nav-search-kbd" aria-hidden="true">
          /
        </kbd>
      </button>

      {createPortal(<dialog
        id={panelId}
        ref={panelRef}
        className="search-panel"
        aria-label="Find a raise"
        onKeyDown={handleKeyDown}
        onClose={(event) => setOpen(event.currentTarget.open)}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const box = event.currentTarget.getBoundingClientRect();
          if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) {
            event.currentTarget.close();
          }
        }}
      >
        <div className="row-between">
          <h2>Find a raise</h2>
          <button type="button" className="btn btn--ghost" aria-label="Close search" onClick={() => panelRef.current?.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <form role="search" onSubmit={handleSubmit} noValidate>
          <label htmlFor={inputId} className="visually-hidden">
            Launcher address
          </label>
          <div className="search-panel__row">
            <input
              id={inputId}
              ref={inputRef}
              type="text"
              className="input num"
              placeholder="Address, link or CRFIVE"
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                setAttempted(false);
              }}
              aria-invalid={tone === "error"}
              aria-describedby={helpId}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              enterKeyHint="go"
            />
            <HintButton type="submit" className="btn btn--primary btn--sm" reason={!query && "Enter a launcher address or paste a BscScan link."}>
              Open <ArrowRight size={16} aria-hidden="true" />
            </HintButton>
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
          <p className="label-txt">Verified on BSC Testnet</p>
          <ul>
            {VERIFIED_RAISES.map((raise) => (
              <li key={raise.address}>
                <Link to={`/raise/${raise.address}`} className="search-panel__item" onClick={() => panelRef.current?.close()}>
                  <span>{raise.name}<span className="num meta-txt">{shortHex(raise.address)}</span></span>
                  <span className="search-result-state">
                    {raise.outcome === "Launched" ? <Rocket size={14} aria-hidden="true" /> : <RotateCcw size={14} aria-hidden="true" />}
                    {raise.outcome}
                  </span>
                  <ArrowRight size={16} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </dialog>, document.body)}
    </div>
  );
}
