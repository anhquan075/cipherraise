import { Fragment, type ReactNode } from "react";
import { Lock, LockOpen, Send } from "lucide-react";
import { FLOW_NODES, type NodeKey } from "../lib/sandbox-flow-nodes";

/** Words that name a box in the diagram, so the sentence points at what the eye sees there. */
const ENTITIES: { pattern: string; key: NodeKey | "relayer" }[] = [
  { pattern: "Alice", key: "alice" },
  { pattern: "Bob", key: "bob" },
  { pattern: "launcher", key: "launcher" },
  { pattern: "cUSD", key: "cusd" },
  { pattern: "cTOKEN", key: "ctoken" },
  { pattern: "Zama", key: "kms" },
  { pattern: "Flap", key: "portal" },
  { pattern: "vault", key: "vault" },
  { pattern: "pool", key: "pool" },
  { pattern: "relayer", key: "relayer" },
];

const LOCKED = "encrypted|locked|hidden|hides|secret";
const OPEN = "public|publicly|plain|decrypts|decryptable|opens|opened";
const NUMBER = "\\d[\\d,.]*%?";

const TOKEN = new RegExp(
  `(?<entity>\\b(?:${ENTITIES.map((e) => e.pattern).join("|")})(?:'s)?\\b)|(?<locked>\\b(?:${LOCKED})\\b)|(?<open>\\b(?:${OPEN})\\b)|(?<num>\\b${NUMBER})`,
  "gi",
);

function entityKey(word: string): NodeKey | "relayer" | null {
  const bare = word.replace(/'s$/i, "").toLowerCase();
  return ENTITIES.find((e) => e.pattern.toLowerCase() === bare)?.key ?? null;
}

/**
 * Plain copy with the parts that matter picked out: boxes by their icon, locked and open words by a lock, numbers in
 * the accent colour. The text itself is unchanged, so it reads the same without the styling.
 */
export function RichText({ children }: { children: string }) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const m of children.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) out.push(children.slice(last, at));
    const word = m[0];
    const g = m.groups ?? {};
    if (g.entity) {
      const key = entityKey(word);
      const Icon = key === "relayer" ? Send : key ? FLOW_NODES[key].icon : null;
      out.push(
        <span key={at} className="hl hl--entity">
          {Icon && <Icon size={13} aria-hidden="true" />}
          {word}
        </span>,
      );
    } else if (g.locked) {
      out.push(
        <span key={at} className="hl hl--locked">
          <Lock size={12} aria-hidden="true" />
          {word}
        </span>,
      );
    } else if (g.open) {
      out.push(
        <span key={at} className="hl hl--open">
          <LockOpen size={12} aria-hidden="true" />
          {word}
        </span>,
      );
    } else {
      out.push(
        <span key={at} className="hl hl--num num">
          {word}
        </span>,
      );
    }
    last = at + word.length;
  }
  if (last < children.length) out.push(<Fragment key="tail">{children.slice(last)}</Fragment>);
  return <>{out}</>;
}

/** A function signature with its name picked out from its arguments. */
export function FnSignature({ fn }: { fn: string }) {
  const open = fn.indexOf("(");
  if (open < 0) return <code className="fn-sig num">{fn}</code>;
  return (
    <code className="fn-sig num">
      <span className="fn-sig__name">{fn.slice(0, open)}</span>
      <span className="fn-sig__punct">(</span>
      <span className="fn-sig__args">{fn.slice(open + 1, fn.lastIndexOf(")"))}</span>
      <span className="fn-sig__punct">)</span>
    </code>
  );
}
