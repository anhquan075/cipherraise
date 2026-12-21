import { bytesToHex, hexToBytes, keccak256, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

/**
 * Pure-BigInt ERC-5564 secp256k1 stealth address helper + WebCrypto PBKDF2/AES-GCM keystore.
 * Zero extra npm dependencies; cross-verified against `viem/accounts` `privateKeyToAccount`.
 *
 * Security boundary:
 * - Never stores raw stealth spend keys in plaintext `localStorage` or IndexedDB.
 * - Exported keystores are encrypted with PBKDF2-SHA256 (100,000 iterations) + AES-256-GCM.
 * - On-chain `Claimed(contributor, recipient)` still links `contributor` and `recipient` publicly;
 *   stealth addresses prevent reusing your main wallet for post-claim trading/holdings.
 */

// secp256k1 domain parameters
const P = 0xfffffffffffffffffffffffffffffffffffffffffffffffffffffffefffffc2fn;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const GX = 0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n;
const GY = 0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n;

type Point = { x: bigint; y: bigint } | null;

function mod(a: bigint, m = P): bigint {
  const r = a % m;
  return r >= 0n ? r : r + m;
}

function modInv(a: bigint, m = P): bigint {
  let t = 0n;
  let newT = 1n;
  let r = m;
  let newR = mod(a, m);
  while (newR !== 0n) {
    const q = r / newR;
    [t, newT] = [newT, t - q * newT];
    [r, newR] = [newR, r - q * newR];
  }
  if (r > 1n) throw new Error("Scalar is not invertible");
  return t < 0n ? t + m : t;
}

function pointAdd(a: Point, b: Point): Point {
  if (!a) return b;
  if (!b) return a;
  if (a.x === b.x) {
    if (mod(a.y + b.y) === 0n) return null;
    const lam = mod((3n * a.x * a.x) * modInv(2n * a.y));
    const x = mod(lam * lam - 2n * a.x);
    return { x, y: mod(lam * (a.x - x) - a.y) };
  }
  const lam = mod((b.y - a.y) * modInv(b.x - a.x));
  const x = mod(lam * lam - a.x - b.x);
  return { x, y: mod(lam * (a.x - x) - a.y) };
}

function pointMul(k: bigint, pt: Point): Point {
  let scalar = mod(k, N);
  let res: Point = null;
  let addend: Point = pt;
  while (scalar > 0n) {
    if (scalar & 1n) res = pointAdd(res, addend);
    addend = pointAdd(addend, addend);
    scalar >>= 1n;
  }
  return res;
}

function toScalarHex(k: bigint): Hex {
  const s = mod(k, N);
  if (s === 0n) throw new Error("Derived zero scalar");
  return `0x${s.toString(16).padStart(64, "0")}` as Hex;
}

function compressPoint(pt: NonNullable<Point>): Hex {
  const prefix = (pt.y & 1n) === 0n ? "02" : "03";
  return `0x${prefix}${pt.x.toString(16).padStart(64, "0")}` as Hex;
}

function uncompressPoint(hex: Hex): NonNullable<Point> {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  if (clean.length === 130 && clean.startsWith("04")) {
    return { x: BigInt(`0x${clean.slice(2, 66)}`), y: BigInt(`0x${clean.slice(66, 130)}`) };
  }
  if (clean.length === 66 && (clean.startsWith("02") || clean.startsWith("03"))) {
    const x = BigInt(`0x${clean.slice(2)}`);
    const y2 = mod(x * x * x + 7n);
    // secp256k1 p % 4 == 3 => sqrt(a) = a^((p+1)/4) mod p
    let y = modPow(y2, (P + 1n) / 4n, P);
    const isOdd = clean.startsWith("03");
    if ((y & 1n) === 1n !== isOdd) y = P - y;
    return { x, y };
  }
  throw new Error("Invalid secp256k1 public key");
}

function modPow(base: bigint, exp: bigint, m: bigint): bigint {
  let result = 1n;
  let b = mod(base, m);
  let e = exp;
  while (e > 0n) {
    if (e & 1n) result = (result * b) % m;
    b = (b * b) % m;
    e >>= 1n;
  }
  return result;
}

function randomScalar(): bigint {
  const buf = new Uint8Array(32);
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    const k = BigInt(bytesToHex(buf));
    if (k > 0n && k < N) return k;
  }
}

function pointToAddress(pt: NonNullable<Point>): Address {
  const xHex = pt.x.toString(16).padStart(64, "0");
  const yHex = pt.y.toString(16).padStart(64, "0");
  const hash = keccak256(`0x${xHex}${yHex}` as Hex);
  return privateKeyToAddressCheck(`0x${hash.slice(26)}` as Address);
}

function privateKeyToAddressCheck(addr: Address): Address {
  // Use viem checksum formatting implicitly via getAddress when displaying; lowercase valid Address here.
  return addr.toLowerCase() as Address;
}

function sharedSecretTweak(sharedPoint: NonNullable<Point>): { tweak: bigint; viewTag: number } {
  const digest = keccak256(compressPoint(sharedPoint));
  const tweak = mod(BigInt(digest), N);
  if (tweak === 0n) throw new Error("Degenerate shared secret tweak");
  const viewTag = Number.parseInt(digest.slice(2, 4), 16);
  return { tweak, viewTag };
}

export interface StealthMetaKeys {
  spendPrivKey: Hex;
  viewPrivKey: Hex;
  spendPubKey: Hex;
  viewPubKey: Hex;
  /** ERC-5564 style URI fragment: `st:eth:0x<spendPub><viewPub>` (compressed). */
  metaAddress: string;
}

export interface DerivedStealthRecipient {
  stealthAddress: Address;
  ephemeralPubKey: Hex;
  viewTag: number;
  stealthPrivKey: Hex;
}

export function generateStealthMetaKeys(): StealthMetaKeys {
  const spend = randomScalar();
  const view = randomScalar();
  const G = { x: GX, y: GY };
  const spendPt = pointMul(spend, G)!;
  const viewPt = pointMul(view, G)!;
  const spendPubKey = compressPoint(spendPt);
  const viewPubKey = compressPoint(viewPt);
  return {
    spendPrivKey: toScalarHex(spend),
    viewPrivKey: toScalarHex(view),
    spendPubKey,
    viewPubKey,
    metaAddress: `st:eth:${spendPubKey}${viewPubKey.slice(2)}`,
  };
}

export function deriveStealthAddress(keys: Pick<StealthMetaKeys, "spendPubKey" | "viewPubKey" | "spendPrivKey">): DerivedStealthRecipient {
  const r = randomScalar();
  const G = { x: GX, y: GY };
  const ephPt = pointMul(r, G)!;
  const viewPt = uncompressPoint(keys.viewPubKey);
  const spendPt = uncompressPoint(keys.spendPubKey);
  const shared = pointMul(r, viewPt)!;
  const { tweak, viewTag } = sharedSecretTweak(shared);
  const stealthPt = pointAdd(spendPt, pointMul(tweak, G))!;
  const stealthAddress = pointToAddress(stealthPt);
  const stealthPrivKey = toScalarHex(mod(BigInt(keys.spendPrivKey) + tweak, N));
  return {
    stealthAddress,
    ephemeralPubKey: compressPoint(ephPt),
    viewTag,
    stealthPrivKey,
  };
}

export function scanAndRecoverStealthKey(params: {
  ephemeralPubKey: Hex;
  viewTag: number;
  stealthAddress: Address;
  viewPrivKey: Hex;
  spendPrivKey: Hex;
}): Hex | null {
  const ephPt = uncompressPoint(params.ephemeralPubKey);
  const shared = pointMul(BigInt(params.viewPrivKey), ephPt)!;
  const { tweak, viewTag } = sharedSecretTweak(shared);
  if (viewTag !== params.viewTag) return null;
  const stealthPrivKey = toScalarHex(mod(BigInt(params.spendPrivKey) + tweak, N));
  const derived = privateKeyToAccount(stealthPrivKey).address.toLowerCase();
  if (derived !== params.stealthAddress.toLowerCase()) return null;
  return stealthPrivKey;
}

// --- WebCrypto PBKDF2-SHA256 + AES-256-GCM encrypted keystore JSON ---

export interface EncryptedStealthKeystore {
  version: 1;
  cipher: "AES-256-GCM";
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: Hex;
  iv: Hex;
  ciphertext: Hex;
  stealthAddress: Address;
  ephemeralPubKey: Hex;
  viewTag: number;
  createdAt: string;
}

const KDF_ITERATIONS = 100_000;

async function deriveAesKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await globalThis.crypto.subtle.importKey("raw", enc.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return globalThis.crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: salt as BufferSource, iterations: KDF_ITERATIONS, hash: "SHA-256" },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export async function encryptStealthKeystore(
  derived: DerivedStealthRecipient,
  passphrase: string,
): Promise<EncryptedStealthKeystore> {
  if (passphrase.trim().length < 8) {
    throw new Error("Use a passphrase of at least 8 characters to encrypt the stealth keystore.");
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt);
  const payload = new TextEncoder().encode(
    JSON.stringify({
      stealthAddress: derived.stealthAddress,
      stealthPrivKey: derived.stealthPrivKey,
      ephemeralPubKey: derived.ephemeralPubKey,
      viewTag: derived.viewTag,
    }),
  );
  const ct = await globalThis.crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, payload);
  return {
    version: 1,
    cipher: "AES-256-GCM",
    kdf: "PBKDF2-SHA256",
    iterations: KDF_ITERATIONS,
    salt: bytesToHex(salt),
    iv: bytesToHex(iv),
    ciphertext: bytesToHex(new Uint8Array(ct)),
    stealthAddress: privateKeyToAccount(derived.stealthPrivKey).address,
    ephemeralPubKey: derived.ephemeralPubKey,
    viewTag: derived.viewTag,
    createdAt: new Date().toISOString(),
  };
}

export async function decryptStealthKeystore(
  keystore: EncryptedStealthKeystore,
  passphrase: string,
): Promise<{ stealthAddress: Address; stealthPrivKey: Hex; ephemeralPubKey: Hex; viewTag: number }> {
  const key = await deriveAesKey(passphrase, hexToBytes(keystore.salt));
  const plain = await globalThis.crypto.subtle.decrypt(
    { name: "AES-GCM", iv: hexToBytes(keystore.iv) as BufferSource },
    key,
    hexToBytes(keystore.ciphertext) as BufferSource,
  );
  const parsed = JSON.parse(new TextDecoder().decode(plain)) as {
    stealthAddress: Address;
    stealthPrivKey: Hex;
    ephemeralPubKey: Hex;
    viewTag: number;
  };
  const checkAddr = privateKeyToAccount(parsed.stealthPrivKey).address.toLowerCase();
  if (checkAddr !== keystore.stealthAddress.toLowerCase()) {
    throw new Error("Keystore address does not match decrypted private key.");
  }
  return { ...parsed, stealthAddress: privateKeyToAccount(parsed.stealthPrivKey).address };
}
