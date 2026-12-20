import type { ReactNode } from "react";
import { useAccount } from "wagmi";
import { ConnectButton } from "./WalletConnection";

/**
 * Explains why wallet actions are unavailable and offers the one step that fixes it.
 * Renders nothing once a wallet is connected, so it can sit above any group of wallet-only controls.
 */
export function ConnectPrompt({ children, primary = false }: { children?: ReactNode; primary?: boolean }) {
  const { isConnected } = useAccount();
  if (isConnected) return null;

  return (
    <div className="notice-band connect-prompt">
      <p className="meta-txt">{children ?? "Connect a BSC Testnet wallet to use these actions."}</p>
      <ConnectButton primary={primary} />
    </div>
  );
}
