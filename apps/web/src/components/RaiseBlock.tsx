import type { ReactNode } from "react";

/** A section of the raise page: a small title over its content. A card by default; `plain` drops the surface. */
export function RaiseBlock({
  title,
  plain = false,
  wide = false,
  children,
}: {
  title: string;
  plain?: boolean;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section className="raise-card" data-plain={plain || undefined} data-wide={wide || undefined}>
      <h2 className="raise-card__title">{title}</h2>
      <div className="raise-card__body">{children}</div>
    </section>
  );
}
