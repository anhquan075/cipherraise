import { useEffect, useState } from "react";
import { ExternalLink, Pause, Play, RotateCcw } from "lucide-react";
import { SandboxIntro } from "../components/SandboxIntro";
import { TechnicalProofs } from "../components/TechnicalProofs";
import { ContractFlowDemo } from "../components/ContractFlowDemo";
import { CapComparison } from "../components/CapComparison";
import { MotionSwap } from "../components/MotionSwap";
import { FLOW_STEPS } from "../lib/sandbox-contract-flow";
import { EVIDENCE_DEPLOYMENT, VERIFIED_E2E_RUN1, txUrl } from "../lib/contracts";

interface SimStep {
  short: string;
  title: string;
  /** What this stage proves about privacy. */
  outcome: string;
  liveTx?: string;
}

const SIM_STEPS: SimStep[] = [
  {
    short: "Contribute",
    title: "1. Contribute privately",
    outcome: "The address is public. The contribution amount is encrypted.",
    liveTx: EVIDENCE_DEPLOYMENT.livePhase3E2E.txHashes.run1_aliceContribute1250,
  },
  {
    short: "Close and reveal",
    title: "2. Close and reveal the total",
    outcome: "The total is public. Each amount stays locked.",
    liveTx: EVIDENCE_DEPLOYMENT.livePhase3E2E.txHashes.run1_finalize,
  },
  {
    short: "Launch",
    title: "3. Launch on Flap",
    outcome: "The token is public. Each share is not.",
    liveTx: EVIDENCE_DEPLOYMENT.livePhase3E2E.txHashes.run1_launch,
  },
  {
    short: "Claim",
    title: "4. Claim into a fresh wallet",
    outcome: "The new wallet holds an encrypted share. Its address is still visible.",
    liveTx: EVIDENCE_DEPLOYMENT.livePhase3E2E.txHashes.run1_bobClaimToWithSig,
  },
  {
    short: "Tax dividends",
    title: "5. Trading tax pays dividends",
    outcome: "Total revenue is public. Each dividend is not.",
    liveTx: EVIDENCE_DEPLOYMENT.livePhase3E2E.txHashes.run1_vaultAliceClaimTo,
  },
];

export function Sandbox() {
  const [stepIdx, setStepIdx] = useState(0);
  const [callIdx, setCallIdx] = useState(0);
  const [autoPlaying, setAutoPlaying] = useState(false);

  const step = SIM_STEPS[stepIdx];
  const callCount = FLOW_STEPS[stepIdx].calls.length;
  const lastStep = SIM_STEPS.length - 1;
  const atStart = stepIdx === 0 && callIdx === 0;
  const atEnd = stepIdx === lastStep && callIdx === callCount - 1;
  const totalCalls = FLOW_STEPS.reduce((n, s) => n + s.calls.length, 0);
  const doneCalls = FLOW_STEPS.slice(0, stepIdx).reduce((n, s) => n + s.calls.length, 0) + callIdx + 1;

  const goStep = (idx: number) => {
    setStepIdx(idx);
    setCallIdx(0);
  };
  const next = () => {
    if (callIdx < callCount - 1) setCallIdx(callIdx + 1);
    else if (stepIdx < lastStep) goStep(stepIdx + 1);
  };
  const prev = () => {
    if (callIdx > 0) setCallIdx(callIdx - 1);
    else if (stepIdx > 0) {
      setStepIdx(stepIdx - 1);
      setCallIdx(FLOW_STEPS[stepIdx - 1].calls.length - 1);
    }
  };

  useEffect(() => {
    if (!autoPlaying) return;
    if (atEnd) {
      setAutoPlaying(false);
      return;
    }
    const timer = setTimeout(next, 6200);
    return () => clearTimeout(timer);
    // `next` closes over the current step and call, which are the dependencies that matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPlaying, stepIdx, callIdx]);

  return (
    <div className="section-pad-tight">
      <div className="container container--wide stack-xl">
        <SandboxIntro realRaiseHref={`/raise/${VERIFIED_E2E_RUN1.launcher}`} />

        <div className="well stack-md" data-testid="sandbox-stepper">
          <div className="row-between">
            <div className="flow-tabs" role="group" aria-label="Choose a step">
              {SIM_STEPS.map((s, idx) => (
                <button
                  key={s.short}
                  type="button"
                  className="flow-tab"
                  aria-pressed={idx === stepIdx}
                  onClick={() => {
                    setAutoPlaying(false);
                    goStep(idx);
                  }}
                >
                  <span className="flow-tab__n num">Step {idx + 1}</span>
                  <span>{s.short}</span>
                </button>
              ))}
            </div>
            <div className="transport" role="group" aria-label="Play the walkthrough" data-playing={autoPlaying || undefined}>
              <button
                type="button"
                className="transport__play"
                onClick={() => {
                  if (autoPlaying) {
                    setAutoPlaying(false);
                    return;
                  }
                  if (atEnd) {
                    goStep(0);
                  }
                  setAutoPlaying(true);
                }}
              >
                {autoPlaying ? <Pause size={16} aria-hidden="true" /> : <Play size={16} aria-hidden="true" />}
                <span>{autoPlaying ? "Pause" : atEnd ? "Play again" : "Play all calls"}</span>
              </button>
              <span className="transport__count num" aria-label={`${doneCalls} of ${totalCalls} calls done`}>
                {doneCalls}
                <span className="transport__of"> of {totalCalls}</span>
              </span>
              <button
                type="button"
                className="transport__reset"
                aria-label="Reset the walkthrough"
                onClick={() => {
                  setAutoPlaying(false);
                  goStep(0);
                }}
                disabled={atStart && !autoPlaying}
              >
                <RotateCcw size={16} aria-hidden="true" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          <div className="meter" role="progressbar" aria-label="Walkthrough progress" aria-valuemin={0} aria-valuemax={totalCalls} aria-valuenow={doneCalls}>
            <span style={{ ["--meter-ratio" as string]: doneCalls / totalCalls }} />
          </div>

          {/* Every step's heading sits in one grid cell and only the current one shows, so the block keeps the height
              of the longest and the diagram below it never moves when the step changes. */}
          <MotionSwap swapKey={stepIdx}>
            <div className="step-heading">
              {SIM_STEPS.map((s, i) => (
                <div key={s.title} className="step-heading__item stack-sm" data-current={i === stepIdx ? "true" : undefined} aria-hidden={i === stepIdx ? undefined : true}>
                  <h2>{s.title}</h2>
                  <p className="ok-txt">{s.outcome}</p>
                </div>
              ))}
            </div>
          </MotionSwap>

          <ContractFlowDemo
            stepIdx={stepIdx}
            callIdx={callIdx}
            onSelectCall={(i) => {
              setAutoPlaying(false);
              setCallIdx(i);
            }}
            onPrev={() => {
              setAutoPlaying(false);
              prev();
            }}
            onNext={() => {
              setAutoPlaying(false);
              next();
            }}
            hasPrev={!atStart}
            hasNext={!atEnd}
            nextCrossesStep={callIdx === callCount - 1 && stepIdx < lastStep}
          />

          {step.liveTx && (
            <a href={txUrl(step.liveTx)} target="_blank" rel="noreferrer" className="accent-link meta-txt num row-wrap">
              <span>See this step on BSC Testnet</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          )}
        </div>

        <CapComparison />
        <TechnicalProofs />
      </div>
    </div>
  );
}
