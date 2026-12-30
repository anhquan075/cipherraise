import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Check, Play, Rocket, Undo2 } from "lucide-react";
import { formatEther, type Address, type Hex } from "viem";
import { useAccount, useBalance, usePublicClient, useWalletClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { Hint, HintButton } from "../components/HintButton";
import { ConnectButton } from "../components/WalletConnection";
import { BSC_TESTNET_RPC, addressUrl, shortHex, txUrl } from "../lib/contracts";
import { findSalt } from "../lib/find-salt";
import { describeError } from "../lib/friendly-error";
import { guestContracts } from "../lib/guest-raise";
import { readGuestSetup, setUpGuest, setupCost, setupSteps, type SetupStep } from "../lib/guest-setup";
import { createDynamicRpcTransport } from "../lib/nym-transport";
import { RUN_COST, RUN_PARTS, loadRun, newRun, runParts, runTeam, saveRun, type RunPart, type TeamRun } from "../lib/team-run";
import type { PriceRun } from "../lib/price-run";
import { usePageMeta } from "../lib/use-page-meta";
import * as zama from "../lib/zama";

const SETUP: Record<SetupStep, string> = {
  deploy: "Deploy the contract", withdraw: "Take back the older contract's test BNB", fund: "Give it 0.1 test BNB",
};
const RUNS: Record<PriceRun, { title: string; text: string }> = {
  price: { title: "Five wallets, one priced out", text: "Four buy. One set its price too low and gets its money back." },
  "price-miss": { title: "Three wallets, no price reached", text: "The raise opens two zeros and refunds everyone." },
};
const bnb = (wei: bigint) => `${Number(formatEther(wei)).toLocaleString("en-US", { maximumFractionDigits: 4 })} test BNB`;

function useWalletReady(cost: bigint | undefined) {
  const { address, chainId } = useAccount();
  const { data: wallet } = useWalletClient({ chainId: bscTestnet.id });
  const { data: gas } = useBalance({ address, chainId: bscTestnet.id, query: { refetchInterval: 10_000 } });
  const reason = !address ? "Connect a wallet first."
    : chainId !== bscTestnet.id ? "Switch your wallet to BSC Testnet (chain 97)."
    : cost !== undefined && gas && gas.value < cost ? `This wallet needs ${bnb(cost)}. It has ${bnb(gas.value)}.`
    : !wallet || !gas || cost === undefined ? "Reading your wallet." : null;
  return { address, wallet, reason };
}

function Steps({ list }: { list: { key: string; text: string; state: "inactive" | "active" | "completed"; hash?: Hex }[] }) {
  return (
    <ol className="flow-parts" aria-label="Progress">
      {list.map(({ key, text, state, hash }) => (
        <li key={key} data-state={state}>
          <Check size={14} aria-hidden="true" />{hash ? <a className="accent-link" href={txUrl(hash)} target="_blank" rel="noreferrer">{text}</a> : text}
          {state === "completed" && <span className="visually-hidden">completed</span>}
        </li>
      ))}
    </ol>
  );
}

function GuestSetupPanel() {
  const client = usePublicClient({ chainId: bscTestnet.id });
  const { address: account } = useAccount();
  const { data: setup, refetch } = useQuery({ queryKey: ["guest-setup"], queryFn: () => readGuestSetup(client!), enabled: !!client });
  const { address, wallet, reason } = useWalletReady(setup && account ? setupCost(setup, account) : undefined);
  const [plan, setPlan] = useState<SetupStep[]>([]);
  const [steps, setSteps] = useState<Partial<Record<SetupStep, Hex | "active">>>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [next] = guestContracts;
  const left = setup ? setupSteps(setup, account ?? setup.oldOwner) : [];
  const ready = !!setup && left.length === 0;

  async function run() {
    if (!client || !wallet || !address) return;
    setBusy(true);
    setSteps({});
    setStatus("Confirm each step in your wallet.");
    try {
      const [{ initCode }, now] = await Promise.all([import("../data/guest-deploy.json"), readGuestSetup(client)]);
      setPlan(setupSteps(now, address));
      await setUpGuest({ client, wallet, account: address, initCode: initCode as Hex }, now, (step, hash) => setSteps((old) => ({ ...old, [step]: hash ?? "active" })));
      setStatus("");
    } catch (err) {
      setStatus(describeError(err, "That step did not go through"));
    } finally {
      await refetch();
      setBusy(false);
    }
  }

  const shown = plan.length ? plan : left;
  return (
    <section className="well stack-sm" aria-labelledby="setup-title" data-testid="guest-setup">
      <h2 id="setup-title" className="with-hint">Guest raise with hidden limits
        <Hint label="About this contract">
          Any wallet can deploy it and it always gets the same address. The Guest page switches to it by itself once it holds test BNB.
        </Hint>
      </h2>
      <p className="meta-txt">Contract: <a className="accent-link num" href={addressUrl(next.address)} target="_blank" rel="noreferrer">{shortHex(next.address)}</a></p>
      {ready
        ? <p className="ok-txt row-wrap"><Check size={14} aria-hidden="true" />Live, with {bnb(setup.funds)}. <Link className="accent-link" to="/guest">Open the Guest page</Link></p>
        : <>
          <Steps list={shown.map((key) => ({
            key, text: SETUP[key], state: steps[key] === "active" ? "active" : steps[key] ? "completed" : "inactive", hash: steps[key] === "active" ? undefined : steps[key] as Hex | undefined,
          }))} />
          <div className="row-wrap">
            <HintButton type="button" className="btn btn--primary" reason={busy ? "Your wallet has a request open." : reason} onClick={() => void run()}>
              <Rocket size={14} aria-hidden="true" /><span>{busy ? "Setting it up..." : "Set it up"}</span>
            </HintButton>
          </div>
        </>}
      {status && <p className="meta-txt" role="status">{status}</p>}
    </section>
  );
}

function RunPanel() {
  const client = usePublicClient({ chainId: bscTestnet.id });
  const [run, setRun] = useState<TeamRun | null>(() => {
    try { return loadRun(localStorage); } catch { return null; }
  });
  const [kind, setKind] = useState<PriceRun>("price");
  const [active, setActive] = useState<RunPart>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const finished = !!run && runParts(run.kind).every((part) => run.done.includes(part));
  const current = run && !finished ? run : null;
  const { address, wallet, reason } = useWalletReady(current?.paid ? 0n : RUN_COST[kind]);
  // Only the payment needs the wallet. After it, a reload goes on without one.
  const blocked = busy ? "This run is under way." : current?.paid ? null : reason;

  const keep = (next: TeamRun) => {
    saveRun(localStorage, next);
    setRun(next);
  };

  async function go(stop = false) {
    if (!client) return;
    setBusy(true);
    setStatus("");
    try {
      let next = current?.paid ? current : null;
      if (!next) {
        if (!address) return;
        next = await newRun(kind, address);
        // Before any money moves: a browser that cannot keep the keys stops here.
        keep(next);
        setStatus("Confirm one payment in your wallet. The page does the rest.");
      }
      const result = await runTeam({
        client, payer: wallet!, zama, findSalt, transport: createDynamicRpcTransport(BSC_TESTNET_RPC), save: keep, stop,
        onPart: (part) => { setActive(part); if (part !== "pay") setStatus(""); },
      }, next);
      if (stop) {
        keep({ ...result, done: runParts(result.kind) });
        setStatus("Stopped. The leftover test BNB is back in the wallet that paid.");
      }
    } catch (err) {
      setStatus(describeError(err, "This run stopped"));
    } finally {
      setActive(undefined);
      setBusy(false);
    }
  }

  const shown = busy || current?.paid || finished ? run : null;
  const result = run && finished && run.bought !== undefined ? run : null;
  return (
    <section className="well stack-sm" aria-labelledby="run-title" data-testid="team-run">
      <h2 id="run-title" className="with-hint">Run a raise with our own wallets
        <Hint label="About the wallets">
          The page makes them here and each signs for itself. They are ours, not visitors. Amounts and limits are random and never shown.
        </Hint>
      </h2>
      <fieldset className="run-choice" disabled={busy || !!current?.paid}>
        <legend className="visually-hidden">Which run</legend>
        {(Object.keys(RUNS) as PriceRun[]).map((key) => (
          <label key={key}>
            <input type="radio" name="team-run" checked={(current?.paid ? current.kind : kind) === key} onChange={() => setKind(key)} />
            <span><strong>{RUNS[key].title}.</strong> <span className="meta-txt">{RUNS[key].text}</span></span>
          </label>
        ))}
      </fieldset>
      <div className="row-wrap">
        <HintButton type="button" className="btn btn--primary" reason={blocked} onClick={() => void go()}>
          <Play size={14} aria-hidden="true" /><span>{busy ? "Running..." : current?.paid ? "Go on" : `Pay ${bnb(RUN_COST[kind])} and run`}</span>
        </HintButton>
        {current?.paid && !busy && <button type="button" className="btn btn--ghost" onClick={() => void go(true)}><Undo2 size={14} aria-hidden="true" />Stop and send the rest back</button>}
      </div>
      {!shown && <p className="meta-txt">You confirm once. It takes about twelve minutes, so keep this page open.</p>}
      {status && <p className="meta-txt" role="status">{status}</p>}
      {shown?.raise && <p>Raise: <Link className="accent-link num" to={`/raise/${shown.raise}`} target="_blank">{shortHex(shown.raise)}</Link></p>}
      {shown && <Steps list={runParts(shown.kind).map((key) => ({
        key, text: RUN_PARTS[key], state: shown.done.includes(key) ? "completed" : key === active ? "active" : "inactive", hash: key === "pay" ? shown.paid : undefined,
      }))} />}
      {result && <p className="ok-txt" role="status">
        {result.kind === "price" ? `${result.bought} wallets bought and ${result.refunded} got all its money back.` : `All ${result.refunded} wallets got all their money back.`}
      </p>}
      {shown && <p className="meta-txt">Our wallets: {shown.addresses.map((wallet: Address, i) => <span key={wallet}>
        {i > 0 && ", "}<a className="accent-link num" href={addressUrl(wallet)} target="_blank" rel="noreferrer">{shortHex(wallet)}</a>
      </span>)}</p>}
    </section>
  );
}

/** Not linked from the site: what the team does on chain, with a wallet in the browser instead of a script. */
export function Team() {
  usePageMeta("Team runs", "Set up the guest raise and run recorded raises with our own wallets, on BSC Testnet.");
  const { address } = useAccount();
  return (
    <div className="section-pad-tight">
      <div className="container guest-page stack-lg">
        <header className="stack-sm">
          <h1>Team runs</h1>
          <p className="lead">Testnet work for the CipherRaise team.</p>
          {!address && <div><ConnectButton primary /></div>}
        </header>
        <GuestSetupPanel />
        <RunPanel />
      </div>
    </div>
  );
}
