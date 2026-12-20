import type { ReactNode } from "react";
import { Lock, LockOpen } from "lucide-react";

/** A section of the raise page: a small title over its content. A card by default; `plain` drops the surface. */
export function RaiseBlock({
  id,
  title,
  plain = false,
  wide = false,
  privacy,
  children,
}: {
  id?: string;
  title: string;
  plain?: boolean;
  wide?: boolean;
  /** Whether the figures in this block are locked or readable by anyone, shown as a chip beside the title. */
  privacy?: "locked" | "public";
  children: ReactNode;
}) {
  return (
    <section className="raise-card" id={id} tabIndex={id ? -1 : undefined} data-plain={plain || undefined} data-wide={wide || undefined}>
      <h2 className="raise-card__title">
        {title}
        {privacy && (
          <span className="privacy-chip" data-access={privacy}>
            {privacy === "locked" ? <Lock size={12} aria-hidden="true" /> : <LockOpen size={12} aria-hidden="true" />}
            {privacy === "locked" ? "Locked" : "Public"}
          </span>
        )}
      </h2>
      <div className="raise-card__body">{children}</div>
    </section>
  );
}
