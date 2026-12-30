"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, ArrowRight, Lock, RefreshCcw, ShieldAlert, Wallet } from "lucide-react";
import type { Address, VaultComponentProps } from "@/src/sdk";
import {
  erc20Abi,
  formatTokenAmount,
  handleTxError,
  isActionAvailableForPhase,
  readTaxVaultHostContext,
  useFlapSdk,
} from "@/src/sdk";
import {
  AddressLink,
  Alert,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  DetailTile,
  Metric,
  StatusBadge,
  TxButton,
  type TxButtonState,
} from "@/src/ui";
import { crowdTaxVaultAbi } from "./VaultABI";

const isZeroAddress = (value?: string | null) => !value || /^0x0{40}$/i.test(value);

interface VaultTelemetry {
  launcher: Address;
  quoteToken: Address;
  cQuote: Address;
  revealedTotal: bigint;
  totalRevenueSynced: bigint;
  accRevenuePerUnit: bigint;
  vaultVersion: string;
  pendingUnderlying: bigint | null;
  quoteDecimals: number;
}

export default function CipherraiseCrowdTaxVault(_props: VaultComponentProps) {
  const sdk = useFlapSdk();
  const { context, i18n } = sdk;
  const t = i18n.t;

  const [telemetry, setTelemetry] = useState<VaultTelemetry | null>(null);
  const [loading, setLoading] = useState(true);
  const [readError, setReadError] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [syncState, setSyncState] = useState<TxButtonState>("idle");
  const [usingPreviewData, setUsingPreviewData] = useState(false);

  const previewFixture = context.extraConfig?.previewFixture === true;
  const host = readTaxVaultHostContext(context.host);
  const marketPhase = host.marketPhase;
  const actionsAvailable = isActionAvailableForPhase("both", marketPhase);
  const marketPhaseLabel =
    marketPhase === "internal-market"
      ? t("states.marketPhaseInternal")
      : marketPhase === "dex-listed"
        ? t("states.marketPhaseDexListed")
        : t("states.marketPhaseUnknown");

  const riskLevel = host.vaultInfo?.riskLevel ?? host.taxInfo?.vaultInfo?.riskLevel ?? null;
  const riskLabel =
    riskLevel === 1
      ? t("states.riskLow")
      : riskLevel === 2
        ? t("states.riskLowMedium")
        : riskLevel === 3
          ? t("states.riskMedium")
          : riskLevel === 4
            ? t("states.riskHigh")
            : riskLevel === 0
              ? t("states.riskUnverified")
              : t("states.riskMissing");
  const riskTone = riskLevel === null || riskLevel === 0 || riskLevel >= 4 ? "danger" : riskLevel >= 3 ? "warning" : "success";

  const txErrorMessages = useMemo(
    () => ({
      userRejected: t("errors.userRejected"),
      walletDisconnected: t("errors.walletDisconnected"),
      insufficientFunds: t("errors.insufficientFunds"),
      simulationFailed: t("errors.simulationFailed"),
      reverted: t("errors.txReverted"),
      unknown: t("errors.txFailed"),
    }),
    [t],
  );

  const applyPreviewFixture = useCallback(() => {
    setTelemetry({
      launcher: context.vaultAddress,
      quoteToken: `0x${"0".repeat(40)}` as Address,
      cQuote: context.tokenAddress,
      revealedTotal: 2_500_000_000n,
      totalRevenueSynced: 48_250_000n,
      accRevenuePerUnit: 19_300_000n,
      vaultVersion: "v2.1.1",
      pendingUnderlying: null,
      quoteDecimals: 18,
    });
    setUsingPreviewData(true);
    setReadError(null);
    setLoading(false);
  }, [context.tokenAddress, context.vaultAddress]);

  const loadData = useCallback(async () => {
    if (previewFixture) {
      applyPreviewFixture();
      return;
    }
    setLoading(true);
    try {
      const [launcher, quoteToken, cQuote, revealedTotal, totalRevenueSynced, accRevenuePerUnit, vaultVersion] =
        await Promise.all([
          sdk.readContract<Address>({
            contract: "vault",
            address: context.vaultAddress,
            abi: crowdTaxVaultAbi,
            functionName: "launcher",
          }),
          sdk.readContract<Address>({
            contract: "vault",
            address: context.vaultAddress,
            abi: crowdTaxVaultAbi,
            functionName: "quoteToken",
          }),
          sdk.readContract<Address>({
            contract: "vault",
            address: context.vaultAddress,
            abi: crowdTaxVaultAbi,
            functionName: "cQuote",
          }),
          sdk.readContract<bigint>({
            contract: "vault",
            address: context.vaultAddress,
            abi: crowdTaxVaultAbi,
            functionName: "revealedTotal",
          }),
          sdk.readContract<bigint>({
            contract: "vault",
            address: context.vaultAddress,
            abi: crowdTaxVaultAbi,
            functionName: "totalRevenueSynced",
          }),
          sdk.readContract<bigint>({
            contract: "vault",
            address: context.vaultAddress,
            abi: crowdTaxVaultAbi,
            functionName: "accRevenuePerUnit",
          }),
          sdk.readContract<string>({
            contract: "vault",
            address: context.vaultAddress,
            abi: crowdTaxVaultAbi,
            functionName: "version",
          }).catch(() => "v2.1.1"),
        ]);

      let pendingUnderlying: bigint | null = null;
      let quoteDecimals = 18;
      if (quoteToken && !isZeroAddress(quoteToken)) {
        const [bal, dec] = await Promise.all([
          sdk.readContract<bigint>({
            contract: "token",
            address: quoteToken,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [context.vaultAddress],
          }).catch(() => null),
          sdk.readContract<number>({
            contract: "token",
            address: quoteToken,
            abi: erc20Abi,
            functionName: "decimals",
          }).catch(() => 18),
        ]);
        pendingUnderlying = bal;
        quoteDecimals = Number(dec);
      }

      setTelemetry({
        launcher,
        quoteToken,
        cQuote,
        revealedTotal,
        totalRevenueSynced,
        accRevenuePerUnit,
        vaultVersion,
        pendingUnderlying,
        quoteDecimals,
      });
      setUsingPreviewData(false);
      setReadError(null);
    } catch {
      setTelemetry(null);
      setUsingPreviewData(false);
      setReadError(t("errors.readFailed"));
    } finally {
      setLoading(false);
    }
  }, [applyPreviewFixture, context.vaultAddress, previewFixture, sdk, t]);

  useEffect(() => {
    void loadData();
    const timer = setInterval(() => {
      void loadData();
    }, 20_000);
    return () => clearInterval(timer);
  }, [loadData]);

  const actionReason = previewFixture
    ? t("messages.previewDisabled")
    : !context.userAddress
      ? t("states.walletRequired")
      : sdk.wallet.isWrongNetwork
        ? t("states.wrongNetwork", undefined, { chain: sdk.wallet.requiredChainLabel })
        : !actionsAvailable
          ? t("states.actionsUnavailable")
          : null;

  const syncDisabled = previewFixture || !context.userAddress || sdk.wallet.isWrongNetwork || !actionsAvailable;

  async function onSyncRevenue() {
    setTxError(null);
    if (previewFixture) {
      setTxError(t("messages.previewDisabled"));
      return;
    }
    setSyncState("confirming");
    try {
      const hash = await sdk.writeContract({
        contract: "vault",
        address: context.vaultAddress,
        abi: crowdTaxVaultAbi,
        functionName: "syncRevenue",
      });
      await sdk.waitForTx(hash);
      sdk.notify.success(t("messages.syncSuccess"));
      await loadData();
      setSyncState("idle");
    } catch (err) {
      setTxError(handleTxError(err, txErrorMessages));
      setSyncState("failed");
    }
  }

  const syncedFormatted = telemetry ? formatTokenAmount(telemetry.totalRevenueSynced, 6, 4) : t("states.unavailable");
  const revealedFormatted = telemetry ? formatTokenAmount(telemetry.revealedTotal, 6, 2) : t("states.unavailable");
  const pendingFormatted = !telemetry
    ? t("states.unavailable")
    : isZeroAddress(telemetry.quoteToken)
      ? t("states.nativeQuote")
      : telemetry.pendingUnderlying !== null
        ? formatTokenAmount(telemetry.pendingUnderlying, telemetry.quoteDecimals, 4)
        : t("states.unavailable");
  const claimCopy = telemetry?.launcher && !previewFixture
    ? t("notices.claimOnApp", undefined, { launcher: telemetry.launcher })
    : t("notices.claimOnAppNoLauncher");

  return (
    <div className="w-full space-y-3 sm:space-y-4">
      <Card className="overflow-hidden rounded-[18px] border-white/10 bg-gradient-to-b from-[#0e141d] to-[#070b11] shadow-[0_20px_70px_-38px_rgba(76,141,255,0.65)]">
        <CardHeader className="p-4 pb-3 sm:p-5 sm:pb-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#4c8dff]" />
                <CardTitle className="text-base sm:text-lg">{t("title")}</CardTitle>
                <StatusBadge tone="neutral">{t("badges.taxVault")}</StatusBadge>
                {usingPreviewData ? <StatusBadge tone="warning">{t("badges.previewData")}</StatusBadge> : null}
              </div>
              <p className="max-w-2xl text-sm font-medium leading-6 text-[#7c8899]">{t("subtitle")}</p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <StatusBadge tone={riskTone}>{riskLabel}</StatusBadge>
              <StatusBadge tone="neutral">{marketPhaseLabel}</StatusBadge>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3 p-4 pt-0 sm:space-y-4 sm:p-5 sm:pt-0">
          {/* Risk status and core chain context appear in the first business row */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
            <Metric
              label={t("labels.riskStatus")}
              value={riskLabel}
              hint={t("labels.hostRisk")}
              tone={riskTone === "success" ? "success" : "warning"}
            />
            <Metric label={t("labels.chain")} value={String(context.chainId)} hint={t("labels.runtimeChain")} tone="primary" />
            <Metric label={t("labels.marketPhase")} value={marketPhaseLabel} hint={host.renderSurface} />
          </div>

          {riskLevel === null ? (
            <Alert tone="danger">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{t("notices.riskMissing")}</span>
              </div>
            </Alert>
          ) : null}

          <div className="rounded-[14px] border border-white/10 bg-black/25 p-3 sm:rounded-[16px] sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold text-[#eaf1f8]">{t("sections.mechanism")}</span>
              <span className="font-mono text-xs text-[#7c8899]">
                {t("labels.vaultVersion")}: {telemetry?.vaultVersion ?? t("states.unavailable")}
              </span>
            </div>
            <div className="mt-3 flex items-stretch gap-1.5 sm:gap-2">
              <div className="min-w-0 flex-1 rounded-[10px] border border-white/10 bg-white/[0.03] px-2 py-2 text-center">
                <div className="truncate text-xs font-semibold text-[#eaf1f8]">{t("flow.taxes")}</div>
                <div className="mt-0.5 truncate text-[10px] text-[#7c8899]">{t("flow.taxesDetail")}</div>
              </div>
              <div className="grid place-items-center text-[#4c8dff]">
                <ArrowRight className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1 rounded-[10px] border border-white/10 bg-white/[0.03] px-2 py-2 text-center">
                <div className="truncate text-xs font-semibold text-[#eaf1f8]">{t("flow.wrap")}</div>
                <div className="mt-0.5 truncate text-[10px] text-[#7c8899]">{t("flow.wrapDetail")}</div>
              </div>
              <div className="grid place-items-center text-[#4c8dff]">
                <ArrowRight className="h-4 w-4" />
              </div>
              <div className="min-w-0 flex-1 rounded-[10px] border border-white/10 bg-white/[0.03] px-2 py-2 text-center">
                <div className="truncate text-xs font-semibold text-[#eaf1f8]">{t("flow.claim")}</div>
                <div className="mt-0.5 truncate text-[10px] text-[#7c8899]">{t("flow.claimDetail")}</div>
              </div>
            </div>
            <p className="mt-3 text-xs leading-5 text-[#7c8899] sm:text-sm">{t("flow.description")}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <DetailTile
              icon={<Activity className="h-4 w-4" />}
              label={t("labels.totalSynced")}
              value={loading && !telemetry ? t("states.loading") : syncedFormatted}
              detail={t("labels.totalSyncedHint")}
              tone="muted"
            />
            <DetailTile
              icon={<Activity className="h-4 w-4" />}
              label={t("labels.pendingTax")}
              value={loading && !telemetry ? t("states.loading") : pendingFormatted}
              detail={t("labels.pendingTaxHint")}
              tone="muted"
            />
            <DetailTile
              icon={<Activity className="h-4 w-4" />}
              label={t("labels.accPerUnit")}
              value={telemetry ? telemetry.accRevenuePerUnit.toString() : t("states.unavailable")}
              detail={t("labels.accPerUnitHint")}
              tone="muted"
            />
            <DetailTile
              icon={<Activity className="h-4 w-4" />}
              label={t("labels.revealedTotal")}
              value={loading && !telemetry ? t("states.loading") : revealedFormatted}
              detail={t("labels.revealedTotalHint")}
              tone="muted"
            />
          </div>

          {readError ? <Alert tone="warning">{readError}</Alert> : null}

          <div className="grid grid-cols-1 overflow-hidden rounded-[14px] border border-white/10 sm:grid-cols-2 lg:grid-cols-4">
            <div className="min-w-0 border-b border-white/10 bg-[#0e141d] p-3 lg:border-b-0 lg:border-r">
              <div className="truncate text-xs font-medium text-[#7c8899]">{t("labels.vault")}</div>
              <div className="mt-1.5 min-w-0 text-sm font-semibold text-[#eaf1f8]">
                <AddressLink address={context.vaultAddress} explorerBaseUrl={context.explorerBaseUrl} />
              </div>
            </div>
            <div className="min-w-0 border-b border-white/10 bg-[#0e141d] p-3 sm:border-l lg:border-b-0 lg:border-r">
              <div className="truncate text-xs font-medium text-[#7c8899]">{t("labels.launcher")}</div>
              <div className="mt-1.5 min-w-0 text-sm font-semibold text-[#eaf1f8]">
                {telemetry?.launcher ? (
                  <AddressLink address={telemetry.launcher} explorerBaseUrl={context.explorerBaseUrl} />
                ) : (
                  t("states.unavailable")
                )}
              </div>
            </div>
            <div className="min-w-0 border-b border-white/10 bg-[#0e141d] p-3 sm:border-b-0 lg:border-r">
              <div className="truncate text-xs font-medium text-[#7c8899]">{t("labels.cQuote")}</div>
              <div className="mt-1.5 min-w-0 text-sm font-semibold text-[#eaf1f8]">
                {telemetry?.cQuote ? (
                  <AddressLink address={telemetry.cQuote} explorerBaseUrl={context.explorerBaseUrl} />
                ) : (
                  t("states.unavailable")
                )}
              </div>
            </div>
            <div className="min-w-0 bg-[#0e141d] p-3 sm:border-l">
              <div className="truncate text-xs font-medium text-[#7c8899]">{t("labels.walletState")}</div>
              <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-[#eaf1f8]">
                <Wallet className="h-3.5 w-3.5 text-[#4c8dff]" />
                <span className="truncate">{context.userAddress ? t("states.walletConnected") : t("states.walletRequired")}</span>
              </div>
            </div>
          </div>

          <div className="rounded-[14px] border border-white/10 bg-black/30 p-3 sm:rounded-[16px] sm:p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-sm font-semibold text-[#eaf1f8]">{t("sections.primaryAction")}</div>
                <p className="mt-1 text-xs leading-5 text-[#7c8899]">{actionReason ?? t("notices.syncDescription")}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="secondary" onClick={() => void loadData()} className="h-10 rounded-xl">
                  <RefreshCcw className="h-4 w-4" />
                  {t("actions.refresh")}
                </Button>
                {sdk.wallet.isWrongNetwork && context.userAddress ? (
                  <Button type="button" onClick={() => void sdk.wallet.switchChain()} className="h-10 rounded-xl">
                    {t("actions.switchNetwork")}
                  </Button>
                ) : (
                  <TxButton
                    state={syncState}
                    disabled={syncDisabled}
                    onClick={() => void onSyncRevenue()}
                    idleLabel={t("actions.syncRevenue")}
                    className="h-10 rounded-xl"
                  />
                )}
              </div>
            </div>
            {txError ? <Alert tone="danger" className="mt-3">{txError}</Alert> : null}
          </div>

          <div className="rounded-[14px] border border-[#4c8dff]/30 bg-[#4c8dff]/10 p-3 sm:p-4">
            <div className="flex items-start gap-2">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#c8dcff]" />
              <div className="min-w-0 space-y-1 text-xs leading-5 text-[#c8dcff] sm:text-sm">
                <div className="font-semibold text-[#eaf1f8]">{t("sections.claimGuide")}</div>
                <p className="break-words">{claimCopy}</p>
                <p className="text-[#9bb8e8]">{t("notices.privacyNote")}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
