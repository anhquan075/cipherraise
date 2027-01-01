import { HintButton } from "../components/HintButton";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, ExternalLink, Eye, Lock, Pause, Play, RotateCcw } from "lucide-react";
import { SandboxIntro } from "../components/SandboxIntro";
import { usePageMeta } from "../lib/use-page-meta";
import { TechnicalProofs } from "../components/TechnicalProofs";
import { ContractFlowDemo } from "../components/ContractFlowDemo";
import { CapComparison } from "../components/CapComparison";
import { CloseOutcomes } from "../components/CloseOutcomes";
import { MotionSwap } from "../components/MotionSwap";
import { FLOW_STEPS } from "../lib/sandbox-contract-flow";
import { dividendDemo, flapDemo } from "../lib/flap-demo";
import { txUrl } from "../lib/contracts";

interface SimStep {
  short: string;
  title: string;
  visible: string;
  encrypted: string;
  liveTx?: string;
  /** How the recorded transaction differs from the step it illustrates. */
  liveNote?: string;
}

const SIM_STEPS: SimStep[] = [
  {
    short: "Fund",
    title: "Contribute privately",
    visible: "Addresses",
    encrypted: "Amounts",
    liveTx: flapDemo.txHashes["wallet1.contribute"],
  },
  {
    short: "Reveal",
    title: "Close and reveal the total",
    visible: "Total raised",
    encrypted: "Deposits",
    liveTx: flapDemo.txHashes.finalize,
  },
  {
    short: "Launch",
    title: "Launch on Flap",
    visible: "Token",
    encrypted: "Shares",
    liveTx: flapDemo.txHashes.launch,
  },
  {
    short: "Claim",
    title: "Claim into a fresh wallet",
    visible: "Recipient",
    encrypted: "Balance",
    liveTx: flapDemo.txHashes["wallet1.claimTo"],
    liveNote: "sent to the contributing wallet",
  },
  {
    short: "Earn",
    title: "Trading tax pays dividends",
    visible: "Tax revenue",
    encrypted: "Dividends",
    liveTx: flapDemo.txHashes["wallet1.dividend"],
  },
];

const totalCalls = FLOW_STEPS.reduce((n, s) => n + s.calls.length, 0);

interface CallNavigationProps {
  stepIdx: number;
  callIdx: number;
  onPrev: () => void;
  onNext: () => void;
}

function CallNavigation({ stepIdx, callIdx, onPrev, onNext }: CallNavigationProps) {
  const current = FLOW_STEPS.slice(0, stepIdx).reduce((n, s) => n + s.calls.length, 0) + callIdx + 1;
  const nextStep = callIdx + 1 === FLOW_STEPS[stepIdx].calls.length && current < totalCalls;
  return (
    <>
      <HintButton type="button" className="step-btn" aria-label="Previous call" reason={current === 1 && "This is the first call. Use Next to move forward."} onClick={onPrev}>
        <ArrowLeft size={18} aria-hidden="true" />
      </HintButton>
      <span
        className="transport__count num"
        role="progressbar"
        aria-label="Walkthrough progress"
        aria-valuemin={0}
        aria-valuemax={totalCalls}
        aria-valuenow={current}
      >
        {current}
        <span className="transport__of"> of {totalCalls}</span>
      </span>
      <HintButton
        type="button"
        className="step-btn step-btn--next"
        reason={current === totalCalls && "This is the last call. Reset to start again."}
        aria-label={nextStep ? "Next step" : "Next call"}
        onClick={onNext}
      >
        <ArrowRight size={18} aria-hidden="true" />
      </HintButton>
    </>
  );
}

export function Sandbox() {
  usePageMeta("How it works", "Follow two simulated deposits from funding through dividends. No wallet required.");
  const [params] = useSearchParams();
  const tour = params.get("tour") === "1";
  const [stepIdx, setStepIdx] = useState(0);
  const [callIdx, setCallIdx] = useState(0);
  const [autoPlaying, setAutoPlaying] = useState(false);

  const step = SIM_STEPS[stepIdx];
  const callCount = FLOW_STEPS[stepIdx].calls.length;
  const lastStep = SIM_STEPS.length - 1;
  const atStart = stepIdx === 0 && callIdx === 0;
  const atEnd = stepIdx === lastStep && callIdx === callCount - 1;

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
    <div className="sandbox">
      <div className="container container--wide stack-lg">
        {tour && <>
          <header className="stack-xs">
            <h1>Two transfers. One deposit.</h1>
            <span className="meta-txt">Wallet-free simulation</span>
          </header>
          <CapComparison />
        </>}
        <SandboxIntro tour={tour} realRaiseHref={`/raise/${flapDemo.launcher}`} />

        <div className="stack-md" data-testid="sandbox-stepper">
          <div className="flow-tabs" role="group" aria-label="Choose a step">
            {SIM_STEPS.map((s, idx) => (
              <button
                key={s.short}
                type="button"
                className="flow-tab"
                aria-pressed={idx === stepIdx}
                aria-label={`Step ${idx + 1}: ${s.short}. ${s.title}`}
                onClick={() => {
                  setAutoPlaying(false);
                  goStep(idx);
                }}
              >
                <span className="num">{idx + 1}</span>
                <span>{s.short}</span>
              </button>
            ))}
          </div>
          <div className="sandbox-player">
            <MotionSwap swapKey={stepIdx} className="stack-xs">
              <h2>{step.title}</h2>
              <p className="step-privacy">
                <span><Eye size={15} aria-hidden="true" />Public: {step.visible}</span>
                <span><Lock size={14} aria-hidden="true" />Encrypted: {step.encrypted}</span>
              </p>
            </MotionSwap>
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
                <span>{autoPlaying ? "Pause" : atEnd ? "Replay" : "Play"}</span>
              </button>
              <CallNavigation
                stepIdx={stepIdx}
                callIdx={callIdx}
                onPrev={() => {
                  setAutoPlaying(false);
                  prev();
                }}
                onNext={() => {
                  setAutoPlaying(false);
                  next();
                }}
              />
              <HintButton
                type="button"
                className="transport__reset"
                aria-label="Reset the walkthrough"
                onClick={() => {
                  setAutoPlaying(false);
                  goStep(0);
                }}
                reason={atStart && !autoPlaying && "Already at the start. Play or advance one call first."}
              >
                <RotateCcw size={16} aria-hidden="true" />
              </HintButton>
            </div>
          </div>

          <ContractFlowDemo
            stepIdx={stepIdx}
            callIdx={callIdx}
            onSelectCall={(i) => {
              setAutoPlaying(false);
              setCallIdx(i);
            }}
          />

          {step.liveTx && (
            <a href={txUrl(step.liveTx)} target="_blank" rel="noreferrer" className="accent-link meta-txt num row-wrap">
              <span>View Run 23’s {step.short.toLowerCase()} transaction{step.liveNote && ` (${step.liveNote})`}</span>
              <ExternalLink size={12} aria-hidden="true" />
            </a>
          )}
        </div>

        <div className="row-wrap" aria-label="Start a new testnet raise" role="group">
          <Link className="btn btn--secondary btn--sm" to={dividendDemo}>See the five Flap payouts</Link>
          <Link className="btn btn--primary btn--sm" to="/create">Create on Flap</Link>
          <Link className="btn btn--ghost btn--sm" to="/create?target=fourmeme">Create on Four.meme fork</Link>
        </div>
        <CloseOutcomes />
        {!tour && <CapComparison />}
        <TechnicalProofs />
      </div>
    </div>
  );
}
