import { useState } from "react";
import { ExternalLink, Lock, LockOpen, X } from "lucide-react";
import { addressUrl, shortHex } from "../lib/contracts";
import { FLOW_NODES, nodeExists, type NodeKey } from "../lib/sandbox-flow-nodes";
import { VIEWS, type View } from "../lib/sandbox-money";
import { FlowCalls } from "./FlowCalls";
import { FlowDiagram } from "./FlowDiagram";
import { FlowFocus } from "./FlowFocus";
import { useMediaQuery } from "../lib/use-media-query";
import { LauncherPanel } from "./LauncherPanel";
import { RichText } from "./RichText";
import { StatusCard, StatusSection } from "./StatusCard";
import { MotionSwap } from "./MotionSwap";

interface Props {
  stepIdx: number;
  callIdx: number;
  onSelectCall: (idx: number) => void;
  onPrev: () => void;
  onNext: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  nextCrossesStep: boolean;
}

/** The interactive diagram: contracts, the calls between them, and the launcher's state after each call. */
export function ContractFlowDemo(props: Props) {
  const { stepIdx, callIdx } = props;
  const [selected, setSelected] = useState<NodeKey | null>(null);
  const [view, setView] = useState<View>("observer");
  const phone = useMediaQuery("(max-width: 56rem)");
  const node = selected ? FLOW_NODES[selected] : null;

  return (
    <div className="flow-layout" data-testid="contract-flow">
      <aside className="flow-timeline stack-sm" aria-label="Timeline">
        <FlowCalls {...props} />
      </aside>

      <div className="flow-main stack-lg">
      <div className="flow-stage stack-sm">
        <div className="flow-stage__bar">
          <div className="flow-views" role="group" aria-label="Whose view">
            <span className="meta-txt">View as</span>
            {VIEWS.map((v) => (
              <button key={v.key} type="button" className="flow-view" aria-pressed={view === v.key} onClick={() => setView(v.key)}>
                {v.label}
              </button>
            ))}
          </div>
          <ul className="flow-legend meta-txt" aria-label="Legend">
            <li>
              <Lock size={12} aria-hidden="true" />
              <span>Hidden</span>
            </li>
            <li>
              <LockOpen size={12} aria-hidden="true" />
              <span>Only you</span>
            </li>
            <li>
              <span className="flow-legend__plain num" aria-hidden="true">
                123
              </span>
              <span>Public</span>
            </li>
          </ul>
        </div>
        <MotionSwap swapKey={`${stepIdx}-${view}`}>
          {phone ? (
            <FlowFocus stepIdx={stepIdx} callIdx={callIdx} view={view} selected={selected} onSelectNode={setSelected} />
          ) : (
            <FlowDiagram stepIdx={stepIdx} callIdx={callIdx} view={view} selected={selected} onSelectNode={setSelected} onSelectCall={props.onSelectCall} />
          )}
        </MotionSwap>
      </div>

      {node && (
        <div data-testid="flow-inspector">
          <StatusCard
            title={
              <span className="row-wrap">
                <node.icon size={20} aria-hidden="true" />
                <span>{node.name}</span>
              </span>
            }
            meta={
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setSelected(null)}>
                <X size={14} aria-hidden="true" />
                <span>Close</span>
              </button>
            }
          >
            <StatusSection>
              <ul className="status-list">
                <li className="status-row" data-state="next">
                  <span className="status-row__text">
                    <RichText>{node.about}</RichText>
                  </span>
                </li>
                {!nodeExists(node, stepIdx, callIdx) && (
                  <li className="status-row" data-state="next">
                    <span className="status-row__text">It does not exist yet at this point in the raise.</span>
                  </li>
                )}
                {node.address && nodeExists(node, stepIdx, callIdx) && (
                  <li className="status-row" data-state="next">
                    <a className="accent-link num row-wrap" href={addressUrl(node.address)} target="_blank" rel="noreferrer">
                      <span>Contract {shortHex(node.address)}</span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </li>
                )}
                {node.extra && nodeExists(node, stepIdx, callIdx) && (
                  <li className="status-row" data-state="next">
                    <a className="accent-link num row-wrap" href={addressUrl(node.extra.address)} target="_blank" rel="noreferrer">
                      <span>
                        {node.extra.label} {shortHex(node.extra.address)}
                      </span>
                      <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </li>
                )}
                {!node.address && (
                  <li className="status-row" data-state="next">
                    <span className="status-row__text">This runs outside the chain, so it has no address.</span>
                  </li>
                )}
              </ul>
            </StatusSection>
          </StatusCard>
        </div>
      )}

      {phone && <LauncherPanel stepIdx={stepIdx} callIdx={callIdx} />}
      </div>
    </div>
  );
}
