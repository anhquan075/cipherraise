import type { ReactNode } from "react";
import { Wallet as WalletIcon } from "lucide-react";
import { useAccount, useConnect } from "wagmi";
import { bscTestnet } from "wagmi/chains";

/**
 * Explains why wallet actions are unavailable and offers the one step that fixes it.
 * Renders nothing once a wallet is connected, so it can sit above any group of wallet-only controls.
 */
export function ConnectPrompt({ children, primary = false }: { children?: ReactNode; primary?: boolean }) {
  const { isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  if (isConnected) return null;

  const noWallet = connectors.length === 0;
  return (
    <div className="notice-band connect-prompt">
      <p className="meta-txt">
        {noWallet
          ? "No wallet was found in this browser. Install a wallet such as MetaMask to use these actions."
          : (children ?? "Connect a BSC Testnet wallet to use these actions.")}
      </p>
      {!noWallet && (
        <button
          type="button"
          className={primary ? "btn btn--primary" : "btn btn--secondary btn--sm"}
          disabled={isPending}
          onClick={() => connect({ connector: connectors[0], chainId: bscTestnet.id })}
        >
          <WalletIcon size={14} aria-hidden="true" />
          <span>{isPending ? "Connecting" : "Connect testnet wallet"}</span>
        </button>
      )}
    </div>
  );
}
