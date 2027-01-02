import type { Address } from "viem";
import record from "../data/whitelist.json" with { type: "json" };

/**
 * Raises with a private list (docs/private-whitelist.md): the deployed contracts, the list of codes and what the browser
 * keeps. The chain stores only the fingerprint of a list. The zero-knowledge part is in private-whitelist.ts.
 */
export const LIST_FACTORY_ADDRESS = record.launcherFactory as Address;
export const WHITELIST_ADDRESS = record.privateWhitelist as Address;
/** The block the factory was deployed at, where a search for its raises starts. */
export const LIST_FACTORY_BLOCK = record.blockNumber;

export interface Member {
  /** Whoever holds it can take this member's place. It never leaves the browser. */
  secret: string;
  /** What the creator puts on the list. */
  code: string;
}

/** Codes are numbers below the order of the field the proofs work in. */
const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
const MOST_MEMBERS = 2 ** 16;

export const parseCodes = (text: string) => text.split(/[\s,;]+/).filter(Boolean);

/** Why these codes cannot be a list, or null. */
export function codesProblem(codes: string[]): string | null {
  const wrong = codes.find((code) => !/^[1-9]\d{0,77}$/.test(code) || BigInt(code) >= FIELD);
  if (wrong !== undefined) return `"${wrong.slice(0, 20)}" is not a member code.`;
  if (new Set(codes).size !== codes.length) return "A code is in the list twice. Each member needs their own.";
  if (codes.length < 2) return "A list needs at least two members. With one, everybody knows who joined.";
  if (codes.length > MOST_MEMBERS) return `A list can have ${MOST_MEMBERS.toLocaleString("en-US")} members at most.`;
  return null;
}

const MARK = "#list=";
/** 32 bytes as base64url. */
const PACKED = 43;

const pack = (code: string) => {
  const hex = BigInt(code).toString(16).padStart(64, "0");
  return btoa(String.fromCharCode(...hex.match(/../g)!.map((byte) => parseInt(byte, 16))))
    .replaceAll("+", "-").replaceAll("/", "_").replace("=", "");
};
const unpack = (text: string) => {
  const bytes = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
  return BigInt(`0x${Array.from(bytes, (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("")}`).toString();
};

/** The list sits behind the #, which a browser does not send to any server. */
export const listLink = (origin: string, raise: string, codes: string[]) => `${origin}/raise/${raise}${MARK}${codes.map(pack).join("")}`;

/** The codes in a member link, or none when the part behind the # is something else. */
export function codesFromHash(hash: string): string[] {
  const packed = hash.startsWith(MARK) ? hash.slice(MARK.length) : "";
  if (!packed || packed.length % PACKED !== 0 || !/^[\w-]+$/.test(packed)) return [];
  return packed.match(new RegExp(`.{${PACKED}}`, "g"))!.map(unpack);
}

type Store = Pick<Storage, "getItem" | "setItem">;
const MEMBER = "cipherraise.member";
const listKey = (raise: string) => `cipherraise.list:${raise}`.toLowerCase();

function read(storage: Store, key: string): unknown {
  try {
    return JSON.parse(storage.getItem(key) ?? "null");
  } catch {
    return null;
  }
}

/** A member from a backup file or from this browser. */
export function asMember(value: unknown): Member | null {
  const { secret, code } = (value ?? {}) as Partial<Member>;
  return typeof secret === "string" && secret && typeof code === "string" && /^\d+$/.test(code) ? { secret, code } : null;
}

export const readMember = (storage: Store) => asMember(read(storage, MEMBER));

export function saveMember(storage: Store, member: Member) {
  try {
    storage.setItem(MEMBER, JSON.stringify(member));
  } catch {
    throw new Error("This browser blocks storage, so it cannot keep a member code.");
  }
}

export function readCodes(storage: Store, raise: string): string[] {
  const codes = read(storage, listKey(raise));
  return Array.isArray(codes) && codes.every((code) => typeof code === "string") ? codes : [];
}

/** The list is not secret from members. A browser that keeps nothing asks for the link again. */
export function saveCodes(storage: Store, raise: string, codes: string[]) {
  try {
    storage.setItem(listKey(raise), JSON.stringify(codes));
  } catch { /* This page only. */ }
}
