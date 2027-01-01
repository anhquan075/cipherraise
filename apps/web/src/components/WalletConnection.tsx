import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Check, Copy, ExternalLink, KeyRound, RefreshCw, Smartphone, Wallet, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useConnect, type Connector } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { describeError } from "../lib/friendly-error";
import { TEMPORARY_WALLET } from "../lib/wagmi";
import { Hint } from "./HintButton";

const WalletContext = createContext<{ open: () => void; useTemporary: () => Promise<boolean> } | null>(null);

/** Connects the temporary wallet from a button of the page's own, and says whether it could. */
export function useTemporaryWallet() {
  const wallet = useContext(WalletContext);
  if (!wallet) throw new Error("useTemporaryWallet needs a WalletConnection");
  return wallet.useTemporary;
}

export function ConnectButton({ header = false, primary = false, compact = false }: { header?: boolean; primary?: boolean; compact?: boolean }) {
  const wallet = useContext(WalletContext);
  if (!wallet) throw new Error("ConnectButton needs a WalletConnection");
  return (
    <button
      type="button"
      className={`btn ${header || primary ? "btn--primary" : "btn--secondary"}${primary ? "" : " btn--sm"}`}
      aria-label={header ? "Connect testnet" : "Connect testnet wallet"}
      aria-haspopup="dialog"
      onClick={wallet.open}
    >
      <Wallet size={14} aria-hidden="true" />
      <span>Connect{header ? <span className="nav-connect__more"> testnet</span> : !compact && " testnet wallet"}</span>
    </button>
  );
}

/** Opens the same window from a button that is not ours to draw. */
export function useWalletDialog() {
  const wallet = useContext(WalletContext);
  if (!wallet) throw new Error("useWalletDialog needs a WalletConnection");
  return wallet.open;
}

/** For a visitor without a wallet extension. */
export function TemporaryWalletButton() {
  const wallet = useContext(WalletContext);
  if (!wallet) throw new Error("TemporaryWalletButton needs a WalletConnection");
  return (
    <div className="stack-xs temporary-wallet">
      <button type="button" className="btn btn--secondary btn--sm" onClick={() => void wallet.useTemporary()}>
        <KeyRound size={14} aria-hidden="true" />
        <span>Use a temporary wallet</span>
      </button>
      <p className="meta-txt with-hint">
        Test money only
        <Hint label="About the temporary wallet">
          Nothing to install. Its key is made in this browser and stays here. It works on BSC Testnet only and signs without asking you.
          Clearing this site's data deletes it, so never send it real money.
        </Hint>
      </p>
    </div>
  );
}

async function availableWallets(all: readonly Connector[]) {
  // Offered on its own, so that it never connects in place of a wallet the visitor has.
  const connectors = all.filter(({ id }) => id !== TEMPORARY_WALLET);
  // The generic injected connector can be absent or refer to a wallet also announced by EIP-6963.
  const wallets = new Map<unknown, Connector>();
  const providers = await Promise.allSettled(connectors.map((connector) => connector.getProvider()));
  connectors.forEach((connector, index) => {
    const result = providers[index];
    if (result.status !== "fulfilled") return;
    const provider = result.value;
    if (provider && typeof provider === "object" && "request" in provider && typeof provider.request === "function"
      && (!wallets.has(provider) || connector.id !== "injected")) wallets.set(provider, connector);
  });
  return [...wallets.values()];
}

function WalletHandoff() {
  const { pathname, search } = useLocation();
  const [copy, setCopy] = useState<"ready" | "copied" | "manual">("ready");
  const embedded = window.self !== window.top;
  const params = new URLSearchParams(search);
  const route = new URL(window.location.origin);
  route.pathname = pathname;
  // Only forward public navigation state to an external wallet.
  if (pathname === "/create" && params.get("target") === "fourmeme") route.searchParams.set("target", "fourmeme");
  if (pathname === "/create" && params.get("pricing") === "limits") route.searchParams.set("pricing", "limits");
  if (pathname === "/sandbox" && params.get("tour") === "1") route.searchParams.set("tour", "1");
  if (pathname === "/proof") {
    const run = params.get("run") ?? "";
    const step = params.get("step") ?? "";
    const view = params.get("view") ?? "";
    if (["4", "7", "8", "10", "13", "22", "23"].includes(run)) route.searchParams.set("run", run);
    if (["raise", "close", "unwrap", "launch", "shares", "returns", "trade", "vault", "dividends"].includes(step)) route.searchParams.set("step", step);
    if (["contracts", "presets"].includes(view)) route.searchParams.set("view", view);
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(route.href);
      setCopy("copied");
    } catch {
      setCopy("manual");
    }
  }

  return (
    <>
      <div className="wallet-status" role="status">
        <Smartphone size={20} aria-hidden="true" />
        <span>No wallet detected<strong>Open this page in your wallet’s browser.</strong></span>
      </div>
      {route.protocol === "https:" && <>
        <a className="btn btn--primary" href={`https://link.metamask.io/dapp/${route.host}${route.pathname}${route.search}`}
          target={embedded ? "_blank" : "_self"} rel="noreferrer">
          Open in MetaMask Mobile <ExternalLink size={16} aria-hidden="true" />
        </a>
        <button className="btn btn--secondary" type="button" onClick={copyLink} aria-live="polite">
          {copy === "copied" ? <><Check size={16} aria-hidden="true" /> Link copied</>
            : <><Copy size={16} aria-hidden="true" /> Copy link for another wallet</>}
        </button>
        {copy === "manual" && <input className="input" aria-label="Copy this link manually" readOnly value={route.href}
          onFocus={event => event.target.select()} onClick={event => event.currentTarget.select()} />}
      </>}
      {embedded && (
        <a className="btn btn--secondary" href={route.href} target="_blank" rel="noreferrer">
          Open in a new tab <ExternalLink size={16} aria-hidden="true" />
        </a>
      )}
    </>
  );
}

export function WalletConnection({ children, onOpen }: { children: ReactNode; onOpen: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { connectors, connectAsync, isPending } = useConnect();
  const [wallets, setWallets] = useState<Connector[]>([]);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!visible || checking || isPending) return;
    let cancelled = false;
    const refresh = async () => {
      const found = await availableWallets(connectors);
      if (!cancelled) setWallets(found);
    };
    // Some wallet browsers inject after the first render. Never prompt on a background refresh.
    void refresh();
    window.addEventListener("ethereum#initialized", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      cancelled = true;
      window.removeEventListener("ethereum#initialized", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [connectors, visible, checking, isPending]);

  async function connect(connector: Connector) {
    setError("");
    try {
      await connectAsync({ connector, chainId: bscTestnet.id });
      dialog.current?.close();
    } catch (err) {
      setError((err as { code?: number })?.code === -32002
        ? "A request is already open. Check your wallet before retrying."
        : describeError(err, "Could not connect. Unlock your wallet and retry"));
    }
  }

  async function open() {
    onOpen();
    if (!dialog.current?.open) {
      dialog.current?.showModal();
      setVisible(true);
    }
    if (checking || isPending) return;
    setError("");
    setChecking(true);
    const found = await availableWallets(connectors);
    setWallets(found);
    setChecking(false);
    if (found.length === 1 && dialog.current?.open) await connect(found[0]);
  }

  async function useTemporary() {
    const connector = connectors.find(({ id }) => id === TEMPORARY_WALLET)!;
    try {
      await connectAsync({ connector, chainId: bscTestnet.id });
      dialog.current?.close();
      return true;
    } catch (err) {
      onOpen();
      setWallets([connector]);
      setError(describeError(err, "Could not make a temporary wallet"));
      if (!dialog.current?.open) dialog.current?.showModal();
      return false;
    }
  }

  return (
    <WalletContext.Provider value={{ open, useTemporary }}>
      {children}
      <dialog ref={dialog} className="search-panel wallet-dialog" aria-labelledby="connect-title" onClose={() => setVisible(false)}>
        <div className="row-between">
          <div>
            <h2 id="connect-title">Connect wallet</h2>
            <span className="label-txt">BSC Testnet · Chain 97</span>
          </div>
          <button type="button" className="btn btn--ghost" aria-label="Close wallet dialog" onClick={() => dialog.current?.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {checking || isPending ? (
          <div className="wallet-status" role="status">
            <Wallet size={20} aria-hidden="true" />
            {checking ? "Checking for wallets…" : "Approve the connection in your wallet."}
          </div>
        ) : wallets.length ? (
          <>
            {error && <p role="alert" className="err-txt">{error}</p>}
            {wallets.map((wallet) => (
              <button key={wallet.uid} type="button" className="btn btn--secondary" onClick={() => connect(wallet)}>
                <Wallet size={16} aria-hidden="true" />
                {error && wallets.length === 1 ? "Try again" : wallet.id === "injected" ? "Browser wallet" : wallet.name}
              </button>
            ))}
          </>
        ) : (
          <>
            {visible && <WalletHandoff />}
            <div className="row-between wallet-options">
              <a href="https://metamask.io/download/" target="_blank" rel="noreferrer" className="accent-link">Install MetaMask</a>
              <button className="btn btn--ghost" type="button" onClick={open}>
                <RefreshCw size={14} aria-hidden="true" /> Check again
              </button>
            </div>
          </>
        )}
        {visible && !checking && !isPending && <TemporaryWalletButton />}
      </dialog>
    </WalletContext.Provider>
  );
}
