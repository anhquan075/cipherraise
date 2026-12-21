import { ArrowRight, type LucideIcon } from "lucide-react";

type Stage = [LucideIcon, string, string];

export function AssetPath({ label, stages }: { label: string; stages: Stage[] }) {
  return (
    <ol className="asset-path" aria-label={label}>
      {stages.map(([Icon, title, detail], i) => (
        <li key={title}>
          {i > 0 && <ArrowRight className="asset-path__arrow" size={16} aria-hidden="true" />}
          <Icon size={21} aria-hidden="true" />
          <span>{title}<small>{detail}</small></span>
        </li>
      ))}
    </ol>
  );
}
