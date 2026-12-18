import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Cpu, Rocket } from "lucide-react";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { decodeEventLog, encodeAbiParameters, isAddress, parseAbiParameters, zeroAddress } from "viem";
import { bscTestnet } from "wagmi/chains";
import {
  ERC20_ADAPTER_ADDRESS,
  FALLBACK_LAUNCHER_SCHEMA,
  LAUNCHER_FACTORY_ABI,
  LAUNCHER_FACTORY_ADDRESS,
  NATIVE_ADAPTER_ADDRESS,
  PORTAL_ABI,
  PORTAL_ADDRESS,
  TOKEN_IMPL_ADDRESS,
  VAULT_FACTORY_ADDRESS,
  type LauncherFieldSchema,
} from "../lib/contracts";
import { parseUnits6 } from "../lib/zama";
import { describeError } from "../lib/friendly-error";
import { formatDuration, validateRaiseForm } from "../lib/raise-form-validation";
import { ConnectPrompt } from "../components/ConnectPrompt";

export function Create() {
  const navigate = useNavigate();
  const { address } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });

  const [schemaDesc, setSchemaDesc] = useState(
    "Confidential crowd raise: contribution amounts stay encrypted via Zama FHE; only the total is revealed to launch on Flap."
  );
  const [fields, setFields] = useState<LauncherFieldSchema[]>(FALLBACK_LAUNCHER_SCHEMA);

  const [form, setForm] = useState<Record<string, string>>({
    name: "CipherRaiseToken",
    symbol: "CIPHER",
    meta: "ipfs://cipherraise-raise",
    salt: "",
    minRaise: "1600",
    hardCap: "3000",
    walletCap: "1500",
    saleDuration: "300",
    quoteAdapter: ERC20_ADAPTER_ADDRESS,
    vaultFactory: VAULT_FACTORY_ADDRESS,
    auditor: zeroAddress,
  });

  const [mining, setMining] = useState(false);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!publicClient) return;
    publicClient
      .readContract({
        address: LAUNCHER_FACTORY_ADDRESS,
        abi: LAUNCHER_FACTORY_ABI,
        functionName: "launcherDataSchema",
      })
      .then((res) => {
        if (res.description) setSchemaDesc(res.description);
        if (res.fields.length > 0) {
          setFields(
            res.fields.map((f) => ({
              name: f.name,
              fieldType: f.fieldType,
              description: f.description,
              decimals: Number(f.decimals),
            }))
          );
        }
      })
      .catch(() => {
        // Fallback schema already populated.
      });
  }, [publicClient]);

  const mineSalt = () => {
    setMining(true);
    setStatus("Mining 0x7777 token salt in Web Worker...");
    const worker = new Worker(new URL("../workers/salt.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (ev: MessageEvent) => {
      const msg = ev.data as { type: string; salt?: string; predictedToken?: string; attempts: number; elapsedMs: number };
      if (msg.type === "found" && msg.salt && msg.predictedToken) {
        setForm((prev) => ({ ...prev, salt: msg.salt! }));
        setStatus(`Found 0x7777 salt in ${msg.attempts} attempts (${msg.elapsedMs} ms) -> ${msg.predictedToken}`);
        setMining(false);
        worker.terminate();
      }
    };
    worker.postMessage({ portal: PORTAL_ADDRESS, tokenImpl: TOKEN_IMPL_ADDRESS });
  };

  const errors = validateRaiseForm(form);

  const handleSubmit = async (ev: FormEvent) => {
    ev.preventDefault();
    if (!walletClient || !publicClient || !address) {
      setStatus("Connect your BSC Testnet wallet first.");
      return;
    }
    setSubmitted(true);
    const firstInvalid = fields.find((f) => errors[f.name]);
    if (firstInvalid) {
      setStatus("Some fields need attention before this can be deployed. They are marked below.");
      document.getElementById(`create-${firstInvalid.name}`)?.focus();
      return;
    }
    if (!form.salt.startsWith("0x") || form.salt.length !== 66) {
      setStatus("Mine or provide a 32-byte 0x7777 salt first.");
      return;
    }
    if (!isAddress(form.quoteAdapter) || !isAddress(form.vaultFactory || zeroAddress) || !isAddress(form.auditor || zeroAddress)) {
      setStatus("All contract address fields must be valid EVM addresses.");
      return;
    }

    setBusy(true);
    try {
      const saltLockFee = await publicClient.readContract({
        address: PORTAL_ADDRESS,
        abi: PORTAL_ABI,
        functionName: "SALT_LOCK_FEE",
      });
      const encoded = encodeAbiParameters(
        parseAbiParameters(
          "(string name, string symbol, string meta, bytes32 salt, uint64 minRaise, uint64 hardCap, uint64 walletCap, uint32 saleDuration, address quoteAdapter, address vaultFactory, address auditor)"
        ),
        [
          {
            name: form.name.trim(),
            symbol: form.symbol.trim(),
            meta: form.meta.trim(),
            salt: form.salt as `0x${string}`,
            minRaise: parseUnits6(form.minRaise),
            hardCap: parseUnits6(form.hardCap),
            walletCap: parseUnits6(form.walletCap),
            saleDuration: Number(form.saleDuration),
            quoteAdapter: form.quoteAdapter as `0x${string}`,
            vaultFactory: (form.vaultFactory.trim() || zeroAddress) as `0x${string}`,
            auditor: (form.auditor.trim() || zeroAddress) as `0x${string}`,
          },
        ]
      );
      setStatus("Submitting Portal.newLauncher with salt lock fee...");
      const hash = await walletClient.writeContract({
        address: PORTAL_ADDRESS,
        abi: PORTAL_ABI,
        functionName: "newLauncher",
        args: [LAUNCHER_FACTORY_ADDRESS, encoded],
        value: saltLockFee,
        account: address,
        chain: bscTestnet,
        gas: 1_800_000n,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      let created: string | undefined;
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() === LAUNCHER_FACTORY_ADDRESS.toLowerCase()) {
          try {
            const decoded = decodeEventLog({
              abi: LAUNCHER_FACTORY_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (decoded.eventName === "ConfidentialLauncherCreated") {
              created = decoded.args.launcher;
            }
          } catch {
            // ignore non-factory events
          }
        }
      }
      if (created) {
        navigate(`/raise/${created}`);
      } else {
        setStatus(
          `The launcher was created in transaction ${hash}, but its address could not be read from the receipt. Open the transaction on BscScan, copy the launcher address, and paste it into Find a raise (press /).`
        );
      }
    } catch (err) {
      setStatus(describeError(err, "Failed to create launcher"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="section-pad-tight">
      <div className="container stack-lg">
        <div className="stack-xs">
          <h1>Create a confidential raise</h1>
          <p className="lead">{schemaDesc}</p>
        </div>

        <form className="well stack-md" onSubmit={handleSubmit} data-testid="create-raise-form">
          <div className="row-wrap">
            <span className="label-txt">Quote preset</span>
            <div className="seg-group">
              <button
                type="button"
                className="seg-btn"
                aria-pressed={form.quoteAdapter.toLowerCase() === ERC20_ADAPTER_ADDRESS.toLowerCase()}
                onClick={() => setForm((p) => ({ ...p, quoteAdapter: ERC20_ADAPTER_ADDRESS, minRaise: "1600", hardCap: "3000", walletCap: "1500" }))}
              >
                cUSD (mintable testnet USD)
              </button>
              <button
                type="button"
                className="seg-btn"
                aria-pressed={form.quoteAdapter.toLowerCase() === NATIVE_ADAPTER_ADDRESS.toLowerCase()}
                onClick={() => setForm((p) => ({ ...p, quoteAdapter: NATIVE_ADAPTER_ADDRESS, minRaise: "3.5", hardCap: "10", walletCap: "5" }))}
              >
                cWBNB (native BNB pool)
              </button>
            </div>
          </div>

          <div className="grid-2">
            {fields.map((field) => {
              const error = touched[field.name] || submitted ? errors[field.name] : undefined;
              const duration = Number(form.saleDuration);
              const hint =
                field.name === "saleDuration" && !errors.saleDuration
                  ? `That is ${formatDuration(duration)}.`
                  : field.name === "salt" && !form.salt
                    ? "Required before deploying. Press “Mine 0x7777 salt” to create one."
                    : null;
              const helpId = `create-${field.name}-help`;
              return (
              <div key={field.name} className="field-group">
                <label htmlFor={`create-${field.name}`} className="label-txt">
                  {field.description || field.name}
                </label>
                <div className="row-wrap">
                  <input
                    id={`create-${field.name}`}
                    type="text"
                    className="input num"
                    value={form[field.name] ?? ""}
                    onChange={(e) => setForm((p) => ({ ...p, [field.name]: e.target.value }))}
                    onBlur={() => setTouched((t) => ({ ...t, [field.name]: true }))}
                    aria-invalid={error ? true : undefined}
                    aria-describedby={error || hint ? helpId : undefined}
                    autoComplete="off"
                    spellCheck={false}
                  />
                  {field.name === "salt" && (
                    <button type="button" className="btn btn--secondary btn--sm" onClick={mineSalt} disabled={mining}>
                      <Cpu size={14} aria-hidden="true" />
                      <span>{mining ? "Mining" : "Mine 0x7777 salt"}</span>
                    </button>
                  )}
                </div>
                {(error || hint) && (
                  <p id={helpId} className={`meta-txt${error ? " err-txt" : ""}`}>
                    {error ?? hint}
                  </p>
                )}
              </div>
              );
            })}
          </div>

          <ConnectPrompt>Connect a BSC Testnet wallet to deploy. You can fill in the form first.</ConnectPrompt>

          <div className="row-between">
            <span className="meta-txt">
              Factory schema fields: {fields.length}. Salt mining runs locally in a browser Web Worker.
            </span>
            <button type="submit" className="btn btn--primary" disabled={busy || !address}>
              <Rocket size={14} aria-hidden="true" />
              <span>{busy ? "Creating launcher" : "Deploy via Flap Portal"}</span>
            </button>
          </div>

          {status && <p className="meta-txt" role="status">{status}</p>}
        </form>
      </div>
    </div>
  );
}
