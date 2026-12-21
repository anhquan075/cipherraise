import { HintButton } from "./HintButton";
import { useCallback, useEffect, useState } from "react";
import { createClient, formatEther } from "viem";
import { getBlockNumber, getChainId, readContract } from "viem/actions";
import { RefreshCw, ExternalLink } from "lucide-react";
import { createDynamicRpcTransport } from "../lib/nym-transport";
import {
  addressUrl,
  BSC_MAINNET_RPC,
  BSC_TESTNET_RPC,
  LAUNCHER_FACTORY_ABI,
  LAUNCHER_FACTORY_ADDRESS,
  PORTAL_ABI,
  PORTAL_ADDRESS,
  shortHex,
  VAULT_FACTORY_ABI,
  VAULT_FACTORY_ADDRESS,
} from "../lib/contracts";
import { describeError } from "../lib/friendly-error";

interface ChainTelemetry {
  chainId: 56 | 97;
  label: string;
  portalVersion: string;
  saltLockFee: string;
  featureFlags: string;
  blockNumber: string;
  launcherSpec?: string;
  vaultSpec?: string;
  error?: string;
}

async function fetchPortal(chainId: 56 | 97): Promise<ChainTelemetry> {
  const testnet = chainId === 97;
  const label = testnet ? "BSC Testnet" : "BSC Mainnet";
  const client = createClient({
    transport: createDynamicRpcTransport(testnet ? BSC_TESTNET_RPC : BSC_MAINNET_RPC, {
      batch: true, retryCount: 0,
    }),
  });
  const portal = { address: PORTAL_ADDRESS, abi: PORTAL_ABI };
  try {
    const [network, portalVersion, fee, flags, block, launcherSpec, vaultSpec] = await Promise.all([
      getChainId(client),
      readContract(client, { ...portal, functionName: "version" }),
      readContract(client, { ...portal, functionName: "SALT_LOCK_FEE" }),
      readContract(client, { ...portal, functionName: "featureFlags" }),
      getBlockNumber(client),
      testnet && readContract(client, {
        address: LAUNCHER_FACTORY_ADDRESS, abi: LAUNCHER_FACTORY_ABI, functionName: "factorySpecVersion",
      }).catch(() => "unavailable"),
      testnet && readContract(client, {
        address: VAULT_FACTORY_ADDRESS, abi: VAULT_FACTORY_ABI, functionName: "factorySpecVersion",
      }).catch(() => "unavailable"),
    ]);
    if (network !== chainId) throw new Error(`Wrong network. Expected ${label}.`);
    return {
      chainId, label, portalVersion,
      saltLockFee: `${formatEther(fee)} BNB`,
      featureFlags: flags === 0n ? "0 (open)" : flags.toString(),
      blockNumber: block.toLocaleString("en-US"),
      launcherSpec: launcherSpec || undefined,
      vaultSpec: vaultSpec || undefined,
    };
  } catch (err) {
    return {
      chainId, label, portalVersion: "unavailable", saltLockFee: "unavailable",
      featureFlags: "unavailable", blockNumber: "unavailable",
      error: describeError(err, "RPC request failed"),
    };
  }
}

export function PortalTelemetry() {
  const [rows, setRows] = useState<ChainTelemetry[]>([]);
  const [loading, setLoading] = useState(false);
  const testnet = rows[0];

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    setRows(await Promise.all([fetchPortal(97), fetchPortal(56)]));
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadTelemetry();
  }, [loadTelemetry]);

  return (
    <div className="well stack-md" data-testid="portal-telemetry">
      <div className="row-between">
        <div className="stack-xs">
          <h3>Network comparison</h3>
          <p className="meta-txt"><strong className="net__highlight">BSC Testnet</strong> · Mainnet for comparison only</p>
        </div>
        <HintButton type="button" className="btn btn--ghost btn--sm"
          onClick={loadTelemetry}
          reason={loading && "Wait for the Portal data to refresh."}>
          <RefreshCw size={14} aria-hidden="true" />
          <span>{loading ? "Refreshing" : "Refresh"}</span>
        </HintButton>
      </div>

      {rows.length === 0 ? (
        <p role="status">Reading both chains…</p>
      ) : (
        <div className="net-grid">
          {rows.map((row) => (
            <section key={row.chainId} className="net" data-network={row.chainId} aria-label={`${row.label} Portal`}>
              <header className="net__head">
                <h4 className="net__name num">
                  {row.label} ({row.chainId})
                </h4>
                <a href={addressUrl(PORTAL_ADDRESS, row.chainId)} target="_blank" rel="noreferrer" className="accent-link row-wrap">
                  <span>Portal {shortHex(PORTAL_ADDRESS)}</span>
                  <ExternalLink size={12} aria-hidden="true" />
                </a>
              </header>
              {row.error && (
                <p className="err-txt meta-txt" role="alert">
                  {row.error}
                </p>
              )}
              <dl className="net__list">
                <div>
                  <dt>Portal version</dt>
                  <dd className="num">{row.portalVersion}</dd>
                </div>
                <div>
                  <dt>Salt lock fee</dt>
                  <dd className="num" data-highlight={!row.error}>{row.saltLockFee}</dd>
                </div>
                <div>
                  <dt>Feature flags</dt>
                  <dd className="num">{row.featureFlags}</dd>
                </div>
                <div>
                  <dt>Latest block</dt>
                  <dd className="num" data-highlight={!row.error}>{row.blockNumber}</dd>
                </div>
              </dl>
            </section>
          ))}
        </div>
      )}

      {testnet && !testnet.error && <dl className="net__specs meta-txt num">
        <div>
          <dt>Launcher spec</dt>
          <dd>{testnet.launcherSpec}</dd>
        </div>
        <div>
          <dt>Vault spec</dt>
          <dd>{testnet.vaultSpec}</dd>
        </div>
      </dl>}
    </div>
  );
}
