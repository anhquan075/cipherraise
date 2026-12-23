// Who may call the keeper: the database schedule, and nobody else. Returns the HTTP status of a refusal, or null.
// The schedule signs the current time with a secret that stays in the vault, so nothing it sends is worth stealing for
// longer than two minutes. No answer carries an Access-Control-Allow-* header, so no website can read one.
const HEX_32_BYTES = /^[0-9a-f]{64}$/;
const SECRET_TTL_MS = 300_000;
const MAX_AGE_S = 120;
const MAX_CLOCK_SKEW_S = 30;

async function signatureMatches(secret: string, time: string, signature: string) {
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", text.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  const bytes = Uint8Array.from(signature.match(/../g)!, (byte) => parseInt(byte, 16));
  // verify() compares in constant time.
  return crypto.subtle.verify("HMAC", key, bytes, text.encode(time));
}

export function createGuard(io: { loadSecret: () => Promise<string | undefined>; now: () => number }) {
  let cached: { value: string; at: number } | undefined;
  return async (req: Request): Promise<401 | 403 | 405 | null> => {
    // Browsers add these headers and page scripts cannot remove them. The schedule never sends them.
    if (req.headers.has("origin") || req.headers.has("sec-fetch-site")) return 403;
    if (req.method !== "GET" && req.method !== "POST") return 405;
    const time = req.headers.get("x-keeper-time") ?? "";
    const signature = req.headers.get("x-keeper-signature") ?? "";
    const age = Math.floor(io.now() / 1000) - Number(time);
    if (!/^\d{10}$/.test(time) || age > MAX_AGE_S || age < -MAX_CLOCK_SKEW_S || !HEX_32_BYTES.test(signature)) return 401;
    if (!cached || io.now() - cached.at > SECRET_TTL_MS) cached = { value: (await io.loadSecret()) ?? "", at: io.now() };
    return HEX_32_BYTES.test(cached.value) && (await signatureMatches(cached.value, time, signature)) ? null : 401;
  };
}
