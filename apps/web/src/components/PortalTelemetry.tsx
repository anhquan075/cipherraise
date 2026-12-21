import { HintButton } from "./HintButton";
import { useCallback, useEffect, useState } from "react";
import { formatEther } from "viem";
import { RefreshCw, ExternalLink } from "lucide-react";
import {
  addressUrl,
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
  error?: string;
}

export function PortalTelemetry() {
  const [rows, setRows] = useState<ChainTelemetry[]>([]);
  const [launcherSpec, setLauncherSpec] = useState<string>();
  const [vaultSpec, setVaultSpec] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const loadTelemetry = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    const clients = await import("../lib/public-reads").catch(() => null);
    if (!clients) {
      setLoadFailed(true);
      setLoading(false);
      return;
    }
    const { testnetClient, mainnetClient } = clients;

    const fetchPortal = async (
      client: typeof testnetClient | typeof mainnetClient,
      chainId: 56 | 97,
      label: string
    ): Promise<ChainTelemetry> => {
      try {
        const [portalVersion, fee, flags, blockNumber] = await Promise.all([
          client.readContract({ address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "version" }),
          client.readContract({ address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" }),
          client.readContract({ address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "featureFlags" }),
          client.getBlockNumber(),
        ]);
        return {
          chainId,
          label,
          portalVersion,
          saltLockFee: `${formatEther(fee)} BNB`,
          featureFlags: flags === 0n ? "0 (open)" : flags.toString(),
          blockNumber: blockNumber.toLocaleString("en-US"),
        };
      } catch (err) {
        return {
          chainId,
          label,
          portalVersion: "unavailable",
          saltLockFee: "unavailable",
          featureFlags: "unavailable",
          blockNumber: "unavailable",
          error: describeError(err, "RPC request failed"),
        };
      }
    };

    const [t97, m56, lSpec, vSpec] = await Promise.all([
      fetchPortal(testnetClient, 97, "BSC Testnet"),
      fetchPortal(mainnetClient, 56, "BSC Mainnet"),
      testnetClient
        .readContract({
          address: LAUNCHER_FACTORY_ADDRESS,
          abi: LAUNCHER_FACTORY_ABI,
          functionName: "factorySpecVersion",
        })
        .catch(() => "unavailable"),
      testnetClient
        .readContract({
          address: VAULT_FACTORY_ADDRESS,
          abi: VAULT_FACTORY_ABI,
          functionName: "factorySpecVersion",
        })
        .catch(() => "unavailable"),
    ]);

    setRows([t97, m56]);
    setLauncherSpec(lSpec);
    setVaultSpec(vSpec);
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
          <p className="meta-txt">CipherRaise uses <strong className="net__highlight">BSC Testnet</strong>. Mainnet is shown for comparison.</p>
        </div>
        <HintButton type="button" className="btn btn--ghost btn--sm"
          onClick={loadFailed ? () => window.location.reload() : loadTelemetry}
          reason={loading && "Wait for the Portal data to refresh."}>
          <RefreshCw size={14} aria-hidden="true" />
          <span>{loadFailed ? "Reload page" : loading ? "Refreshing" : "Refresh"}</span>
        </HintButton>
      </div>

      {loadFailed ? (
        <div className="stack-xs">
          <p role="alert">Live data is unavailable. Reload the page or inspect the Portal on BscScan.</p>
          <div className="row-wrap">
            {([97, 56] as const).map(id => (
              <a key={id} href={addressUrl(PORTAL_ADDRESS, id)} target="_blank" rel="noreferrer" className="accent-link row-wrap">
                {id === 97 ? "BSC Testnet" : "BSC Mainnet"} Portal <ExternalLink size={14} aria-hidden="true" />
              </a>
            ))}
          </div>
        </div>
      ) : rows.length === 0 ? (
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

      {!loadFailed && rows.length > 0 && <dl className="net__specs meta-txt num">
        <div>
          <dt>Launcher spec</dt>
          <dd>{launcherSpec}</dd>
        </div>
        <div>
          <dt>Vault spec</dt>
          <dd>{vaultSpec}</dd>
        </div>
      </dl>}
    </div>
  );
}
