import { useState } from "react";
import { Lock, ShieldCheck } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { parseEther } from "viem";
import { bscTestnet } from "wagmi/chains";
import { CQUOTE_ABI, ERC20_ABI, WBNB_ABI, WBNB_ADDRESS, txUrl } from "../lib/contracts";
import { encryptUint64Value, parseUnits6 } from "../lib/zama";
import type { RaiseSnapshot } from "./RaiseStatus";
import { Stepper, StepperContent, StepperItem, StepperTrigger } from "./Stepper";
import { describeError } from "../lib/friendly-error";
import { waitForSuccess } from "../lib/wait-for-success";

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
  const mintable = !raise.isNativeQuote && !isWbnb;
  // Small default amounts only for the OpenFour raise (an ERC-20 WBNB quote); the Flap presets keep their own defaults.
  const smallDefaults = isWbnb && !raise.isNativeQuote;
  const [wrapInput, setWrapInput] = useState(smallDefaults ? "0.01" : "100");
  const [contribInput, setContribInput] = useState(smallDefaults ? "0.004" : "50");
  const [status, setStatus] = useState("");
  const [lastHash, setLastHash] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [currentStep, setCurrentStep] = useState(1);
  const [wrapped, setWrapped] = useState(false);
  const [contributed, setContributed] = useState(false);

  const isOpen = raise.state === 0;

  const runMintTestUsd = async () => {
    if (!walletClient || !publicClient || !address || !mintable) return;
    setBusy(true);
    setStatus("Minting 2,000 test USD to your wallet...");
    try {
      const hash = await walletClient.writeContract({
        address: raise.underlyingToken,
        abi: ERC20_ABI,
        functionName: "mint",
        args: [address, parseEther("2000")],
        account: address,
        chain: bscTestnet,
        gas: 200_000n,
      });
      setLastHash(hash);
      await waitForSuccess(publicClient, hash);
      setStatus("Minted 2,000 test USD cleanly.");
    } catch (err) {
      setStatus(describeError(err, "Mint failed"));
    } finally {
      setBusy(false);
    }
  };

  const runWrap = async () => {
    if (!walletClient || !publicClient || !address) return;
    setBusy(true);
    try {
      const rawWei = parseEther(wrapInput.trim());
      if (depositFirst) {
        setStatus("Depositing BNB into WBNB...");
        const depHash = await walletClient.writeContract({
          address: raise.underlyingToken,
          abi: WBNB_ABI,
          functionName: "deposit",
          value: rawWei,
          account: address,
          chain: bscTestnet,
          gas: 120_000n,
        });
        setLastHash(depHash);
        await waitForSuccess(publicClient, depHash);
      }
      const allowance = await publicClient.readContract({
        address: raise.underlyingToken,
        abi: ERC20_ABI,
        functionName: "allowance",
        args: [address, raise.cQuote],
      });
      if (allowance < rawWei) {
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
        setLastHash(appHash);
        await waitForSuccess(publicClient, appHash);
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
      setLastHash(wrapHash);
      await waitForSuccess(publicClient, wrapHash);
      setStatus(`Wrapped cleanly into c${raise.quoteSymbol}. Ready for step 2.`);
      setWrapped(true);
      setCurrentStep(2);
      onSuccess();
    } catch (err) {
      setStatus(describeError(err, "Wrap transaction failed"));
    } finally {
      setBusy(false);
    }
  };

  const runContribute = async () => {
    if (!walletClient || !publicClient || !address) return;
    setBusy(true);
    try {
      const units6 = parseUnits6(contribInput);
      const { encryptedValue, inputProof } = await encryptUint64Value({
        publicClient,
        walletClient,
        contractAddress: raise.cQuote,
        userAddress: address,
        valueUnits6: units6,
        onProgress: setStatus,
      });
      setStatus("Sending encrypted transfer-with-callback to launcher...");
      const hash = await walletClient.writeContract({
        address: raise.cQuote,
        abi: CQUOTE_ABI,
        functionName: "confidentialTransferAndCall",
        args: [raise.address, encryptedValue, inputProof, "0x"],
        account: address,
        chain: bscTestnet,
        gas: 3_500_000n,
      });
      setLastHash(hash);
      await waitForSuccess(publicClient, hash);
      setContributed(true);
      setStatus(
        "Encrypted contribution mined. Decrypt My contribution below to verify acceptance vs silent cap/balance refund."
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
        <h3>Guided confidential contribution</h3>
        <p className="meta-txt">
          Wrap public tokens in step 1, then send an encrypted amount in step 2 with no operator approval. Wrapping
          earlier and in a round amount larger than your deposit avoids linking your wrap size to your bid.
        </p>
      </div>

      <Stepper value={currentStep} onValueChange={setCurrentStep} label="Contribution steps" followScroll>
        <StepperItem step={1} completed={wrapped}>
          <StepperTrigger>Step 1: wrap quote tokens</StepperTrigger>
          <StepperContent>
            <div className="stack-sm">
              <div className="field-group">
                <label htmlFor="wrap-amt" className="meta-txt">
                  Amount ({raise.quoteSymbol})
                </label>
                <input
                  id="wrap-amt"
                  type="text"
                  className="input num"
                  value={wrapInput}
                  onChange={(e) => setWrapInput(e.target.value)}
                />
              </div>
              <div className="row-wrap">
                {mintable && (
                  <button type="button" className="btn btn--secondary btn--sm" disabled={busy || !address} onClick={runMintTestUsd}>
                    Mint 2,000 test USD
                  </button>
                )}
                <button type="button" className="btn btn--secondary btn--sm" disabled={busy || !address} onClick={runWrap}>
                  <ShieldCheck size={14} aria-hidden="true" />
                  <span>Wrap to c{raise.quoteSymbol}</span>
                </button>
              </div>
            </div>
          </StepperContent>
        </StepperItem>

        <StepperItem step={2} completed={contributed} last>
          <StepperTrigger>Step 2: send encrypted contribution</StepperTrigger>
          <StepperContent>
            <div className="stack-sm">
              <div className="field-group">
                <label htmlFor="contrib-amt" className="meta-txt">
                  Confidential amount (6 decimals)
                </label>
                <input
                  id="contrib-amt"
                  type="text"
                  className="input num"
                  value={contribInput}
                  onChange={(e) => setContribInput(e.target.value)}
                  disabled={!isOpen}
                />
              </div>
              <div className="row-wrap">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  disabled={busy || !address || !isOpen}
                  onClick={runContribute}
                >
                  <Lock size={14} aria-hidden="true" />
                  <span>{isOpen ? "Encrypt and contribute" : "Sale closed"}</span>
                </button>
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
              View transaction {lastHash}
            </a>
          )}
        </div>
      )}
    </div>
  );
}
