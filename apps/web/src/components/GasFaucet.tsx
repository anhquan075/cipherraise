import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fuel } from "lucide-react";
import { formatEther, parseEther } from "viem";
import { useAccount, useBalance } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { ConnectButton } from "./WalletConnection";
import { txUrl } from "../lib/contracts";

/** What the wallet must hold to be allowed to send the contribution, the costliest step, at 0.2 gwei. */
const GAS_FOR_STEPS = parseEther("0.001");
const OFFICIAL = "https://www.bnbchain.org/en/testnet-faucet";

const REFUSALS: Record<string, string> = {
  claimed: "This wallet already got its test BNB from us.",
  visitor: "You already got test BNB for another wallet. It is once per person.",
  limit: "Today's test BNB has run out. More is available after midnight UTC.",
  empty: "Our test BNB has run out.",
  enough: "This wallet already has test BNB. The balance here will update shortly.",
};

async function readFaucet() {
  const response = await fetch("/api/faucet");
  const { open, used } = (await response.json()) as { open?: boolean; used?: boolean };
  return { open: open === true, used: used === true };
}

/** The step before the first one: enough test BNB for gas. It shrinks to one line once the wallet has it. */
export function GasFaucet() {
  const { address } = useAccount();
  const { data: gas, refetch } = useBalance({ address, chainId: bscTestnet.id, query: { refetchInterval: 10_000 } });
  const queries = useQueryClient();
  const { data: faucet, isError } = useQuery({ queryKey: ["gas-faucet"], queryFn: readFaucet, retry: false, staleTime: 60_000 });
  const open = isError ? false : faucet?.open;
  const [reply, setStatus] = useState<"" | "sending" | "sent" | "busy" | keyof typeof REFUSALS>("");
  const status = !reply && faucet?.open && faucet.used ? "visitor" : reply;
  const [hash, setHash] = useState("");

  async function request() {
    setStatus("sending");
    try {
      const response = await fetch("/api/faucet", {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }),
      });
      const result = (await response.json()) as { hash?: string; error?: string };
      setHash(result.hash ?? "");
      setStatus(result.hash ? "sent" : result.error && result.error in REFUSALS ? result.error : "busy");
      void queries.invalidateQueries({ queryKey: ["gas-faucet"] });
      await refetch();
    } catch {
      setStatus("busy");
    }
  }

  if (address && !gas) return null;
  if (gas && gas.value >= GAS_FOR_STEPS) {
    const held = Math.floor(Number(formatEther(gas.value)) * 10_000) / 10_000;
    return <p className="meta-txt" role="status">This wallet has {held} test BNB, enough for the gas.</p>;
  }
  const refused = status in REFUSALS;
  const elsewhere = open === false || (refused && status !== "enough");
  return (
    <section className="gas-step" aria-labelledby="gas-step-title">
      <h4 id="gas-step-title"><Fuel size={16} aria-hidden="true" /> Get test BNB first</h4>
      <p className="meta-txt">
        {gas ? `This wallet has ${gas.value === 0n ? "no" : "too little"} test BNB, and each step needs some for gas. ` : "Each step needs a little test BNB for gas. "}
        {open && !refused && (address ? "We can send it 0.002, enough for the whole raise. It is free, and works once: one wallet per person."
          : "Connect a wallet with none and we can send it 0.002 for free.")}
      </p>
      {!address && <ConnectButton />}
      {address && open && !refused && (
        <button type="button" className="btn btn--primary btn--sm" disabled={status === "sending" || status === "sent"} onClick={request}>
          {status === "sending" ? "Sending test BNB..." : status === "sent" ? "Test BNB sent" : "Get 0.002 test BNB"}
        </button>
      )}
      {status === "sent" && <p className="meta-txt" role="status">
        Waiting for it to show in your balance. <a className="accent-link" href={txUrl(hash as `0x${string}`)} target="_blank" rel="noreferrer">View transaction</a>
      </p>}
      {status === "busy" && <p className="err-txt" role="status">The test BNB was not sent. Wait a few seconds and try again.</p>}
      {refused && <p className="meta-txt" role="status">{REFUSALS[status]}</p>}
      {elsewhere && <p className="meta-txt">
        The <a className="accent-link" href={OFFICIAL} target="_blank" rel="noreferrer">BNB Chain faucet</a> gives 0.3 a day. It asks for 0.002 BNB on BSC Mainnet, and lists other faucets.
      </p>}
    </section>
  );
}
