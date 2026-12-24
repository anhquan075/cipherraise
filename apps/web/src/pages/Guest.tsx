import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bot, Lock, Play, Timer } from "lucide-react";
import { formatEther, parseEventLogs, type Address, type Hex, type PublicClient } from "viem";
import { useAccount, usePublicClient, useWalletClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { FactStrip } from "../components/FactStrip";
import { GasFaucet } from "../components/GasFaucet";
import { Hint, HintButton, walletHint } from "../components/HintButton";
import { PORTAL_ABI, PORTAL_ADDRESS, TOKEN_IMPL_ADDRESS, addressUrl, shortHex, txUrl } from "../lib/contracts";
import { describeError } from "../lib/friendly-error";
import { GUEST_RAISE_ABI, GUEST_SALE_SECONDS, START_GAS, guestRaise, startOption, type StartLimit } from "../lib/guest-raise";
import { receiptKey, saveReceipt } from "../lib/raise-receipts";
import { usePageMeta } from "../lib/use-page-meta";
import { waitForSuccess } from "../lib/wait-for-success";

const LIMITS: Record<StartLimit, string> = {
  wallet: "This wallet has started two guest raises today.",
  daily: "Today's free guest raises are used up. More open at midnight UTC.",
  empty: "Our test BNB for guest raises has run out.",
};

const contract = { address: guestRaise.address, abi: GUEST_RAISE_ABI } as const;
const portal = { address: PORTAL_ADDRESS, abi: PORTAL_ABI } as const;

async function readStart(client: PublicClient, wallet: Address) {
  const day = BigInt(Math.floor(Date.now() / 86_400_000));
  const [paidForWallet, perWallet, paidToday, dailyLimit, funds, fee, walletBalance] = await Promise.all([
    client.readContract({ ...contract, functionName: "paidFor", args: [day, wallet] }),
    client.readContract({ ...contract, functionName: "PAID_PER_WALLET" }),
    client.readContract({ ...contract, functionName: "paidOn", args: [day] }),
    client.readContract({ ...contract, functionName: "dailyLimit" }),
    client.getBalance({ address: guestRaise.address }),
    client.readContract({ ...portal, functionName: "SALT_LOCK_FEE" }),
    client.getBalance({ address: wallet }),
  ]);
  return { fee, option: startOption({ paidForWallet, perWallet, paidToday, dailyLimit, funds, fee, walletBalance }) };
}

/** Flap launches need a token address ending in 7777, so the browser looks for a salt that leads to one. */
function findSalt() {
  return new Promise<Hex>((resolve, reject) => {
    const worker = new Worker(new URL("../workers/salt.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<{ type: string; salt?: Hex }>) => {
      if (data.type !== "found" || !data.salt) return;
      worker.terminate();
      resolve(data.salt);
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error("The browser could not search for a token address."));
    };
    worker.postMessage({ portal: PORTAL_ADDRESS, tokenImpl: TOKEN_IMPL_ADDRESS });
  });
}

export function Guest() {
  usePageMeta("Guest raise", "Take a private raise from your first contribution to the token launch, on your own, on BSC Testnet.");
  const { address, chainId } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [hash, setHash] = useState<Hex>();
  const { data: start, isError, refetch } = useQuery({
    queryKey: ["guest-raise", address],
    queryFn: () => readStart(publicClient as PublicClient, address!),
    enabled: !!publicClient && !!address,
    refetchInterval: 30_000,
  });
  const option = start?.option;
  const pays = option?.kind === "pay";
  const fee = start ? formatEther(start.fee) : "";
  const blocked = walletHint(busy, walletClient)
    || (chainId !== bscTestnet.id && "Switch your wallet to BSC Testnet (chain 97).")
    || (isError ? "Could not read BSC Testnet. Try again shortly." : !option ? "Checking whether a raise can start." : option.kind === "closed" && LIMITS[option.why]);

  async function run() {
    if (!publicClient || !walletClient || !address || !start || !option) return;
    setBusy(true);
    setHash(undefined);
    try {
      setStatus("Finding a token address that ends in 7777...");
      const salt = await findSalt();
      const request = {
        ...contract, functionName: "start", args: [salt], account: address, chain: bscTestnet,
        value: pays ? start.fee : 0n, gas: START_GAS,
      } as const;
      await publicClient.simulateContract(request);
      setStatus("Confirm in your wallet.");
      const sent = await walletClient.writeContract(request);
      setHash(sent);
      setStatus("Creating your raise...");
      const receipt = await waitForSuccess(publicClient, sent);
      const [started] = parseEventLogs({ abi: GUEST_RAISE_ABI, eventName: "GuestRaiseStarted", logs: receipt.logs });
      if (!started) throw new Error("The raise was created, but its address could not be read. Open the transaction on BscScan");
      saveReceipt(receiptKey(started.args.raise, address), { action: "create", hash: receipt.transactionHash, status: "confirmed" });
      navigate(`/raise/${started.args.raise}`);
      window.scrollTo({ top: 0, behavior: "instant" });
    } catch (err) {
      setStatus(describeError(err, "The raise did not start"));
      void refetch();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="section-pad-tight">
      <div className="container guest-page stack-lg">
        <header className="stack-sm">
          <h1>Guest raise</h1>
          <p className="lead">Run a whole private raise by yourself, from your encrypted amount to the token launch.</p>
          <FactStrip label="About a guest raise" items={[
            [Bot, <span className="with-hint">Two of the three wallets are ours
              <Hint label="About our two wallets">
                They are contracts we wrote, {shortHex(guestRaise.fillers[0])} and {shortHex(guestRaise.fillers[1])}, not people. The chain
                draws each of their amounts at random while it is encrypted.
              </Hint></span>],
            [Lock, <span className="with-hint">Your amount stays encrypted
              <Hint label="About your amount">
                Nobody can open it but you. When the raise succeeds its total becomes public, and with only three wallets that total gives
                away the range your amount is in.
              </Hint></span>],
            [Timer, "About six minutes"],
          ]} />
        </header>

        <ol className="guest-steps">
          <li className="stack-sm">
            <h2>Connect a testnet wallet</h2>
            <GasFaucet />
          </li>
          <li className="stack-sm">
            <h2>Start the raise</h2>
            <p className="meta-txt with-hint">
              One transaction creates it and gives you 1,500 encrypted test USD
              <Hint label="About starting a raise">
                Flap charges a fee for each new raise. Our contract pays it for you, up to two raises per wallet and ten a day.
              </Hint>
            </p>
            {pays && <p className="meta-txt" role="status">{LIMITS[option.why]} You can still start one if you pay Flap's fee of {fee} test BNB.</p>}
            {option?.kind === "closed" && <p className="meta-txt" role="status">{LIMITS[option.why]}</p>}
            <div className="row-wrap">
              <HintButton type="button" className="btn btn--primary" reason={blocked} onClick={run}>
                <Play size={14} aria-hidden="true" />
                <span>{busy ? "Starting..." : pays ? `Start and pay ${fee} test BNB` : "Start a guest raise"}</span>
              </HintButton>
            </div>
            {status && <p className="meta-txt" role="status">
              {status} {hash && <a className="accent-link" href={txUrl(hash)} target="_blank" rel="noreferrer">View transaction</a>}
            </p>}
          </li>
          <li className="stack-xs">
            <h2>Send your encrypted amount</h2>
            <p className="meta-txt with-hint">
              You have {GUEST_SALE_SECONDS / 60} minutes
              <Hint label="About the amount">
                Send 167 test USD or more and the raise succeeds. Send less and you see the other ending: it fails, the total stays sealed
                and you get your money back.
              </Hint>
            </p>
          </li>
          <li className="stack-xs">
            <h2>Watch it launch, then claim your share</h2>
            <p className="meta-txt">Our keeper closes the raise and launches the token on Flap.</p>
          </li>
        </ol>
        <p className="meta-txt">
          Guest raise contract: <a className="accent-link num" href={addressUrl(guestRaise.address)} target="_blank" rel="noreferrer">{shortHex(guestRaise.address)}</a>
        </p>
      </div>
    </div>
  );
}
