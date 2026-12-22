import { HintButton, walletHint } from "./HintButton";
import { useRef, useState } from "react";
import { Eye, Lock, ShieldCheck } from "lucide-react";
import { FactStrip } from "./FactStrip";
import { useAccount, useBalance, usePublicClient, useWalletClient } from "wagmi";
import { formatEther, parseEther, zeroAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import { CQUOTE_ABI, ERC20_ABI, LAUNCHER_ABI, WBNB_ABI, WBNB_ADDRESS, shortHex, txUrl } from "../lib/contracts";
import { encryptUint64Value, formatUnits6, parseUnits6 } from "../lib/zama";
import type { RaiseSnapshot } from "./RaiseStatus";
import { Stepper, StepperContent, StepperItem, StepperTrigger } from "./Stepper";
import { describeError } from "../lib/friendly-error";
import { waitForRaiseTx } from "../lib/raise-receipts";
import { walletAmount } from "../lib/wallet-amount";
import { crowdContribution, firstContribution, standardWrap } from "../lib/standard-wrap";

/** What the wallet must hold to be allowed to send the contribution, the costliest step, at 0.2 gwei. */
const GAS_FOR_STEPS = parseEther("0.001");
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

  const { data: gas } = useBalance({ address, chainId: bscTestnet.id, query: { refetchInterval: 10_000 } });
  const lowGas = !!gas && gas.value < GAS_FOR_STEPS;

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
  const [currentStep, setCurrentStep] = useState(1);
  const [wrappedUnits, setWrappedUnits] = useState<bigint>();
  const [contributed, setContributed] = useState(false);

  const isOpen = raise.state === 0;
  const wrapAmount = positiveAmount(wrapInput);
  const contribution = positiveAmount(contribInput);
  const standsOut = !!wrapAmount && parseUnits6(wrapAmount) !== parseUnits6(suggestedWrap);
  const crowdMinimum = raise.minContributors > 1 ? raise.minCountedUnit : 0n;
  // Rounded up to a whole token where there is one, so the number shown always counts.
  const crowdMinimumLabel = `${formatUnits6(crowdMinimum >= 1_000_000n ? (crowdMinimum + 999_999n) / 1_000_000n * 1_000_000n : crowdMinimum)} ${raise.quoteSymbol}`;
  const belowCrowd = !!contribution && parseUnits6(contribution) < crowdMinimum;
  const sameAsWrap = !!contribution && parseUnits6(contribution) === wrappedUnits;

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

  const runContribute = async () => {
    if (!walletClient || !publicClient || !address || !contribution) return;
    setBusy(true);
    setLastHash(null);
    try {
      const units6 = parseUnits6(contribution);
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
        gas: 3_500_000n,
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
        <h3>Contribute in two steps</h3>
        <FactStrip label="Contribution privacy" items={[
          [Eye, "Step 1 is public: anyone can see the amount you wrap"],
          [Lock, raise.auditor === zeroAddress ? "Step 2 is encrypted: only you can read the amount you put in" : "Step 2 is encrypted: only you and the named auditor can read the amount"],
        ]} />
      </div>

      <p className={lowGas ? "err-txt" : "meta-txt"}>
        {lowGas
          ? `This wallet has ${gas.value === 0n ? "no" : "too little"} test BNB. The steps below need about 0.002 for gas.`
          : "Each step costs a little test BNB for gas."}{" "}
        <a className="accent-link" href="https://www.bnbchain.org/en/testnet-faucet" target="_blank" rel="noreferrer">Get test BNB</a>
      </p>

      <Stepper value={currentStep} onValueChange={setCurrentStep} label="Contribution steps" followScroll>
        <StepperItem step={1} completed={wrappedUnits !== undefined}>
          <StepperTrigger>Step 1: wrap {raise.quoteSymbol} into encrypted {wrappedSymbol}</StepperTrigger>
          <StepperContent>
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
                {wrapAmount && <p id="wrap-standard" className="meta-txt">
                  {standsOut
                    ? `This public amount differs from the ${suggestedLabel} suggested to every wallet in this raise, so it can hint at your deposit.`
                    : `Suggested to every wallet in this raise: ${suggestedLabel}, the most one wallet can put in. You can contribute less. Keep what is left encrypted, because unwrapping it shows the difference.`}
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
            </div>
          </StepperContent>
        </StepperItem>

        <StepperItem step={2} completed={contributed} last>
          <StepperTrigger>Step 2: send your encrypted amount</StepperTrigger>
          <StepperContent>
            <div className="stack-sm">
              <div className="field-group">
                <label htmlFor="contrib-amt" className="meta-txt">
                  Amount to contribute ({raise.quoteSymbol})
                </label>
                <input
                  id="contrib-amt"
                  type="text"
                  inputMode="decimal"
                  aria-invalid={!contribution}
                  aria-describedby={!contribution ? "contrib-format" : sameAsWrap ? "wrap-warning" : crowdMinimum ? "crowd-minimum" : undefined}
                  className="input num"
                  value={contribInput}
                  onChange={(e) => setContribInput(e.target.value)}
                  disabled={busy || !isOpen}
                />
                {!contribution && <p id="contrib-format" className="meta-txt">{amountHint}</p>}
                {contribution && crowdMinimum > 0n && <p id="crowd-minimum" className="meta-txt" role={belowCrowd ? "status" : undefined}>
                  {belowCrowd
                    ? `Under ${crowdMinimumLabel}, your wallet will not count toward the minimum crowd of ${raise.minContributors}.`
                    : `Put in at least ${crowdMinimumLabel} to count toward the minimum crowd of ${raise.minContributors}. This starting amount is random, so change it freely.`}
                </p>}
                {sameAsWrap && <p id="wrap-warning" className="meta-txt" role="status">
                  This matches the public wrap amount. Someone watching both transactions could guess your contribution.
                </p>}
              </div>
              <div className="row-wrap">
                <HintButton
                  type="button"
                  className="btn btn--primary btn--sm"
                  reason={!isOpen ? "Contributions are closed for this raise." : walletHint(busy, walletClient) || (!contribution && amountHint)}
                  onClick={runContribute}
                >
                  <Lock size={14} aria-hidden="true" />
                  <span>{isOpen ? "Encrypt and contribute" : "Sale closed"}</span>
                </HintButton>
              </div>
            </div>
          </StepperContent>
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
