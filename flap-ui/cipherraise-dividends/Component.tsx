"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Lock } from "lucide-react";
import type { ActionAvailabilityStage, Address, VaultComponentProps } from "@/src/sdk";
import { formatTokenAmount, handleTxError, isActionAvailableForPhase, readTaxVaultHostContext, useFlapSdk } from "@/src/sdk";
import { AddressLink, Alert, Button, Card, CardContent, CardHeader, CardTitle, ExternalLink, Metric, StatusBadge, TxButton, type TxButtonState } from "@/src/ui";
import { dividendVaultAbi } from "./VaultABI";

interface VaultFacts {
  launcher: Address;
  paysNative: boolean;
  shared: bigint;
}

type ClaimResult = "claimed" | "noTax" | "noRecord";

/** The vault counts money in units with six decimals, whatever the quote token uses. */
const UNIT_DECIMALS = 6;
const REFRESH_MS = 20_000;
/** A node can answer from just before the claim, so look again before saying nothing was recorded. */
const RECORD_READS = 5;
const RECORD_WAIT_MS = 2_000;
/** One past claim used slightly more gas than the node estimates, so ask for a fixed limit. Unused gas is not charged. */
const CLAIM_GAS = 3_000_000n;

const isZero = (value: string) => BigInt(value) === 0n;
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(() => resolve(), ms));

export default function CipherRaiseDividends(_props: VaultComponentProps) {
  const sdk = useFlapSdk();
  const { context, i18n } = sdk;
  const t = i18n.t;
  const [facts, setFacts] = useState<VaultFacts | null>(null);
  const [readFailed, setReadFailed] = useState(false);
  const [record, setRecord] = useState<{ wallet: string; claimed: boolean } | null>(null);
  const [outcome, setOutcome] = useState<{ wallet: string; result: ClaimResult } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [txState, setTxState] = useState<TxButtonState>("idle");

  const actionStage: ActionAvailabilityStage = "both";
  const host = readTaxVaultHostContext(context.host);
  const actionsAvailable = isActionAvailableForPhase(actionStage, host.marketPhase);
  const riskLevel = host.vaultInfo?.riskLevel ?? host.taxInfo?.vaultInfo?.riskLevel ?? null;
  const riskLabel =
    riskLevel === 1
      ? t("risk.low")
      : riskLevel === 2
        ? t("risk.lowMedium")
        : riskLevel === 3
          ? t("risk.medium")
          : riskLevel === 0
            ? t("risk.unverified")
            : riskLevel === null
              ? t("risk.missing")
              : t("risk.high");
  // A missing or unverified status calls for care. Red is for a contract that Flap has marked as high risk.
  const riskTone = riskLevel !== null && riskLevel >= 4 ? "danger" : riskLevel === null || riskLevel === 0 || riskLevel === 3 ? "warning" : "success";

  const errorMessages = useMemo(
    () => ({
      userRejected: t("errors.userRejected"),
      walletDisconnected: t("states.connectWallet"),
      wrongNetwork: t("errors.wrongNetwork"),
      insufficientFunds: t("errors.insufficientFunds"),
      simulationFailed: t("errors.refused"),
      reverted: t("errors.refused"),
      unknown: t("errors.unknown"),
    }),
    [t],
  );

  const readFacts = useCallback(async () => {
    const [launcher, quoteToken, shared] = await Promise.all([
      sdk.readContract<Address>({ contract: "vault", address: context.vaultAddress, abi: dividendVaultAbi, functionName: "launcher" }),
      sdk.readContract<Address>({ contract: "vault", address: context.vaultAddress, abi: dividendVaultAbi, functionName: "quoteToken" }),
      sdk.readContract<bigint>({ contract: "vault", address: context.vaultAddress, abi: dividendVaultAbi, functionName: "totalRevenueSynced" }),
    ]);
    return { launcher, paysNative: isZero(quoteToken), shared };
  }, [context.vaultAddress, sdk]);

  /** The vault keeps an encrypted record for a contributor who claimed, and none for any other wallet. */
  const readClaimed = useCallback(
    async (wallet: Address) => {
      const handle = await sdk.readContract<string>({
        contract: "vault",
        address: context.vaultAddress,
        abi: dividendVaultAbi,
        functionName: "claimedTax",
        args: [wallet],
      });
      return !isZero(handle);
    },
    [context.vaultAddress, sdk],
  );

  useEffect(() => {
    let active = true;
    const wallet = context.userAddress;
    const load = async () => {
      const [nextFacts, claimed] = await Promise.all([
        readFacts().catch(() => null),
        wallet ? readClaimed(wallet).catch(() => null) : null,
      ]);
      if (!active) return;
      setReadFailed(nextFacts === null);
      if (nextFacts) setFacts(nextFacts);
      if (wallet && claimed !== null) setRecord({ wallet, claimed });
    };
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [context.userAddress, readClaimed, readFacts]);

  async function claim() {
    const wallet = context.userAddress;
    if (!wallet) return;
    setError(null);
    setOutcome(null);
    try {
      setTxState("simulating");
      const simulation = await sdk.simulateContract({
        contract: "vault",
        address: context.vaultAddress,
        abi: dividendVaultAbi,
        functionName: "claim",
        args: [],
        gas: CLAIM_GAS,
      });
      setTxState("writing");
      const hash = await sdk.writeContract(simulation.request);
      setTxState("confirming");
      const receipt = await sdk.waitForTx(hash);
      if (receipt.status !== "success") {
        setError(t("errors.refused"));
        setTxState("failed");
        return;
      }
      let claimed = false;
      for (let attempt = 0; attempt < RECORD_READS && !claimed; attempt += 1) {
        if (attempt > 0) await wait(RECORD_WAIT_MS);
        claimed = await readClaimed(wallet).catch(() => false);
      }
      setRecord({ wallet, claimed });
      // Claiming first collects any waiting tax, so read the total again before explaining an empty claim.
      const nextFacts = await readFacts().catch(() => null);
      if (nextFacts) setFacts(nextFacts);
      setOutcome({ wallet, result: claimed ? "claimed" : nextFacts?.shared === 0n ? "noTax" : "noRecord" });
      setTxState("idle");
    } catch (nextError) {
      setError(handleTxError(nextError, errorMessages));
      setTxState("failed");
    }
  }

  const wallet = context.userAddress;
  const wrongNetwork = Boolean(wallet) && sdk.wallet.isWrongNetwork;
  const claimedBefore = record !== null && record.wallet === wallet && record.claimed;
  const shownOutcome = outcome !== null && outcome.wallet === wallet ? outcome : null;
  const outcomeText = { claimed: t("outcome.claimed"), noTax: t("outcome.noTax"), noRecord: t("outcome.noRecord") };
  const unit = facts?.paysNative ? t("units.native") : t("units.usd");
  const shared = facts ? `${formatTokenAmount(facts.shared, UNIT_DECIMALS, 2)} ${unit}` : "-";
  const busy = ["simulating", "writing", "confirming"].includes(txState);
  const busyLabel = txState === "simulating" ? t("actions.checking") : txState === "writing" ? t("actions.confirmInWallet") : t("actions.claiming");
  const claimLabel = claimedBefore ? t("actions.claimAgain") : t("actions.claim");
  const raiseUrl = facts ? `https://cipherraise.vercel.app/raise/${facts.launcher}` : null;

  return (
    <Card className="w-full rounded-[14px] border-white/10 bg-[#0b0d0e]">
      <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <CardTitle className="text-base sm:text-lg">{t("title")}</CardTitle>
          <StatusBadge tone={riskTone}>{riskLabel}</StatusBadge>
        </div>
        <p className="mt-2 max-w-[62ch] text-sm leading-6 text-[#a9b0b8]">{t("summary")}</p>
      </CardHeader>

      <CardContent className="space-y-4 p-4 pt-0 sm:p-5 sm:pt-0">
        {riskLevel === null ? <Alert tone="warning">{t("risk.missingNotice")}</Alert> : null}
        {readFailed ? <Alert tone="warning">{t("errors.readFailed")}</Alert> : null}

        <div className="grid gap-2 sm:grid-cols-2">
          <Metric label={t("labels.shared")} value={shared} hint={t("hints.shared")} />
          <Metric
            label={t("labels.yourShare")}
            value={
              <span className="inline-flex items-center gap-2">
                <Lock className="h-4 w-4 text-[#F5BD48]" aria-hidden="true" />
                {t("states.encrypted")}
              </span>
            }
            hint={t("hints.yourShare")}
          />
        </div>

        <div className="space-y-3">
          <p className="max-w-[62ch] text-sm leading-6 text-[#d4d8dc]">{claimedBefore ? t("notices.claimedBefore") : t("notices.whoHasShare")}</p>
          {facts?.shared === 0n ? <p className="max-w-[62ch] text-sm leading-6 text-[#F5BD48]">{t("notices.noTaxYet")}</p> : null}
          {!wallet ? (
            <>
              <p className="text-sm text-[#d4d8dc]">{t("states.connectWallet")}</p>
              <Button className="w-full sm:w-auto" data-connect-wallet="" onClick={() => sdk.wallet.connect()}>
                {t("actions.connect")}
              </Button>
            </>
          ) : wrongNetwork ? (
            <Button
              className="w-full sm:w-auto"
              loading={sdk.wallet.isSwitchingChain}
              onClick={() => void sdk.wallet.switchChain().catch((nextError) => setError(handleTxError(nextError, errorMessages)))}
            >
              {t("actions.switchNetwork")}
            </Button>
          ) : (
            <TxButton
              className="w-full sm:w-auto"
              state={txState}
              idleLabel={claimLabel}
              onClick={() => void claim()}
              disabled={!actionsAvailable || !facts || busy}
            >
              {busy ? busyLabel : claimLabel}
            </TxButton>
          )}
          {wrongNetwork ? <p className="text-sm text-[#a9b0b8]">{t("errors.wrongNetwork")}</p> : null}
          <div aria-live="polite" className="space-y-3">
            {error ? <Alert tone="danger">{error}</Alert> : null}
            {shownOutcome ? (
              <Alert tone={shownOutcome.result === "claimed" ? "success" : "warning"}>{outcomeText[shownOutcome.result]}</Alert>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/10 pt-3 text-sm text-[#a9b0b8]">
          {raiseUrl ? (
            <ExternalLink url={raiseUrl} locale={i18n.locale}>
              {t("links.seeAmount")}
            </ExternalLink>
          ) : null}
          <AddressLink address={context.vaultAddress} explorerBaseUrl={context.explorerBaseUrl} label={t("links.vault")} />
        </div>
        <p className="text-xs leading-5 text-[#8b929a]">{t("notices.publicNote")}</p>
      </CardContent>
    </Card>
  );
}
