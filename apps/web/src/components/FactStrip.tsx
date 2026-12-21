import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function FactStrip({ label, items }: {
  label: string;
  items: [LucideIcon, ReactNode][];
}) {
  return (
    <ul className="fact-strip" aria-label={label}>
      {items.map(([Icon, text], i) => (
        <li key={i}><Icon size={16} aria-hidden="true" />{text}</li>
      ))}
    </ul>
  );
}
