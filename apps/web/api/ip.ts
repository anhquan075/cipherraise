// Minimal Vercel serverless IP echo endpoint for the Nym 4-part Routing Report.
// Excluded from the SPA catch-all rewrite in vercel.json.
export default function handler(
  req: { headers: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } },
  res: { setHeader(k: string, v: string): void; status(code: number): { json(body: unknown): void } },
) {
  const fwd = req.headers["x-forwarded-for"];
  const raw = Array.isArray(fwd) ? fwd[0] : fwd?.split(",")[0]?.trim();
  const ip = raw || req.socket?.remoteAddress || "unknown";
  res.setHeader("cache-control", "no-store");
  res.status(200).json({ ip });
}
