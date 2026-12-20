import { createContext, useContext, useRef, useState, type ReactNode } from "react";
import { ExternalLink, Wallet, X } from "lucide-react";
import { useLocation } from "react-router-dom";
import { useConnect, type Connector } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { describeError } from "../lib/friendly-error";

const WalletContext = createContext<(() => void) | null>(null);

export function ConnectButton({ header = false, primary = false, compact = false }: { header?: boolean; primary?: boolean; compact?: boolean }) {
  const open = useContext(WalletContext);
  if (!open) throw new Error("ConnectButton needs a WalletConnection");
  return (
    <button
      type="button"
      className={`btn ${header || primary ? "btn--primary" : "btn--secondary"}${primary ? "" : " btn--sm"}`}
      aria-label={header ? "Connect testnet" : "Connect testnet wallet"}
      aria-haspopup="dialog"
      onClick={open}
    >
      <Wallet size={14} aria-hidden="true" />
      <span>Connect{header ? <span className="nav-connect__more"> testnet</span> : !compact && " testnet wallet"}</span>
    </button>
  );
}

async function availableWallets(connectors: readonly Connector[]) {
  // The generic injected connector can be absent or refer to a wallet also announced by EIP-6963.
  const wallets = new Map<unknown, Connector>();
  const providers = await Promise.allSettled(connectors.map((connector) => connector.getProvider()));
  connectors.forEach((connector, index) => {
    const result = providers[index];
    if (result.status !== "fulfilled") return;
    const provider = result.value;
    if (provider && (!wallets.has(provider) || connector.id !== "injected")) wallets.set(provider, connector);
  });
  return [...wallets.values()];
}

export function WalletConnection({ children, onOpen }: { children: ReactNode; onOpen: () => void }) {
  const { pathname, search } = useLocation();
  const target = pathname === "/create" && new URLSearchParams(search).get("target") === "fourmeme"
    ? "?target=fourmeme" : "";
  const dialog = useRef<HTMLDialogElement>(null);
  const { connectors, connectAsync, isPending } = useConnect();
  const [wallets, setWallets] = useState<Connector[]>([]);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");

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
    if (!dialog.current?.open) dialog.current?.showModal();
    if (checking || isPending) return;
    setError("");
    setChecking(true);
    const found = await availableWallets(connectors);
    setWallets(found);
    setChecking(false);
    if (found.length === 1 && dialog.current?.open) await connect(found[0]);
  }

  return (
    <WalletContext.Provider value={open}>
      {children}
      <dialog ref={dialog} className="search-panel wallet-dialog" aria-labelledby="connect-title">
        <div className="row-between">
          <h2 id="connect-title">Connect wallet</h2>
          <button type="button" className="btn btn--ghost" aria-label="Close wallet dialog" onClick={() => dialog.current?.close()}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <p className="label-txt">BSC Testnet · Chain 97</p>
        {checking || isPending ? (
          <p role="status">{checking ? "Checking for wallets…" : "Approve the connection in your wallet."}</p>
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
            <p role="status">No wallet detected. Open this page in a browser with a wallet extension or in your wallet app.</p>
            {window.self !== window.top && (
              <a className="btn btn--primary" href={window.location.href} target="_blank" rel="noreferrer">
                Open in a new tab <ExternalLink size={16} aria-hidden="true" />
              </a>
            )}
            {window.location.protocol === "https:" && (
              <a className="btn btn--secondary" href={`https://link.metamask.io/dapp/${window.location.host}${pathname}${target}`}
                target="_blank" rel="noreferrer">
                Open in MetaMask Mobile <ExternalLink size={16} aria-hidden="true" />
              </a>
            )}
            <div className="row-between">
              <a href="https://metamask.io/download/" target="_blank" rel="noreferrer" className="accent-link">Install MetaMask</a>
              <button className="btn btn--secondary" type="button" onClick={open}>Check again</button>
            </div>
          </>
        )}
      </dialog>
    </WalletContext.Provider>
  );
}
