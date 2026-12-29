import { Hint, HintButton } from "../components/HintButton";
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Ban, Calculator, Eye, Plus, Search, Signature } from "lucide-react";
import { AccessPreview } from "../components/AccessPreview";
import { AuditedExample } from "../components/AuditedExample";
import { FactStrip } from "../components/FactStrip";
import { usePageMeta } from "../lib/use-page-meta";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, zeroAddress, type Address, type Hex } from "viem";
import { bscTestnet } from "wagmi/chains";
import { LAUNCHER_ABI, addressUrl, shortHex } from "../lib/contracts";
import { auditedRun, withRecordedWallets } from "../lib/audited-run";
import { scanContributedWallets, type ContributedScan } from "../lib/launcher-events";
import { checkLauncherInput } from "../lib/launcher-address";
import { decryptUserHandles, formatUnits6 } from "../lib/zama";
import { hasPriceLimits } from "../lib/price-limit";
import { describeError } from "../lib/friendly-error";
import { ConnectPrompt } from "../components/ConnectPrompt";

interface AuditedRaise {
  name: string;
  symbol: string;
  auditor: Address;
  priced: boolean;
}

interface Row {
  wallet: Address;
  handle?: Hex;
  amount?: bigint;
}

/** Asks for a launcher address, then opens its auditor view. */
function LauncherPicker() {
  const navigate = useNavigate();
  const [value, setValue] = useState("");
  const input = checkLauncherInput(value);
  const valid = input.status === "valid";

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) navigate(`/auditor/${input.address}`);
  };

  return (
    <div className="section-pad-tight">
      <div className="container auditor-lookup">
        <header className="stack-sm">
          <h1>Auditor view</h1>
          <FactStrip label="Auditor permissions" items={[
            [Search, "Wallet-free lookup"],
            [Signature, "Named auditor signs to decrypt"],
            [Ban, "Read only · Cannot move funds"],
          ]} />
        </header>
        <form className="wb-section" onSubmit={submit} data-testid="auditor-picker">
          <label className="stack-xs">
            <span className="label-txt">Launcher address</span>
            <input
              className="input num"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              aria-invalid={!!value.trim() && !valid}
              aria-describedby="launcher-help"
              placeholder="Raise link or 0x..."
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <p id="launcher-help" className="meta-txt" role="status">
            {input.status === "invalid" ? input.reason : valid ? shortHex(input.address) : "Raise link or launcher address only"}
          </p>
          <div className="row-wrap">
            <HintButton type="submit" className="btn btn--primary btn--sm" reason={!valid && "Enter the launcher address: 0x followed by 40 hex digits."}>
              Open auditor view
            </HintButton>
            <Link to={`/auditor/${auditedRun.launcher}`} className="accent-link row-wrap">
              <span>Check Run 15 without a wallet</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </form>
        <AuditedExample />
        <AccessPreview initialRole="Auditor" />
      </div>
    </div>
  );
}

export function Auditor() {
  usePageMeta("Auditor", "Check a raise’s named auditor and inspect credited deposits with the authorized wallet.");
  const { address: paramAddr } = useParams<{ address: string }>();
  if (!paramAddr) return <LauncherPicker />;
  if (!isAddress(paramAddr)) {
    return (
      <div className="section-pad-tight">
        <div className="container stack-md">
          <h1>Auditor view</h1>
          <p>That is not a valid launcher address.</p>
          <Link to="/auditor" className="accent-link">
            Enter another address
          </Link>
        </div>
      </div>
    );
  }
  return <AuditorForRaise launcher={paramAddr as Address} />;
}

function AuditorForRaise({ launcher }: { launcher: Address }) {
  const { address: userAddr } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [raise, setRaise] = useState<AuditedRaise | null>(null);
  const [loadError, setLoadError] = useState("");
  const [scan, setScan] = useState<ContributedScan | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [manual, setManual] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!publicClient) return;
    let live = true;
    setRaise(null);
    setScan(null);
    setRows([]);
    setLoadError("");
    (async () => {
      try {
        const [name, symbol, auditor, version] = await Promise.all([
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "name" }),
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "symbol" }),
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "auditor" }),
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "version" }),
        ]);
        if (!live) return;
        setRaise({ name, symbol, auditor, priced: hasPriceLimits(version) });
        const found = await scanContributedWallets(publicClient, launcher);
        if (!live) return;
        setScan(found);
        setRows(withRecordedWallets(launcher, found.wallets).map((wallet) => ({ wallet })));
      } catch (err) {
        if (live) setLoadError(describeError(err, "Could not read this launcher from BSC Testnet"));
      }
    })();
    return () => {
      live = false;
    };
  }, [publicClient, launcher]);

  const isAuditor = useMemo(
    () => !!raise && !!userAddr && raise.auditor !== zeroAddress && raise.auditor.toLowerCase() === userAddr.toLowerCase(),
    [raise, userAddr],
  );

  const addWallet = (event: FormEvent) => {
    event.preventDefault();
    const wallet = manual.trim();
    if (!isAddress(wallet)) return;
    setRows((current) =>
      current.some((row) => row.wallet.toLowerCase() === wallet.toLowerCase()) ? current : [...current, { wallet: wallet as Address }],
    );
    setManual("");
  };

  const decryptAll = useCallback(async () => {
    if (!publicClient || !walletClient || !isAuditor || rows.length === 0) return;
    setBusy(true);
    setStatus("Loading deposits for one decryption request...");
    try {
      const handles = await Promise.all(
        rows.map((row) =>
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "contributions", args: [row.wallet] }),
        ),
      );
      const clear = await decryptUserHandles({ publicClient, walletClient, handles, contractAddress: launcher });
      setRows(rows.map((row, i) => ({ ...row, handle: handles[i], amount: clear.get(handles[i]) ?? 0n })));
      setStatus("Decrypted in this browser. Keep these amounts private.");
    } catch (err) {
      setStatus(describeError(err, "Decryption failed or was cancelled"));
    } finally {
      setBusy(false);
    }
  }, [publicClient, walletClient, isAuditor, rows, launcher]);

  if (loadError) {
    return (
      <div className="section-pad-tight">
        <div className="container stack-md">
          <h1>Auditor view</h1>
          <p role="alert">{loadError}</p>
          <Link to="/auditor" className="accent-link">
            Enter another address
          </Link>
        </div>
      </div>
    );
  }

  const noAuditor = raise && raise.auditor === zeroAddress;
  const decryptHint = busy ? "Wait for decryption to finish."
    : !raise ? "Load a raise to check its auditor."
    : noAuditor ? "No auditor was named for this raise. Only contributors can read their own amounts."
    : !isAuditor ? `Connect the named auditor wallet (${shortHex(raise.auditor)}) to decrypt.`
    : rows.length === 0 && (scan ? "Add a contributor wallet below to decrypt its amount." : "Wait for the contributor scan or add a wallet below.");

  return (
    <div className="section-pad-tight">
      <div className="container stack-xl">
        <div className="stack-xs">
          <h1>Auditor view</h1>
          <p className="meta-txt">
            {raise ? `${raise.name} (${raise.symbol})` : "Reading the raise"}{" "}
            <Link to={`/raise/${launcher}`} className="accent-link">
              Open the raise
            </Link>{" · "}
            <Link to="/auditor" className="accent-link">Change address</Link>
          </p>
        </div>

        <div className="well stack-sm" data-testid="auditor-scope">
          <h2>Auditor scope</h2>
          <FactStrip label="Named auditor access" items={[
            [Eye, "Reads credited contributions, not outside balances"],
            raise?.priced
              ? [Calculator, "The auditor cannot read highest prices"]
              : [Calculator, "The auditor can infer shares and dividends from public totals"],
            [Ban, "Cannot move funds"],
            [Signature, "Auditor signature required to decrypt"],
          ]} />
          {raise && (
            <p className="meta-txt" data-testid="auditor-named">
              {noAuditor ? (
                "This raise has no auditor, so nobody can use this view to read amounts."
              ) : (
                <>
                  Named auditor{" "}
                  <a href={addressUrl(raise.auditor)} target="_blank" rel="noreferrer" className="accent-link num">
                    {raise.auditor}
                  </a>
                </>
              )}
            </p>
          )}
        </div>

        {raise && !noAuditor && <ConnectPrompt primary>Connect the named auditor wallet to decrypt deposits.</ConnectPrompt>}

        {raise && !noAuditor && userAddr && !isAuditor && (
          <p className="notice-band notice-band--warn" role="note" data-testid="auditor-mismatch">
            The connected wallet is not the named auditor, so decryption will not work. Switch to {shortHex(raise.auditor)}.
          </p>
        )}

        <div className="well stack-md" data-testid="auditor-wallets">
          <div className="row-between">
            <div className="stack-xs">
              <h2>Wallets that tried</h2>
              <p className="meta-txt with-hint">
                {!scan ? "Scanning recent blocks..." : scan.scannedFrom === 0n ? "Every block was read."
                  : `Read from block ${scan.scannedFrom.toString()} on. Earlier wallets may be missing.`}
                {scan && scan.scannedFrom > 0n && <Hint label="About this scan">
                  {scan.stoppedBy === "pruned" ? "The node has no older history."
                    : scan.stoppedBy === "error" ? "Reading older blocks failed." : "The scan limit was reached."}
                  {" "}Add earlier wallets below if you have their addresses.
                </Hint>}
              </p>
            </div>
            <HintButton
              type="button"
              className="btn btn--primary btn--sm"
              reason={decryptHint}
              onClick={decryptAll}
            >
              <Eye size={14} aria-hidden="true" />
              <span>{busy ? "Decrypting" : "Decrypt all amounts"}</span>
            </HintButton>
          </div>

          {rows.length === 0 ? (
            <p className="meta-txt">{scan ? "No wallets found in the blocks that were read." : ""}</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th scope="col">Wallet</th>
                  <th scope="col">Credited amount</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.wallet}>
                    <td>
                      <a href={addressUrl(row.wallet)} target="_blank" rel="noreferrer" className="accent-link num">
                        {row.wallet}
                      </a>
                    </td>
                    <td className="num">{row.amount === undefined ? "Encrypted" : formatUnits6(row.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          <form className="row-wrap" onSubmit={addWallet}>
            <input
              className="input num"
              aria-label="Add a wallet address"
              value={manual}
              onChange={(e) => setManual(e.target.value)}
              placeholder="Add a wallet address"
              spellCheck={false}
              autoComplete="off"
            />
            <HintButton type="submit" className="btn btn--secondary btn--sm" reason={!isAddress(manual.trim()) && "Enter a wallet address: 0x followed by 40 hex digits."}>
              <Plus size={14} aria-hidden="true" />
              <span>Add</span>
            </HintButton>
          </form>

          {status && (
            <p className="meta-txt" role="status">
              {status}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
