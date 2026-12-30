import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bot, Check, Lock, Play, Timer } from "lucide-react";
import { formatEther, parseEventLogs, type Address, type Hex, type PublicClient } from "viem";
import { useAccount, useBalance, usePublicClient, useWalletClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { FactStrip } from "../components/FactStrip";
import { GasFaucet } from "../components/GasFaucet";
import { Hint, HintButton } from "../components/HintButton";
import { PriceLadder } from "../components/PriceLadder";
import { ConnectButton, useTemporaryWallet } from "../components/WalletConnection";
import { CUSD_ADDRESS, PORTAL_ABI, PORTAL_ADDRESS, addressUrl, shortHex, txUrl } from "../lib/contracts";
import { sealAmount, sealLimit, sendAmount, sendLimit, type FlowContext } from "../lib/contribute-flow";
import { findSalt } from "../lib/find-salt";
import { describeError } from "../lib/friendly-error";
import {
  GUEST_RAISE_ABI, guestContracts, guestGas, guestTerms, readGuestContract, startGas, startOption, type GuestContract, type StartLimit,
} from "../lib/guest-raise";
import { receiptKey, saveReceipt } from "../lib/raise-receipts";
import { crowdContribution } from "../lib/standard-wrap";
import { usePageMeta } from "../lib/use-page-meta";
import { TEMPORARY_WALLET } from "../lib/wagmi";
import { waitForSuccess } from "../lib/wait-for-success";
import { walletAmount } from "../lib/wallet-amount";
import * as zama from "../lib/zama";

const LIMITS: Record<StartLimit, string> = {
  wallet: "This wallet has started two guest raises today.",
  daily: "Today's free guest raises are used up. More open at midnight UTC.",
  empty: "Our test BNB for guest raises has run out.",
};

/** One of the higher prices, so that a visitor who changes nothing usually buys. */
const FIRST_LEVEL = 5;
const PARTS = ["Encrypt what you chose", "Create the raise", "Send it encrypted"];

const portal = { address: PORTAL_ADDRESS, abi: PORTAL_ABI } as const;

async function readStart(client: PublicClient, { address, priced }: GuestContract, wallet: Address) {
  const contract = { address, abi: GUEST_RAISE_ABI } as const;
  const day = BigInt(Math.floor(Date.now() / 86_400_000));
  const [paidForWallet, perWallet, paidToday, dailyLimit, funds, fee, walletBalance] = await Promise.all([
    client.readContract({ ...contract, functionName: "paidFor", args: [day, wallet] }),
    client.readContract({ ...contract, functionName: "PAID_PER_WALLET" }),
    client.readContract({ ...contract, functionName: "paidOn", args: [day] }),
    client.readContract({ ...contract, functionName: "dailyLimit" }),
    client.getBalance({ address }),
    client.readContract({ ...portal, functionName: "SALT_LOCK_FEE" }),
    client.getBalance({ address: wallet }),
  ]);
  return { fee, option: startOption({ paidForWallet, perWallet, paidToday, dailyLimit, funds, fee, walletBalance }, priced) };
}

export function Guest() {
  usePageMeta("Guest raise", "Take a private raise from your first contribution to the token launch, on your own, on BSC Testnet.");
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: guest, isError } = useQuery({ queryKey: ["guest-contract"], queryFn: () => readGuestContract(publicClient!), enabled: !!publicClient, staleTime: Infinity });
  // Without an answer from the chain the page still opens, on the contract that has always been there.
  const contract = guest ?? (isError ? guestContracts.at(-1)! : undefined);
  return contract ? <GuestStart guest={contract} /> : <div className="page-loader" role="status">Loading page</div>;
}

function GuestStart({ guest }: { guest: GuestContract }) {
  const { priced } = guest;
  const terms = guestTerms(priced);
  const contract = { address: guest.address, abi: GUEST_RAISE_ABI } as const;
  const { address, chainId, connector } = useAccount();
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const { data: walletClient } = useWalletClient({ chainId: bscTestnet.id });
  const { data: gas } = useBalance({ address, chainId: bscTestnet.id, query: { refetchInterval: 10_000 } });
  const connectTemporary = useTemporaryWallet();
  const navigate = useNavigate();
  const [level, setLevel] = useState(FIRST_LEVEL);
  const [amount, setAmount] = useState(() => crowdContribution({ ...terms, minContributors: priced ? 2 : 3 }));
  /** The visitor pressed start. It runs once the wallet, its gas and the chain reads are there. */
  const [wanted, setWanted] = useState(false);
  const [part, setPart] = useState(-1);
  const [status, setStatus] = useState("");
  const [hash, setHash] = useState<Hex>();
  const { data: start, isError, refetch } = useQuery({
    queryKey: ["guest-raise", guest.address, address],
    queryFn: () => readStart(publicClient as PublicClient, guest, address!),
    enabled: !!publicClient && !!address,
    refetchInterval: 30_000,
  });
  const busy = part >= 0;
  const option = start?.option;
  const pays = option?.kind === "pay";
  const fee = start ? formatEther(start.fee) : "";
  const temporary = connector?.id === TEMPORARY_WALLET;
  const units = walletAmount(amount) ? zama.parseUnits6(walletAmount(amount)!) : 0n;
  const problem = units === 0n ? "Enter a positive amount, like 1500."
    : units > terms.walletCap ? `The limit is ${zama.formatUnits6(terms.walletCap)} USD per wallet.` : null;
  const blocked = busy ? "Your raise is starting." : problem
    || (!!address && ((chainId !== bscTestnet.id && "Switch your wallet to BSC Testnet (chain 97).")
      || (isError ? "Could not read BSC Testnet. Try again shortly." : option?.kind === "closed" && LIMITS[option.why])));
  const ready = !!publicClient && !!walletClient && !!address && !!option && !!gas && gas.value >= guestGas(priced) && !blocked;

  useEffect(() => {
    if (!wanted || !ready) return;
    setWanted(false);
    void run();
  });

  async function run() {
    if (!publicClient || !walletClient || !address || !start) return;
    const ctx: FlowContext = { client: publicClient, wallet: walletClient, account: address, zama, onStatus: setStatus };
    let raise: Address | undefined;
    setPart(0);
    setHash(undefined);
    try {
      setStatus("Finding a token address that ends in 7777...");
      const salt = await findSalt();
      const request = {
        ...contract, functionName: "start", args: [salt], account: address, chain: bscTestnet,
        value: pays ? start.fee : 0n, gas: startGas(priced),
      } as const;
      // The salt fixes the raise's address, so both values can be encrypted before its clock starts.
      const { result: expected } = await publicClient.simulateContract(request);
      const limit = priced ? await sealLimit(ctx, expected, level) : null;
      const sealed = await sealAmount(ctx, CUSD_ADDRESS, units);

      setPart(1);
      setStatus(temporary ? "Creating your raise..." : "Confirm in your wallet. Two or three requests follow each other.");
      const sent = await walletClient.writeContract({ ...request, account: walletClient.account });
      setHash(sent);
      const receipt = await waitForSuccess(publicClient, sent);
      const [started] = parseEventLogs({ abi: GUEST_RAISE_ABI, eventName: "GuestRaiseStarted", logs: receipt.logs });
      if (!started) throw new Error("The raise was created, but its address could not be read. Open the transaction on BscScan");
      raise = started.args.raise;
      saveReceipt(receiptKey(raise, address), { action: "create", hash: receipt.transactionHash, status: "confirmed" });

      setPart(2);
      setStatus("Sending your encrypted values...");
      if (limit) await sendLimit(ctx, raise, raise === expected ? limit : await sealLimit(ctx, raise, level));
      await sendAmount(ctx, { address: raise, cQuote: CUSD_ADDRESS, priced }, sealed);
    } catch (err) {
      setStatus(describeError(err, raise ? "Your raise is open, but the contribution was not sent" : "The raise did not start"));
      void refetch();
    } finally {
      setPart(-1);
    }
    // The raise page has the same form, for whatever did not go through here.
    if (raise) {
      navigate(`/raise/${raise}`);
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }

  async function begin(withTemporary: boolean) {
    setWanted(true);
    setStatus(withTemporary ? "Making a wallet and getting its test BNB..." : "Checking your wallet...");
    if (withTemporary && !await connectTemporary()) {
      setWanted(false);
      setStatus("");
    }
  }

  return (
    <div className="section-pad-tight">
      <div className="container guest-page stack-lg">
        <header className="stack-sm">
          <h1>Guest raise</h1>
          <p className="lead">Run a whole private raise with one button. The page does every step.</p>
          <FactStrip label="About a guest raise" items={[
            [Bot, <span className="with-hint">Two of the three wallets are ours
              <Hint label="About our two wallets">
                They are contracts we wrote, {shortHex(guest.fillers[0])} and {shortHex(guest.fillers[1])}, not people. The chain
                draws each of their amounts{priced && " and price limits"} at random while encrypted.
              </Hint></span>],
            [Lock, <span className="with-hint">{priced ? "Your limit and amount stay encrypted" : "Your amount stays encrypted"}
              <Hint label="About your amount">
                {priced
                  ? "Only you can open them. The total that opens also holds random amounts of ours, so it shows at most the range yours is in. If your limit was too low, it holds nothing of yours."
                  : "Nobody can open it but you. When the raise succeeds its total becomes public, and with only three wallets that total gives away the range your amount is in."}
              </Hint></span>],
            [Timer, priced ? "About three minutes" : "About six minutes"],
          ]} />
        </header>

        <ol className="guest-steps">
          <li className="stack-sm">
            <h2>{priced ? "Pick your secret limit and amount" : "Pick your secret amount"}</h2>
            {priced && <PriceLadder terms={terms} symbol="USD" picked={level} onPick={setLevel} disabled={busy} />}
            <div className="field-group">
              <div className="with-hint">
                <label htmlFor="guest-amount" className="meta-txt">Amount in test USD</label>
                <Hint label="About the two endings">
                  {priced
                    ? "Pick the lowest price to see the other ending: the final price ends up above your limit, and all your money comes back."
                    : "Send 167 or more and the raise succeeds. Send less and you see the other ending: it fails, the total stays sealed and you get your money back."}
                </Hint>
              </div>
              <input id="guest-amount" type="text" inputMode="decimal" className="input num" value={amount} disabled={busy}
                aria-invalid={!!problem} aria-describedby={problem ? "guest-amount-problem" : undefined} onChange={(e) => setAmount(e.target.value)} />
              {problem && <p id="guest-amount-problem" className="meta-txt err-txt" role="status">{problem}</p>}
            </div>
          </li>
          <li className="stack-sm">
            <h2>Start</h2>
            <GasFaucet auto={temporary} connect={false} need={guestGas(priced)} />
            {pays && <p className="meta-txt" role="status">{LIMITS[option.why]} You can still start one if you pay Flap's fee of {fee} test BNB.</p>}
            {option?.kind === "closed" && <p className="meta-txt" role="status">{LIMITS[option.why]}</p>}
            <div className="row-wrap">
              <HintButton type="button" className="btn btn--primary" reason={blocked || (wanted && "Waiting for the wallet and its test BNB.")} onClick={() => void begin(!address)}>
                <Play size={14} aria-hidden="true" />
                <span>{busy || wanted ? "Starting..." : pays ? `Start and pay ${fee} test BNB` : "Start a guest raise"}</span>
              </HintButton>
              {!address && !wanted && <ConnectButton />}
            </div>
            <p className="meta-txt with-hint">
              {!address ? "Uses a temporary wallet, for test money only" : temporary ? "The temporary wallet confirms by itself" : "Your wallet confirms each step"}
              <Hint label="About the wallet">
                The temporary wallet needs no extension. Its key is made in this browser and stays here, so never send it real money. Our
                contract pays Flap's fee, up to two raises per wallet and ten a day.
              </Hint>
            </p>
            {busy && <ol className="flow-parts" aria-label="Progress">
              {PARTS.map((text, i) => <li key={text} data-state={i < part ? "completed" : i === part ? "active" : "inactive"}><Check size={14} aria-hidden="true" />{text}</li>)}
            </ol>}
            {status && <p className="meta-txt" role="status">
              {wanted && gas && gas.value < guestGas(priced) ? "Waiting for test BNB..." : status} {hash && <a className="accent-link" href={txUrl(hash)} target="_blank" rel="noreferrer">View transaction</a>}
            </p>}
          </li>
          <li className="stack-xs">
            <h2>Watch it finish</h2>
            <p className="meta-txt">Our keeper launches the token on Flap. Then the page claims for you{priced && " and collects your dividend"}.</p>
          </li>
        </ol>
        <p className="meta-txt">
          Guest raise contract: <a className="accent-link num" href={addressUrl(guest.address)} target="_blank" rel="noreferrer">{shortHex(guest.address)}</a>
        </p>
      </div>
    </div>
  );
}
