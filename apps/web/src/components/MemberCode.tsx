import { useRef, useState, type ChangeEvent } from "react";
import { Check, Copy, Download, KeyRound, Upload } from "lucide-react";
import { asMember, readMember, saveMember, type Member } from "../lib/member-list";
import { Hint } from "./HintButton";

export function CopyButton({ text, label, primary = false }: { text: string; label: string; primary?: boolean }) {
  const [state, setState] = useState<"" | "done" | "failed">("");
  const copy = async () => {
    setState(await navigator.clipboard.writeText(text).then(() => "done" as const, () => "failed" as const));
    window.setTimeout(() => setState(""), 2_000);
  };
  return (
    <button type="button" className={`btn btn--${primary ? "primary" : "secondary"} btn--sm`} onClick={copy}>
      {state === "done" ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
      {state === "done" ? "Copied" : state === "failed" ? "Copy failed" : label}
    </button>
  );
}

/** The member this browser keeps, shared by the page that makes the code and the raises that ask for it. */
export function useMember() {
  const [member, setMember] = useState(() => readMember(localStorageOrNothing()));
  const keep = (next: Member) => {
    saveMember(localStorageOrNothing(), next);
    setMember(next);
  };
  return { member, keep };
}

/** Reading `localStorage` itself throws when a browser blocks it. */
export function localStorageOrNothing(): Pick<Storage, "getItem" | "setItem"> {
  try {
    return window.localStorage;
  } catch {
    return { getItem: () => null, setItem() { throw new Error("blocked"); } };
  }
}

/** Reads a backup file. The file stays in this browser. */
export function RestoreMember({ onMember }: { onMember: (member: Member) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const read = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      const saved = asMember(JSON.parse(await file.text()));
      const { newMember } = await import("../lib/private-whitelist");
      if (!saved || newMember(saved.secret).code !== saved.code) throw new Error();
      onMember(saved);
      setError("");
    } catch (err) {
      setError(err instanceof Error && err.message.startsWith("This browser") ? err.message : "This file is not a member backup.");
    }
  };
  return (
    <>
      <button type="button" className="btn btn--secondary btn--sm" onClick={() => input.current?.click()}>
        <Upload size={14} aria-hidden="true" /> Use a backup
      </button>
      <input ref={input} type="file" accept="application/json,.json" aria-label="Member backup file" hidden onChange={read} />
      {error && <p className="err-txt meta-txt" role="alert">{error}</p>}
    </>
  );
}

/** Makes a member's secret in this browser and shows only the code made from it. */
export function MemberCode() {
  const { member, keep } = useMember();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const make = async () => {
    setBusy(true);
    setError("");
    try {
      const { newMember } = await import("../lib/private-whitelist");
      keep(newMember());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not make a code. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const backup = () => {
    const url = URL.createObjectURL(new Blob([`${JSON.stringify(member, null, 2)}\n`], { type: "application/json" }));
    const link = Object.assign(document.createElement("a"), { href: url, download: "cipherraise-member.private.json" });
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };

  if (!member) {
    return (
      <div className="stack-sm">
        <div className="row-wrap">
          <button type="button" className="btn btn--primary" disabled={busy} onClick={make}>
            <KeyRound size={16} aria-hidden="true" /> {busy ? "Making your code" : "Make my code"}
          </button>
          <RestoreMember onMember={keep} />
        </div>
        {error && <p className="err-txt" role="alert">{error}</p>}
      </div>
    );
  }
  return (
    <div className="stack-sm">
      <div className="stack-xs">
        <span className="label-txt">Your code</span>
        <p className="num member-code" data-testid="member-code">{member.code}</p>
      </div>
      <div className="row-wrap">
        <CopyButton text={member.code} label="Copy my code" primary />
        <button type="button" className="btn btn--secondary btn--sm" onClick={backup}>
          <Download size={14} aria-hidden="true" /> Save a backup
        </button>
      </div>
      <p className="meta-txt with-hint">
        Keep the backup to yourself.
        <Hint label="About the backup">
          It holds the secret behind your code, which otherwise exists only in this browser. Whoever has it can take your place, and nobody can
          replace it if you lose it.
        </Hint>
      </p>
    </div>
  );
}
