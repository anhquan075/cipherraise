/**
 * A small tokenizer for the one-line calls shown in the design comparison, such as
 * `cUSD.confidentialTransferAndCall(launcher, euint64_handle, zkProof)` or `claim() -> IERC20.transfer(user, 3e18)`.
 * It is not a Solidity parser: it only sorts a line into the kinds the page colours differently, and joining the
 * token texts always gives the source back unchanged.
 */

export type CallTokenKind =
  | "contract" // a contract or library named before a dot: cUSD, IERC20
  | "fn" // a name followed by ( or {: the function being called
  | "param" // a name inside the brackets: an argument or an option key
  | "number" // a number, a unit such as ether, or a literal such as false
  | "op" // the -> arrow between two calls
  | "punct" // brackets, commas, dots and anything else
  | "prose" // plain words outside any brackets: the explanation around a call
  | "space";

export interface CallToken {
  kind: CallTokenKind;
  text: string;
}

const IDENT = /^[A-Za-z_$][\w$]*/;
const NUMBER = /^\d[\d_.]*(?:e\d+)?/;
const SPACE = /^\s+/;
const UNITS = new Set(["wei", "gwei", "ether"]);
const LITERALS = new Set(["true", "false", "zero", "null"]);

export function tokenizeCall(source: string): CallToken[] {
  const tokens: CallToken[] = [];
  let depth = 0;
  let i = 0;

  const push = (kind: CallTokenKind, text: string) => {
    tokens.push({ kind, text });
    i += text.length;
  };
  const solid = () => tokens.filter((t) => t.kind !== "space");

  while (i < source.length) {
    const rest = source.slice(i);
    const space = SPACE.exec(rest);
    if (space) {
      push("space", space[0]);
      continue;
    }
    if (rest.startsWith("->")) {
      push("op", "->");
      continue;
    }
    if (rest.startsWith("...")) {
      push("punct", "...");
      continue;
    }
    const ch = rest[0];
    if (ch === "(" || ch === "{") {
      depth += 1;
      push("punct", ch);
      continue;
    }
    if (ch === ")" || ch === "}") {
      depth = Math.max(0, depth - 1);
      push("punct", ch);
      continue;
    }
    const number = NUMBER.exec(rest);
    if (number) {
      push("number", number[0]);
      continue;
    }
    const ident = IDENT.exec(rest);
    if (ident) {
      const word = ident[0];
      const after = rest.slice(word.length);
      const [previous, beforePrevious] = solid().slice(-2).reverse();
      // A bare name is still a function when it is a member of a contract (CrowdVault.claim) or an alternative
      // listed after one (claimTo / claimToWithSig).
      const member = previous?.text === "." && beforePrevious?.kind === "contract";
      const alternative = previous?.text === "/" && beforePrevious?.kind === "fn";
      if (/^[({]/.test(after) || member || alternative) push("fn", word);
      else if (/^\.[A-Za-z_$]/.test(after)) push("contract", word);
      else if (previous?.kind === "number" && UNITS.has(word)) push("number", word);
      else if (depth > 0 && LITERALS.has(word)) push("number", word);
      else if (depth > 0) push("param", word);
      else push("prose", word);
      continue;
    }
    push("punct", ch);
  }
  return tokens;
}

/** True when the line contains a function call, as opposed to a sentence saying there is none. */
export function hasCall(tokens: CallToken[]): boolean {
  return tokens.some((t) => t.kind === "fn");
}
