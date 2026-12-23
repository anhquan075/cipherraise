// Who may call the keeper: the database schedule, and nobody else. Returns the HTTP status of a refusal, or null.
// No answer carries an Access-Control-Allow-* header, so no website can read one.
const SECRET_FORMAT = /^[0-9a-f]{64}$/;
const SECRET_TTL_MS = 300_000;

/** Compares every character, so the time taken does not tell a caller how much of a guess was right. */
function sameSecret(a: string, b: string) {
  let difference = a.length ^ b.length;
  for (let i = 0; i < a.length; i++) difference |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return difference === 0;
}

export function createGuard(io: { loadSecret: () => Promise<string | undefined>; now: () => number }) {
  let cached: { value: string; at: number } | undefined;
  return async (req: Request): Promise<401 | 403 | 405 | null> => {
    // Browsers add these headers and page scripts cannot remove them. The schedule never sends them.
    if (req.headers.has("origin") || req.headers.has("sec-fetch-site")) return 403;
    if (req.method !== "GET" && req.method !== "POST") return 405;
    const given = req.headers.get("x-keeper-secret") ?? "";
    if (!SECRET_FORMAT.test(given)) return 401;
    if (!cached || io.now() - cached.at > SECRET_TTL_MS) cached = { value: (await io.loadSecret()) ?? "", at: io.now() };
    return SECRET_FORMAT.test(cached.value) && sameSecret(given, cached.value) ? null : 401;
  };
}
