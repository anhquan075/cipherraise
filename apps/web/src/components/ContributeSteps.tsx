import { Hint, HintButton, walletHint } from "./HintButton";
import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Eye, Lock, ShieldCheck } from "lucide-react";
import { FactStrip } from "./FactStrip";
import { GasFaucet } from "./GasFaucet";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { formatEther, parseEther, zeroAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import { CQUOTE_ABI, ERC20_ABI, LAUNCHER_ABI, PRICE_LAUNCHER_ABI, WBNB_ABI, WBNB_ADDRESS, ZERO_HANDLE, shortHex, txUrl } from "../lib/contracts";
import { decryptUserHandle, encryptPriceLevel, encryptUint64Value, formatUnits6, parseUnits6 } from "../lib/zama";
import { contributionProblem } from "../lib/price-limit";
import { PriceLadder } from "./PriceLadder";
import type { RaiseSnapshot } from "./RaiseStatus";
import { launchFloorWarning } from "../lib/creation-floor";
import { Stepper, StepperContent, StepperItem, StepperTrigger } from "./Stepper";
import { describeError } from "../lib/friendly-error";
import { waitForRaiseTx } from "../lib/raise-receipts";
import { walletAmount } from "../lib/wallet-amount";
import { crowdContribution, firstContribution, standardWrap } from "../lib/standard-wrap";

const amountHint = "Enter a positive amount with up to six decimals. Use 1500 for thousands or 1.5 for a fraction.";

function positiveAmount(input: string) {
  const value = walletAmount(input);
  return value && parseUnits6(value) > 0n ? value : null;
}

interface ContributeStepsProps {
  raise: RaiseSnapshot;
  onSuccess: () => void;
}

export function ContributeSteps({ raise, onSuccess }: ContributeStepsProps) {
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });


  // The OpenFour target raises in WBNB, an ERC-20 whose balance comes from depositing BNB; it has no mint. The Flap
  // presets use either a mintable test USD (no deposit) or native BNB (deposit first).
  const isWbnb = raise.underlyingToken.toLowerCase() === WBNB_ADDRESS.toLowerCase();
  const depositFirst = raise.isNativeQuote || isWbnb;
  const wrappedSymbol = depositFirst ? "cWBNB" : `c${raise.quoteSymbol}`;
  const mintable = !raise.isNativeQuote && !isWbnb;
  // Small default amounts only for the OpenFour raise (an ERC-20 WBNB quote); the Flap presets keep their own defaults.
  const smallDefaults = isWbnb && !raise.isNativeQuote;
  const suggestedWrap = standardWrap(raise);
  const suggestedLabel = `${formatUnits6(parseUnits6(suggestedWrap))} ${raise.quoteSymbol}`;
  const wrapField = useRef<HTMLInputElement>(null);
  const [wrapInput, setWrapInput] = useState(suggestedWrap);
  const [contribInput, setContribInput] = useState(() =>
    raise.minContributors > 1 ? crowdContribution(raise)
      : firstContribution(smallDefaults ? "0.004" : depositFirst ? "1" : "50", suggestedWrap));
  const [next, setNext] = useState<"check" | "deposit" | "approve" | "wrap">("check");
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Starting a guest raise already gave this wallet the wrapped amount.
  const prewrapped = !!raise.guest && raise.guest === address;
  const [currentStep, setCurrentStep] = useState(prewrapped ? 2 : 1);
  const [wrappedUnits, setWrappedUnits] = useState(prewrapped ? raise.walletCap : undefined);
  const [contributed, setContributed] = useState(false);
  // Hidden price limits: a wallet stores its highest price first, then contributes once.
  const sendStep = raise.priced ? 3 : 2;
  const [level, setLevel] = useState<number | null>(null);
  const [limitSaved, setLimitSaved] = useState(false);
  const [savedLevel, setSavedLevel] = useState<number | null>(null);

  const isOpen = raise.state === 0;
  const floorWarning = launchFloorWarning(raise);
  const wrapAmount = positiveAmount(wrapInput);
  const contribution = positiveAmount(contribInput);
  const standsOut = !!wrapAmount && parseUnits6(wrapAmount) !== parseUnits6(suggestedWrap);
  const crowdMinimum = raise.minContributors > 1 ? raise.minCountedUnit : 0n;
  // Rounded up to a whole token where there is one, so the number shown always counts.
  const crowdMinimumLabel = `${formatUnits6(crowdMinimum >= 1_000_000n ? (crowdMinimum + 999_999n) / 1_000_000n * 1_000_000n : crowdMinimum)} ${raise.quoteSymbol}`;
  const belowCrowd = !!contribution && parseUnits6(contribution) < crowdMinimum;
  const sameAsWrap = !!contribution && parseUnits6(contribution) === wrappedUnits;

  const showUnits = (units: bigint) => `${formatUnits6(units)} ${raise.quoteSymbol}`;
  const overLimit = raise.priced && contribution ? contributionProblem({ amount: parseUnits6(contribution), walletCap: raise.walletCap }, showUnits) : null;

  /** What the chain already holds for this wallet, so a reload does not offer a step that is done. */
  const readProgress = useCallback(async () => {
    if (!publicClient || !address) throw new Error("BSC Testnet unavailable.");
    const [sent, handle] = await Promise.all([
      publicClient.readContract({ address: raise.address, abi: PRICE_LAUNCHER_ABI, functionName: "hasContributed", args: [address] }),
      publicClient.readContract({ address: raise.address, abi: PRICE_LAUNCHER_ABI, functionName: "maxLevel", args: [address] }),
    ]);
    return { sent, limited: handle !== ZERO_HANDLE };
  }, [publicClient, address, raise.address]);

  useEffect(() => {
    if (!raise.priced || !address) return;
    let live = true;
    readProgress().then(({ sent, limited }) => {
      if (!live) return;
      setContributed(sent);
      setLimitSaved(limited);
    }, () => { /* Every write reads this again before the wallet opens. */ });
    return () => { live = false; };
  }, [raise.priced, address, readProgress]);

  async function checkOpen() {
    if (!publicClient) throw new Error("BSC Testnet unavailable.");
    const [state, block] = await Promise.all([
      publicClient.readContract({ address: raise.address, abi: LAUNCHER_ABI, functionName: "state" }),
      publicClient.getBlock({ blockTag: "latest" }),
    ]);
    if (Number(state) !== 0 || block.timestamp >= raise.saleDeadline) {
      onSuccess();
      throw new Error("Contributions have closed.");
    }
  }

  /** This wallet's quote tokens, and how many of them the wrapper may take. */
  async function quoteFunds() {
    if (!publicClient || !address) throw new Error("BSC Testnet unavailable.");
    return Promise.all([
      publicClient.readContract({ address: raise.underlyingToken, abi: ERC20_ABI, functionName: "balanceOf", args: [address] }),
      publicClient.readContract({ address: raise.underlyingToken, abi: ERC20_ABI, functionName: "allowance", args: [address, raise.cQuote] }),
    ]);
  }

  const runMintTestUsd = async () => {
    if (!walletClient || !publicClient || !address || !mintable) return;
    setBusy(true);
    setLastHash(null);
    setStatus("Checking the raise before minting...");
    try {
      await checkOpen();
      const hash = await walletClient.writeContract({
        address: raise.underlyingToken,
        abi: ERC20_ABI,
        functionName: "mint",
        args: [address, parseEther("2000")],
        account: address,
        chain: bscTestnet,
        gas: 200_000n,
      });
      setLastHash(await waitForRaiseTx(publicClient, raise.address, address, "mint", hash));
      // Go straight to the next action. If the new balance is not readable yet, the check button is still there.
      const [balance, allowance] = await quoteFunds().catch(() => [0n, 0n]);
      const ready = !!wrapAmount && balance >= parseEther(wrapAmount);
      const following = !ready ? "check" : allowance < parseEther(wrapAmount) ? "approve" : "wrap";
      setNext(following);
      setStatus(`Minted 2,000 test USD. ${following === "check" ? "Check your balance to continue."
        : following === "approve" ? "Next, approve the wrapper." : "Next, wrap it."}`);
      onSuccess();
    } catch (err) {
      setStatus(describeError(err, "Mint failed"));
    } finally {
      setBusy(false);
    }
  };

  const runWrap = async () => {
    if (!walletClient || !publicClient || !address || !wrapAmount) return;
    setBusy(true);
    setLastHash(null);
    setStatus("Checking your balance and wrapper allowance...");
    try {
      const rawWei = parseEther(wrapAmount);
      const [[balance, allowance]] = await Promise.all([quoteFunds(), checkOpen()]);
      if (!depositFirst && balance < rawWei) {
        setNext("check");
        setStatus("Not enough test USD. Mint more or lower the amount.");
        return;
      }
      const required = balance < rawWei ? "deposit" : allowance < rawWei ? "approve" : "wrap";
      if (next !== required) {
        setNext(required);
        setStatus(required === "deposit" ? `Deposit ${formatEther(rawWei - balance)} BNB to cover the WBNB shortfall.`
          : required === "approve" ? "Approve the wrapper for the amount above." : "Ready to wrap. The wrap amount is public.");
        return;
      }
      if (required === "deposit") {
        setStatus("Depositing BNB into WBNB...");
        const depHash = await walletClient.writeContract({
          address: raise.underlyingToken,
          abi: WBNB_ABI,
          functionName: "deposit",
          value: rawWei - balance,
          account: address,
          chain: bscTestnet,
          gas: 120_000n,
        });
        setLastHash(await waitForRaiseTx(publicClient, raise.address, address, "deposit", depHash));
        setStatus("Deposit confirmed. Review the next step.");
        setNext(allowance < rawWei ? "approve" : "wrap");
        onSuccess();
        return;
      }
      if (required === "approve") {
        setStatus("Approving underlying quote asset to confidential wrapper...");
        const appHash = await walletClient.writeContract({
          address: raise.underlyingToken,
          abi: ERC20_ABI,
          functionName: "approve",
          args: [raise.cQuote, rawWei],
          account: address,
          chain: bscTestnet,
          gas: 120_000n,
        });
        setLastHash(await waitForRaiseTx(publicClient, raise.address, address, "approve", appHash));
        setStatus("Approval confirmed. Review the wrap amount.");
        setNext("wrap");
        onSuccess();
        return;
      }
      setStatus(`Wrapping ${wrapInput} into confidential ${raise.quoteSymbol}...`);
      const wrapHash = await walletClient.writeContract({
        address: raise.cQuote,
        abi: CQUOTE_ABI,
        functionName: "wrap",
        args: [address, rawWei],
        account: address,
        chain: bscTestnet,
        gas: 1_500_000n,
      });
      setLastHash(await waitForRaiseTx(publicClient, raise.address, address, "wrap", wrapHash));
      setStatus(`Wrap confirmed. You can now contribute ${wrappedSymbol}.`);
      setNext("check");
      setWrappedUnits(parseUnits6(wrapAmount));
      setCurrentStep(2);
      onSuccess();
    } catch (err) {
      setStatus(describeError(err, "Wrap transaction failed"));
    } finally {
      setBusy(false);
    }
  };

  const runSetLimit = async () => {
    if (!walletClient || !publicClient || !address || level === null) return;
    setBusy(true);
    setLastHash(null);
    try {
      setStatus("Checking the raise...");
      const [{ sent }] = await Promise.all([readProgress(), checkOpen()]);
      if (sent) {
        setContributed(true);
        throw new Error("This wallet already contributed, so its highest price is final.");
      }
      const { encryptedValue, inputProof } = await encryptPriceLevel({
        publicClient,
        walletClient,
        contractAddress: raise.address,
        userAddress: address,
        level,
        onProgress: setStatus,
      });
      await checkOpen();
      setStatus("Review your encrypted highest price in your wallet.");
      const hash = await walletClient.writeContract({
        address: raise.address,
        abi: PRICE_LAUNCHER_ABI,
        functionName: "setMaxPrice",
        args: [encryptedValue, inputProof],
        account: address,
        chain: bscTestnet,
        gas: 700_000n,
      });
      setLastHash(await waitForRaiseTx(publicClient, raise.address, address, "max-price", hash));
      setLimitSaved(true);
      setSavedLevel(level);
      setCurrentStep(sendStep);
      setStatus("Highest price saved. You can change it until you contribute.");
      onSuccess();
    } catch (err) {
      setStatus(describeError(err, "Could not save your highest price"));
    } finally {
      setBusy(false);
    }
  };

  /**
   * The chain takes one contribution per wallet here and cannot say why it refused one. So everything that would waste
   * that one try is checked first, the wrapped balance included, which only this wallet can read.
   */
  async function checkOnlyTry(amount: bigint) {
    if (!publicClient || !walletClient || !address) throw new Error("BSC Testnet unavailable.");
    setStatus("Checking your one contribution before it is sent...");
    const [{ sent, limited }, handle] = await Promise.all([
      readProgress(),
      publicClient.readContract({ address: raise.cQuote, abi: CQUOTE_ABI, functionName: "confidentialBalanceOf", args: [address] }),
      checkOpen(),
    ]);
    if (sent) {
      setContributed(true);
      return "This wallet already contributed.";
    }
    if (!limited) {
      setLimitSaved(false);
      setCurrentStep(2);
      return "Set your highest price first.";
    }
    setStatus("Sign to check your wrapped balance. It costs no gas.");
    const balance = await decryptUserHandle({ publicClient, walletClient, handle, contractAddress: raise.cQuote });
    return contributionProblem({ amount, walletCap: raise.walletCap, balance }, showUnits);
  }

  const runContribute = async () => {
    if (!walletClient || !publicClient || !address || !contribution) return;
    setBusy(true);
    setLastHash(null);
    try {
      const units6 = parseUnits6(contribution);
      if (raise.priced) {
        const problem = await checkOnlyTry(units6);
        if (problem) {
          setStatus(problem);
          return;
        }
      }
      const { encryptedValue, inputProof } = await encryptUint64Value({
        publicClient,
        walletClient,
        contractAddress: raise.cQuote,
        userAddress: address,
        valueUnits6: units6,
        onProgress: setStatus,
      });
      await checkOpen();
      setStatus("Review the encrypted contribution in your wallet.");
      const hash = await walletClient.writeContract({
        address: raise.cQuote,
        abi: CQUOTE_ABI,
        functionName: "confidentialTransferAndCall",
        args: [raise.address, encryptedValue, inputProof, "0x"],
        account: address,
        chain: bscTestnet,
        // Adding a wallet to eight price levels took 2.5 million gas in the tests.
        gas: raise.priced ? 4_000_000n : 3_500_000n,
      });
      setLastHash(await waitForRaiseTx(publicClient, raise.address, address, "contribute", hash));
      setContributed(true);
      setStatus(
        "Encrypted contribution mined. Select Decrypt mine to check how much was credited."
      );
      onSuccess();
    } catch (err) {
      setStatus(describeError(err, "Contribution failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="well stack-md" data-testid="contribute-steps">
      <div className="stack-xs">
        <h3>Contribute in {raise.priced ? "three" : "two"} steps</h3>
        <FactStrip label="Contribution privacy" items={[
          [Eye, <span className="with-hint">Step 1 is public<Hint label="About step 1">Anyone can see the amount you wrap.</Hint></span>],
          [Lock, <span className="with-hint">{raise.priced ? "The rest" : "Step 2"} is encrypted<Hint label={raise.priced ? "About steps 2 and 3" : "About step 2"}>{raise.priced && "Nobody else can read your highest price. "}{raise.auditor === zeroAddress ? "Only you can read the amount you put in." : "Only you and the named auditor can read the amount you put in."}</Hint></span>],
        ]} />
      </div>

      <GasFaucet />

      <Stepper value={currentStep} onValueChange={setCurrentStep} label="Contribution steps" followScroll>
        <StepperItem step={1} completed={wrappedUnits !== undefined}>
          <StepperTrigger>Step 1: wrap {raise.quoteSymbol} into encrypted {wrappedSymbol}</StepperTrigger>
          <StepperContent>
            {prewrapped ? <p className="meta-txt">Starting the raise already gave you {suggestedLabel}, wrapped.</p> :
            <div className="stack-sm">
              <div className="field-group">
                <label htmlFor="wrap-amt" className="meta-txt">
                  Amount ({raise.quoteSymbol})
                </label>
                <input
                  id="wrap-amt"
                  ref={wrapField}
                  type="text"
                  inputMode="decimal"
                  aria-invalid={!wrapAmount}
                  aria-describedby={!wrapAmount ? "wrap-format" : "wrap-standard"}
                  className="input num"
                  value={wrapInput}
                  disabled={busy}
                  onChange={(e) => {
                    setWrapInput(e.target.value);
                    setNext("check");
                    setStatus("");
                  }}
                />
                {!wrapAmount && <p id="wrap-format" className="meta-txt">{amountHint}</p>}
                {wrapAmount && <p id="wrap-standard" className="meta-txt with-hint">
                  {standsOut
                    ? `Differs from the suggested ${suggestedLabel}, so it can hint at your deposit.`
                    : `Suggested: ${suggestedLabel} (wallet limit)`}
                  <Hint label="About the amount to wrap">
                    Every wallet gets the same suggestion, so this public amount gives less away. You can contribute less than you wrap.
                    Keep what is left encrypted, because unwrapping it shows the difference.
                  </Hint>
                </p>}
                {standsOut && (
                  <button type="button" className="btn btn--ghost btn--sm" disabled={busy} onClick={() => {
                    setWrapInput(suggestedWrap);
                    setNext("check");
                    setStatus("");
                    wrapField.current?.focus();
                  }}>
                    Use {suggestedLabel}
                  </button>
                )}
              </div>
              <div className="row-wrap">
                {mintable && (
                  <HintButton type="button" className={`btn btn--sm ${next === "check" ? "btn--primary" : "btn--secondary"}`} reason={walletHint(busy, walletClient)} onClick={runMintTestUsd}>
                    Mint 2,000 test USD
                  </HintButton>
                )}
                <HintButton type="button" className={`btn btn--sm ${next === "check" ? "btn--secondary" : "btn--primary"}`} reason={walletHint(busy, walletClient) || (!wrapAmount && amountHint)} onClick={runWrap}>
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>{next === "check" ? "Check my balance" : next === "deposit" ? "Deposit BNB" :
                    next === "approve" ? "Approve wrapper" : `Wrap to ${wrappedSymbol}`}</span>
                </HintButton>
              </div>
            </div>}
          </StepperContent>
        </StepperItem>

        {raise.priced && (
          <StepperItem step={2} completed={limitSaved}>
            <StepperTrigger>Step 2: set your highest price</StepperTrigger>
            <StepperContent>
              <div className="stack-sm">
                <PriceLadder terms={raise} symbol={raise.quoteSymbol} picked={level} onPick={setLevel} disabled={busy || contributed || !isOpen} />
                {limitSaved && <p className="ok-txt meta-txt row-wrap"><Check size={14} aria-hidden="true" />Saved. {contributed ? "It is final." : "Change it until you contribute."}</p>}
                <div className="row-wrap">
                  <HintButton
                    type="button"
                    className={`btn btn--sm ${limitSaved ? "btn--secondary" : "btn--primary"}`}
                    reason={contributed ? "This wallet already contributed, so its highest price is final."
                      : walletHint(busy, walletClient) || (level === null && "Pick the highest price you would pay.")
                        || (limitSaved && level === savedLevel && "This price is already saved.")}
                    onClick={runSetLimit}
                  >
                    <Lock size={14} aria-hidden="true" />
                    <span>{limitSaved ? "Replace price" : "Save price"}</span>
                  </HintButton>
                </div>
              </div>
            </StepperContent>
          </StepperItem>
        )}

        <StepperItem step={sendStep} completed={contributed} last>
          <StepperTrigger>Step {sendStep}: send your encrypted amount</StepperTrigger>
          {/* With price limits this step opens once a price is saved, because the contract refuses an amount without one. */}
          {(!raise.priced || limitSaved) && <StepperContent>
            <div className="stack-sm">
              <div className="field-group">
                <label htmlFor="contrib-amt" className="meta-txt">
                  Amount to contribute ({raise.quoteSymbol})
                </label>
                <input
                  id="contrib-amt"
                  type="text"
                  inputMode="decimal"
                  aria-invalid={!contribution || !!overLimit}
                  aria-describedby={!contribution ? "contrib-format" : overLimit ? "contrib-limit" : sameAsWrap ? "wrap-warning" : crowdMinimum ? "crowd-minimum" : undefined}
                  className="input num"
                  value={contribInput}
                  onChange={(e) => setContribInput(e.target.value)}
                  disabled={busy || !isOpen || (raise.priced && contributed)}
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
              {floorWarning && <p className="meta-txt err-txt">{floorWarning}</p>}
              <p className="meta-txt with-hint">
                {raise.priced ? "One try, only from this form" : "Contribute only from this form"}
                {raise.priced && <Hint label="About your one try">
                  The contract takes one contribution per wallet, even one it sends back. So this page first checks the limit and asks you to sign to read your wrapped balance.
                </Hint>}
                <Hint label="About plain transfers">
                  A plain transfer of {wrappedSymbol} to the raise address is not credited, and the contract cannot send it back.
                </Hint>
              </p>
              <div className="row-wrap">
                <HintButton
                  type="button"
                  className="btn btn--primary btn--sm"
                  reason={!isOpen ? "Contributions are closed for this raise."
                    : raise.priced && contributed ? "This wallet already contributed. Each wallet can do it once."
                    : walletHint(busy, walletClient) || (!contribution && amountHint) || overLimit}
                  onClick={runContribute}
                >
                  <Lock size={14} aria-hidden="true" />
                  <span>{!isOpen ? "Sale closed" : raise.priced && contributed ? "Contributed" : "Encrypt and contribute"}</span>
                </HintButton>
              </div>
            </div>
          </StepperContent>}
        </StepperItem>
      </Stepper>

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
