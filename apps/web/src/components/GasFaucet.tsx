import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Fuel } from "lucide-react";
import { formatEther, parseEther } from "viem";
import { useAccount, useBalance } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { ConnectButton, TemporaryWalletButton } from "./WalletConnection";
import { txUrl } from "../lib/contracts";
import { Hint } from "./HintButton";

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

/**
 * The step before the first one: enough test BNB for gas. It shrinks to one line once the wallet has it. With `auto` it asks
 * our faucet by itself, once, for a visitor who chose the temporary wallet, which can get test BNB nowhere else.
 */
export function GasFaucet({ auto = false, connect = true, need = GAS_FOR_STEPS }: { auto?: boolean; connect?: boolean; need?: bigint }) {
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

  const asked = useRef(false);
  const wanted = auto && !!address && !!gas && gas.value < need && open === true && !status;
  useEffect(() => {
    if (!wanted || asked.current) return;
    asked.current = true;
    void request();
  });

  if (address && !gas) return null;
  if (!address && !connect) return null;
  if (gas && gas.value >= need) {
    const held = Math.floor(Number(formatEther(gas.value)) * 10_000) / 10_000;
    return <p className="meta-txt" role="status">This wallet has {held} test BNB, enough for the gas.</p>;
  }
  const refused = status in REFUSALS;
  const elsewhere = gas && (open === false || (refused && status !== "enough"));
  return (
    <section className="gas-step" aria-labelledby="gas-step-title">
      <div className="with-hint">
        <h4 id="gas-step-title"><Fuel size={16} aria-hidden="true" /> Get test BNB first</h4>
        <Hint label="About test BNB">
          Every step pays a small network fee in test BNB, which has no value. 0.002 covers the whole raise.
          {open && " We send it for free, once: one wallet per person."}
        </Hint>
      </div>
      {gas && <p className="meta-txt">This wallet has {gas.value === 0n ? "no" : "too little"} test BNB.</p>}
      {!address && <div className="row-wrap"><ConnectButton /><TemporaryWalletButton /></div>}
      {address && open && !refused && (
        <button type="button" className="btn btn--primary btn--sm" disabled={status === "sending" || status === "sent"} onClick={request}>
          {status === "sending" ? "Sending test BNB..." : status === "sent" ? "Test BNB sent" : "Get 0.002 test BNB"}
        </button>
      )}
      {status === "sent" && <p className="meta-txt" role="status">
        Waiting for it to show in your balance. <a className="accent-link" href={txUrl(hash as `0x${string}`)} target="_blank" rel="noreferrer">View transaction</a>
      </p>}
      {status === "busy" && <p className="err-txt" role="status">Not sent. Wait a few seconds and try again.</p>}
      {refused && <p className="meta-txt" role="status">{REFUSALS[status]}</p>}
      {elsewhere && <p className="meta-txt">
        The <a className="accent-link" href={OFFICIAL} target="_blank" rel="noreferrer">BNB Chain faucet</a> needs 0.002 BNB on BSC Mainnet.
      </p>}
    </section>
  );
}
