import { CalendarClock, Eye } from "lucide-react";
import { formatDuration } from "../lib/raise-form-validation";
import { FactStrip } from "./FactStrip";

export function TokenSplit({ bps, seconds }: { bps: number; seconds: number }) {
  return (
    <div className="pool-split stack-xs" aria-live="polite" data-testid="creator-share-disclosure">
      <div className="row-between">
        <span>Contributors · {(10000 - bps) / 100}%</span>
        <span>Creator · {bps / 100}%</span>
      </div>
      <div className="pool-split__bar" aria-hidden="true">
        <span style={{ flex: 10000 - bps }} />
        {bps > 0 && <span style={{ flex: bps }} />}
      </div>
      {bps > 0 && <FactStrip label="Creator allocation" items={[
        [Eye, "Public token share · Deploying wallet"],
        [CalendarClock, `Vests over ${formatDuration(seconds)} from launch`],
      ]} />}
    </div>
  );
}
