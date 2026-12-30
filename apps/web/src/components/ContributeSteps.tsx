import { useEffect, useState } from "react";
import { Check, Eye, Lock } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { zeroAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import { WBNB_ADDRESS, shortHex, txUrl } from "../lib/contracts";
import { contribute, readBid, type FlowPart } from "../lib/contribute-flow";
import { launchFloorWarning } from "../lib/creation-floor";
import { describeError } from "../lib/friendly-error";
import { contributionProblem } from "../lib/price-limit";
import { crowdContribution, firstContribution, standardWrap } from "../lib/standard-wrap";
import { TEMPORARY_WALLET } from "../lib/wagmi";
import { walletAmount } from "../lib/wallet-amount";
import * as zama from "../lib/zama";
import { FactStrip } from "./FactStrip";
import { GasFaucet } from "./GasFaucet";
import { Hint, HintButton, walletHint } from "./HintButton";
import { PriceLadder } from "./PriceLadder";
import type { RaiseSnapshot } from "./RaiseStatus";

const { formatUnits6, parseUnits6 } = zama;
const amountHint = "Enter a positive amount with up to six decimals. Use 1500 for thousands or 1.5 for a fraction.";

function positiveAmount(input: string) {
  const value = walletAmount(input);
  return value && parseUnits6(value) > 0n ? value : null;
}

interface ContributeStepsProps {
  raise: RaiseSnapshot;
  onSuccess: () => void;
}

/** One form and one button. Pressing it runs every transaction a contribution needs, in order, and skips what is done. */
export function ContributeSteps({ raise, onSuccess }: ContributeStepsProps) {
  const { address, connector } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const temporary = connector?.id === TEMPORARY_WALLET;

  // The OpenFour target raises in WBNB, an ERC-20 whose balance comes from depositing BNB; it has no mint. The Flap
  // presets use either a mintable test USD (no deposit) or native BNB (deposit first).
  const isWbnb = raise.underlyingToken.toLowerCase() === WBNB_ADDRESS.toLowerCase();
  const depositFirst = raise.isNativeQuote || isWbnb;
  const wrappedSymbol = depositFirst ? "cWBNB" : `c${raise.quoteSymbol}`;
  // Small default amounts only for the OpenFour raise (an ERC-20 WBNB quote); the Flap presets keep their own defaults.
  const smallDefaults = isWbnb && !raise.isNativeQuote;
  const suggestedWrap = standardWrap(raise);
  const [wrapInput, setWrapInput] = useState(suggestedWrap);
  const [contribInput, setContribInput] = useState(() =>
    raise.minContributors > 1 ? crowdContribution(raise)
      : firstContribution(smallDefaults ? "0.004" : depositFirst ? "1" : "50", suggestedWrap));
  // Hidden price limits: a wallet stores its highest price first, then contributes once.
  const [level, setLevel] = useState<number | null>(null);
  const [limitSaved, setLimitSaved] = useState(false);
  const [sent, setSent] = useState(false);
  const [parts, setParts] = useState<Partial<Record<FlowPart, "active" | "completed">>>({});
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isOpen = raise.state === 0;
  const floorWarning = launchFloorWarning(raise);
  const wrapAmount = positiveAmount(wrapInput);
  const contribution = positiveAmount(contribInput);
  const label = (units: bigint) => `${formatUnits6(units)} ${raise.quoteSymbol}`;
  const suggestedLabel = label(parseUnits6(suggestedWrap));
  const standsOut = !!wrapAmount && parseUnits6(wrapAmount) !== parseUnits6(suggestedWrap);
  const crowdMinimum = raise.minContributors > 1 ? raise.minCountedUnit : 0n;
  // Rounded up to a whole token where there is one, so the number shown always counts.
  const crowdMinimumLabel = label(crowdMinimum >= 1_000_000n ? (crowdMinimum + 999_999n) / 1_000_000n * 1_000_000n : crowdMinimum);
  const belowCrowd = !!contribution && parseUnits6(contribution) < crowdMinimum;
  const sameAsWrap = !!contribution && !!wrapAmount && parseUnits6(contribution) === parseUnits6(wrapAmount);
  const overLimit = raise.priced && contribution ? contributionProblem({ amount: parseUnits6(contribution), walletCap: raise.walletCap }, label) : null;
  const locked = raise.priced && sent;

  // What the chain already holds for this wallet, so a reload does not offer a step that is done.
  useEffect(() => {
    if (!raise.priced || !address || !publicClient) return;
    let live = true;
    readBid(publicClient, raise.address, address).then((bid) => {
      if (!live) return;
      setSent(bid.sent);
      setLimitSaved(bid.limited);
    }, () => { /* Every write reads this again before the wallet opens. */ });
    return () => { live = false; };
  }, [raise.priced, raise.address, address, publicClient]);

  async function run() {
    if (!walletClient || !publicClient || !address || !contribution || !wrapAmount) return;
    setBusy(true);
    setLastHash(null);
    setParts({});
    try {
      setLastHash(await contribute(
        { client: publicClient, wallet: walletClient, account: address, zama, onStatus: setStatus },
        raise,
        {
          amount: parseUnits6(contribution), wrap: parseUnits6(wrapAmount), level, funding: depositFirst ? "deposit" : "mint",
          onPart: (part, done) => {
            setParts((old) => ({ ...old, [part]: done ? "completed" : "active" }));
            if (part === "limit" && done) setLimitSaved(raise.priced);
          },
        },
      ));
      setSent(true);
      setStatus("Encrypted contribution mined. Leave this page open and it finishes the raise for you.");
      onSuccess();
    } catch (err) {
      setParts((old) => Object.fromEntries(Object.entries(old).filter(([, state]) => state === "completed")));
      setStatus(describeError(err, "Contribution failed"));
      onSuccess();
    } finally {
      setBusy(false);
    }
  }

  const list: [FlowPart, string][] = [
    ["funds", `Wrap ${raise.quoteSymbol} into ${wrappedSymbol}`],
    ...(raise.priced ? [["limit", "Save your highest price"]] satisfies [FlowPart, string][] : []),
    ["amount", "Send your encrypted amount"],
  ];

  return (
    <div className="well stack-md" data-testid="contribute-steps">
      <div className="stack-xs">
        <h3>Contribute with one button</h3>
        <FactStrip label="Contribution privacy" items={[
          [Eye, <span className="with-hint">The wrap is public<Hint label="About the amount to wrap">
            Every wallet gets the same suggestion, {suggestedLabel}, so this public amount gives less away. You can contribute less than you
            wrap. Keep what is left encrypted, because unwrapping it shows the difference.
          </Hint></span>],
          [Lock, <span className="with-hint">The rest is encrypted<Hint label="About what is encrypted">{raise.priced && "Nobody else can read your highest price. "}{raise.auditor === zeroAddress ? "Only you can read the amount you put in." : "Only you and the named auditor can read the amount you put in."}</Hint></span>],
        ]} />
      </div>

      <GasFaucet auto={temporary} />

      {raise.priced && (
        <div className="stack-xs">
          <PriceLadder terms={raise} symbol={raise.quoteSymbol} picked={level} onPick={setLevel} disabled={busy || locked || !isOpen} />
          {limitSaved && <p className="ok-txt meta-txt row-wrap"><Check size={14} aria-hidden="true" />Price saved. {locked ? "It is final." : "Change it until you contribute."}</p>}
        </div>
      )}

      <div className="field-group">
        <label htmlFor="contrib-amt" className="meta-txt">Amount to contribute ({raise.quoteSymbol})</label>
        <input
          id="contrib-amt"
          type="text"
          inputMode="decimal"
          aria-invalid={!contribution || !!overLimit}
          aria-describedby={!contribution ? "contrib-format" : overLimit ? "contrib-limit" : sameAsWrap ? "wrap-warning" : crowdMinimum ? "crowd-minimum" : undefined}
          className="input num"
          value={contribInput}
          onChange={(e) => setContribInput(e.target.value)}
          disabled={busy || !isOpen || locked}
        />
        {overLimit && <p id="contrib-limit" className="meta-txt err-txt" role="status">{overLimit}</p>}
        {!contribution && <p id="contrib-format" className="meta-txt">{amountHint}</p>}
        {contribution && crowdMinimum > 0n && <p id="crowd-minimum" className="meta-txt with-hint" role={belowCrowd ? "status" : undefined}>
          {belowCrowd
            ? `Under ${crowdMinimumLabel}, your wallet will not count toward the minimum crowd of ${raise.minContributors}.`
            : `At least ${crowdMinimumLabel} to count toward the crowd of ${raise.minContributors}`}
          {!belowCrowd && <Hint label="About the starting amount">
            The raise needs {raise.minContributors} wallets that each put in at least this much. The starting amount is random, so change it freely.
          </Hint>}
        </p>}
        {sameAsWrap && <p id="wrap-warning" className="meta-txt" role="status">
          Same as the public wrap amount, so others could guess it.
        </p>}
      </div>

      {/* Test USD is free. BNB is the wallet's own, so its amount stays in view. */}
      <details className="advanced" open={depositFirst || undefined}>
        <summary>Public amount to wrap</summary>
        <div className="field-group advanced__body">
          <label htmlFor="wrap-amt" className="meta-txt">Wrapped if you hold too little ({raise.quoteSymbol})</label>
          <input
            id="wrap-amt"
            type="text"
            inputMode="decimal"
            aria-invalid={!wrapAmount}
            aria-describedby={!wrapAmount ? "wrap-format" : "wrap-standard"}
            className="input num"
            value={wrapInput}
            disabled={busy || locked}
            onChange={(e) => setWrapInput(e.target.value)}
          />
          {!wrapAmount && <p id="wrap-format" className="meta-txt">{amountHint}</p>}
          {wrapAmount && <p id="wrap-standard" className="meta-txt">
            {standsOut
              ? `Differs from the suggested ${suggestedLabel}, so it can hint at your deposit.`
              : `Suggested: ${suggestedLabel} (wallet limit)`}
          </p>}
          {standsOut && (
            <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => {
              setWrapInput(suggestedWrap);
              document.getElementById("wrap-amt")?.focus();
            }}>
              Use {suggestedLabel}
            </button>
          )}
        </div>
      </details>

      {floorWarning && <p className="meta-txt err-txt">{floorWarning}</p>}
      <div className="row-wrap">
        <HintButton
          type="button"
          className="btn btn--primary"
          reason={!isOpen ? "Contributions are closed for this raise."
            : locked ? "This wallet already contributed. Each wallet can do it once."
            : walletHint(busy, walletClient) || (raise.priced && level === null && !limitSaved && "Pick the highest price you would pay.")
              || ((!contribution || !wrapAmount) && amountHint) || overLimit}
          onClick={run}
        >
          <Lock size={14} aria-hidden="true" />
          <span>{!isOpen ? "Sale closed" : locked ? "Contributed" : busy ? "Contributing..." : "Encrypt and contribute"}</span>
        </HintButton>
        <p className="meta-txt with-hint">
          {temporary ? "It confirms by itself" : "Your wallet confirms each step"}
          <Hint label="About sending">
            {raise.priced && "The contract takes one contribution per wallet, even one it sends back, so this page checks your balance first. "}
            Contribute only here. A plain transfer of {wrappedSymbol} to the raise is not credited, and the contract cannot send it back.
          </Hint>
        </p>
      </div>

      {(busy || Object.keys(parts).length > 0) && (
        <ol className="flow-parts" aria-label="Progress">
          {list.map(([part, text]) => (
            <li key={part} data-state={parts[part] ?? "inactive"}>
              <Check size={14} aria-hidden="true" />{text}
              {parts[part] === "completed" && <span className="visually-hidden">completed</span>}
            </li>
          ))}
        </ol>
      )}

      {status && (
        <div className="notice-band stack-xs">
          <p className="meta-txt" role="status">{status}</p>
          {lastHash && (
            <a href={txUrl(lastHash)} target="_blank" rel="noreferrer" className="accent-link meta-txt num">
              View transaction {shortHex(lastHash)}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
