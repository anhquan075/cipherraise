import type { ReactNode } from "react";
import { Link } from "react-router-dom";

export * from "@flapsdk/vault-runtime/ui";

/**
 * Flap's own version first warns that the visitor is leaving Flap for someone else's site. Here they are already on
 * that site, so it is a plain link. Everything else comes from Flap's toolkit unchanged.
 */
export function ExternalLink({ url, children }: { url: string; locale?: string; children: ReactNode }) {
  return <Link to={new URL(url).pathname} className="underline underline-offset-4">{children}</Link>;
}
