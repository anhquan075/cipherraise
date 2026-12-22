import { useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { MotionCollapse } from "./MotionSwap";

/** A list of short lines. Each opens to its explanation, one at a time. `first` holds a long list back behind a button. */
export function Ledger({ items, testId, first = items.length }: {
  items: readonly { title: string; body: ReactNode; tag?: string; kind?: string }[];
  testId?: string;
  first?: number;
}) {
  const [expanded, setExpanded] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  const list = (
    <ul className="ledger-list" data-testid={testId}>
      {items.slice(0, all ? undefined : first).map((item, i) => (
        <li key={item.title}>
          <button type="button" aria-expanded={expanded === i} onClick={() => setExpanded(i === expanded ? null : i)}>
            {item.tag && <span className="vis-tag" data-kind={item.kind}>{item.tag}</span>}
            <span>{item.title}</span>
            <ChevronDown size={18} aria-hidden="true" />
          </button>
          <MotionCollapse open={expanded === i}>
            <div className="ledger-entry">{item.body}</div>
          </MotionCollapse>
        </li>
      ))}
    </ul>
  );
  if (first >= items.length) return list;
  return (
    <div className="stack-md">
      {list}
      <button type="button" className="btn btn--secondary btn--sm show-all" aria-expanded={all} onClick={() => setAll(!all)}>
        {all ? "Show fewer" : `Show all ${items.length}`}
      </button>
    </div>
  );
}
