import { useState } from "react";
import { ArrowLeft, ArrowRight, Check, ChevronDown } from "lucide-react";
import { MotionCollapse, MotionSwap } from "./MotionSwap";
import { FLOW_NODES, type NodeKey } from "../lib/sandbox-flow-nodes";
import { FLOW_STEPS } from "../lib/sandbox-contract-flow";
import { FnSignature, RichText } from "./RichText";
import { StatusCard, StatusSection, type RowState } from "./StatusCard";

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

/** One end of a call: the box's icon and name, as a small chip. */
function RouteEnd({ node }: { node: NodeKey }) {
  const n = FLOW_NODES[node];
  return (
    <span className="route-line__end" data-kind={n.kind}>
      <n.icon size={14} aria-hidden="true" />
      {n.name}
    </span>
  );
}

/** Two cards: the current call with its back and next buttons, and the list of every call in the step with where each stands. */
export function FlowCalls({ stepIdx, callIdx, onSelectCall, onPrev, onNext, hasPrev, hasNext, nextCrossesStep }: Props) {
  const calls = FLOW_STEPS[stepIdx].calls;
  const call = calls[callIdx];
  const [details, setDetails] = useState(false);

  return (
    <div className="stack-sm" data-testid="flow-calls">
      <section className="status-card" aria-label="Current call">
        {/* Back and next sit at the top of the card, so they stay in one place whatever the length of the call below. */}
        <div className="status-card__foot status-card__foot--top">
          <button type="button" className="step-btn" onClick={onPrev} disabled={!hasPrev}>
            <ArrowLeft size={16} aria-hidden="true" />
            <span>Previous call</span>
          </button>
          <button type="button" className="step-btn step-btn--next" onClick={onNext} disabled={!hasNext}>
            <span>{nextCrossesStep ? "Next step" : "Next call"}</span>
            <ArrowRight size={16} aria-hidden="true" />
          </button>
        </div>
        <header className="status-card__head">
          <h3 className="status-card__title">{call.verb}</h3>
          <span className="status-card__meta meta-txt">{`Call ${callIdx + 1} of ${calls.length}`}</span>
        </header>
        <div aria-live="polite">
          <MotionSwap swapKey={`${stepIdx}-${callIdx}`} className="status-body">
            <p className="status-body__lead">
              <RichText>{call.does}</RichText>
            </p>
            <p className="route-line" aria-label={`${FLOW_NODES[call.from].name} to ${FLOW_NODES[call.to].name}`}>
              <RouteEnd node={call.from} />
              <ArrowRight size={14} aria-hidden="true" className="route-line__arrow" />
              <RouteEnd node={call.to} />
              {call.offChain && <span className="route-line__tag">off chain</span>}
            </p>
          </MotionSwap>
        </div>
        <button type="button" className="call-details" aria-expanded={details} onClick={() => setDetails(!details)}>
          Contract details <ChevronDown size={16} aria-hidden="true" />
        </button>
        <MotionCollapse open={details}>
          <MotionSwap swapKey={`${stepIdx}-${callIdx}`} className="status-explain">
            <FnSignature fn={call.fn} />
            <p><RichText>{call.effect}</RichText></p>
          </MotionSwap>
        </MotionCollapse>
      </section>

      <StatusCard title="Calls in this step">
        <StatusSection>
          <ol className="status-list flow-call-list" aria-label="Calls in this step">
            {calls.map((c, i) => {
              const state: RowState = i < callIdx ? "done" : i === callIdx ? "now" : "next";
              return (
                <li key={`${c.fn}-${i}`}>
                  <button
                    type="button"
                    className="status-row"
                    aria-label={`Call ${i + 1}: ${c.verb}`}
                    data-state={state}
                    data-off-chain={c.offChain ? "true" : undefined}
                    aria-current={i === callIdx ? "step" : undefined}
                    onClick={() => onSelectCall(i)}
                  >
                    <span className="status-row__mark num" aria-hidden="true">
                      {state === "done" ? <Check size={14} /> : i + 1}
                    </span>
                    <span className="status-row__text">{c.verb}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </StatusSection>
      </StatusCard>
    </div>
  );
}
