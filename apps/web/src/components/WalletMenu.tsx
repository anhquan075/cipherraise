import { useState } from "react";
import { Link } from "react-router-dom";
import { Check, Copy, Lock, LogOut, Wallet } from "lucide-react";
import { useDisconnect } from "wagmi";
import { shortHex } from "../lib/contracts";
import { DropMenu } from "./DropMenu";

/** The connected wallet. Disconnecting takes a second, named click. */
export function WalletMenu({ address }: { address: string }) {
  const { disconnect } = useDisconnect();
  const [copied, setCopied] = useState<"done" | "failed">();
  async function copy() {
    const result = await navigator.clipboard.writeText(address).then(() => "done" as const, () => "failed" as const);
    setCopied(result);
    window.setTimeout(() => setCopied(undefined), 2_500);
  }
  return (
    <DropMenu
      name={`Wallet ${shortHex(address, 4, 4)}`}
      className="btn btn--secondary btn--sm num"
      panelClassName="wallet-menu"
      label={<>
        <Wallet size={14} aria-hidden="true" />
        <span><span className="nav-address-prefix">{address.slice(0, 6)}</span>…{address.slice(-4)}</span>
      </>}
    >
      <Link to="/wallet" className="drop__item"><Lock size={16} aria-hidden="true" />Token wallet</Link>
      <button type="button" className="drop__item" onClick={() => void copy()}>
        {copied === "done" ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        <span aria-live="polite">{copied === "done" ? "Address copied" : copied === "failed" ? "Could not copy" : "Copy address"}</span>
      </button>
      <button type="button" className="drop__item" onClick={() => disconnect()}><LogOut size={16} aria-hidden="true" />Disconnect</button>
    </DropMenu>
  );
}
