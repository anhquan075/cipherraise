import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Eye, Plus, ShieldCheck, UserCheck } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { isAddress, zeroAddress, type Address, type Hex } from "viem";
import { bscTestnet } from "wagmi/chains";
import { LAUNCHER_ABI, VERIFIED_E2E_RUN1, addressUrl, shortHex } from "../lib/contracts";
import { scanContributedWallets, type ContributedScan } from "../lib/launcher-events";
import { decryptUserHandles, formatUnits6 } from "../lib/zama";
import { describeError } from "../lib/friendly-error";
import { ConnectPrompt } from "../components/ConnectPrompt";

interface AuditedRaise {
  name: string;
  symbol: string;
  auditor: Address;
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
  const valid = isAddress(value.trim());

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (valid) navigate(`/auditor/${value.trim()}`);
  };

  return (
    <div className="section-pad-tight">
      <div className="container stack-xl">
        <div className="stack-xs">
          <h1>Auditor view</h1>
          <p className="lead">Read-only decryption console for a raise&apos;s named auditor.</p>
        </div>

        <ul className="visual-strip" aria-label="Auditor rules">
          <li className="visual-strip__card">
            <span className="visual-strip__head">
              <UserCheck size={15} className="visual-strip__icon" aria-hidden="true" />
              <span>Named at creation</span>
            </span>
            <span className="meta-txt">Set immutably when the raise deploys and shown before deposit.</span>
          </li>
          <li className="visual-strip__card">
            <span className="visual-strip__head">
              <Eye size={15} className="visual-strip__icon" aria-hidden="true" />
              <span>Amounts only</span>
            </span>
            <span className="meta-txt">Decrypts each wallet&apos;s credited deposit locally in your browser.</span>
          </li>
          <li className="visual-strip__card">
            <span className="visual-strip__head">
              <ShieldCheck size={15} className="visual-strip__icon" aria-hidden="true" />
              <span>Never moves funds</span>
            </span>
            <span className="meta-txt">Strictly read-only — cannot withdraw, claim, or alter launch terms.</span>
          </li>
        </ul>

        <form className="well stack-md" onSubmit={submit} data-testid="auditor-picker">
          <label className="stack-xs">
            <span className="label-txt">Launcher address</span>
            <input
              className="input num"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="0x..."
              spellCheck={false}
              autoComplete="off"
            />
          </label>
          <div className="row-wrap">
            <button type="submit" className="btn btn--primary btn--sm" disabled={!valid}>
              Open auditor view
            </button>
            <Link to={`/auditor/${VERIFIED_E2E_RUN1.launcher}`} className="btn btn--secondary btn--sm">
              <span>Inspect verified live raise</span>
              <ArrowRight size={14} aria-hidden="true" />
            </Link>
          </div>
        </form>
      </div>
    </div>
  );
}

export function Auditor() {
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
        const [name, symbol, auditor] = await Promise.all([
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "name" }),
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "symbol" }),
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "auditor" }),
        ]);
        if (!live) return;
        setRaise({ name, symbol, auditor });
        const found = await scanContributedWallets(publicClient, launcher);
        if (!live) return;
        setScan(found);
        setRows(found.wallets.map((wallet) => ({ wallet })));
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
    setStatus("Reading the handles, then asking you to sign one decryption request...");
    try {
      const handles = await Promise.all(
        rows.map((row) =>
          publicClient.readContract({ address: launcher, abi: LAUNCHER_ABI, functionName: "contributions", args: [row.wallet] }),
        ),
      );
      const clear = await decryptUserHandles({ publicClient, walletClient, handles, contractAddress: launcher });
      setRows(rows.map((row, i) => ({ ...row, handle: handles[i], amount: clear.get(handles[i]) ?? 0n })));
      setStatus("Decrypted for your connected wallet only. Nothing here is sent anywhere.");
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

  return (
    <div className="section-pad-tight">
      <div className="container stack-xl">
        <div className="stack-xs">
          <h1>Auditor view</h1>
          <p className="meta-txt">
            {raise ? `${raise.name} (${raise.symbol})` : "Reading the raise"}{" "}
            <Link to={`/raise/${launcher}`} className="accent-link">
              Open the raise
            </Link>
          </p>
        </div>

        <div className="well stack-sm" data-testid="auditor-scope">
          <h2>Auditor scope</h2>
          <p className="meta-txt">
            Reads each contributor&apos;s credited amount only — never shares, dividends, or outside balances. Shown to contributors before they deposit.
          </p>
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

        <ConnectPrompt>Connect the auditor wallet to decrypt. Listing the wallets needs no wallet.</ConnectPrompt>

        {raise && !noAuditor && userAddr && !isAuditor && (
          <p className="notice-band notice-band--warn" role="note" data-testid="auditor-mismatch">
            The connected wallet is not the named auditor, so decryption will not work. Switch to {shortHex(raise.auditor)}.
          </p>
        )}

        <div className="well stack-md" data-testid="auditor-wallets">
          <div className="row-between">
            <div className="stack-xs">
              <h2>Wallets that tried</h2>
              <p className="meta-txt">
                {scan
                  ? scan.scannedFrom > 0n
                    ? `Read from block ${scan.scannedFrom.toString()} on. ${
                        scan.stoppedBy === "pruned"
                          ? "The node has no older history,"
                          : scan.stoppedBy === "error"
                            ? "Reading older blocks failed,"
                            : "The scan limit was reached,"
                      } so earlier wallets may be missing. Add them below if you have their addresses.`
                    : "Every block was read."
                  : "Scanning recent blocks for wallets that sent to this raise..."}
              </p>
            </div>
            <button
              type="button"
              className="btn btn--primary btn--sm"
              disabled={busy || !isAuditor || rows.length === 0}
              onClick={decryptAll}
            >
              <Eye size={14} aria-hidden="true" />
              <span>{busy ? "Decrypting" : "Decrypt all amounts"}</span>
            </button>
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
            <button type="submit" className="btn btn--secondary btn--sm" disabled={!isAddress(manual.trim())}>
              <Plus size={14} aria-hidden="true" />
              <span>Add</span>
            </button>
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
