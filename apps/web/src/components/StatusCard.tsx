import type { ReactNode } from "react";

/** A bordered card with a header and, below it, one or more sections, each a titled list. */
export function StatusCard({
  title,
  meta,
  children,
  testId,
  label,
}: {
  title: ReactNode;
  meta?: ReactNode;
  children: ReactNode;
  testId?: string;
  label?: string;
}) {
  return (
    <section className="status-card" data-testid={testId} aria-label={label}>
      <header className="status-card__head">
        <h3 className="status-card__title">{title}</h3>
        {meta && <span className="status-card__meta meta-txt">{meta}</span>}
      </header>
      {children}
    </section>
  );
}

/** A titled group inside a status card. */
export function StatusSection({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <div className="status-section">
      {title && <h4 className="status-section__title">{title}</h4>}
      {children}
    </div>
  );
}

export type RowState = "done" | "now" | "next";
