import {
  createWalletClient, custom, parseAbi, parseEther, zeroHash, type Address, type Hex, type PublicClient, type Transport, type WalletClient,
} from "viem";
import { bscTestnet } from "viem/chains";
import { runFinishStep, type FinishRaise } from "./auto-finish.ts";
import { CQUOTE_ABI, CUSD_ADDRESS, ERC20_ABI, LAUNCHER_ABI, PORTAL_ABI, PORTAL_ADDRESS, QUOTE_USD_ADDRESS, ROUTER_ADDRESS, VAULT_ABI } from "./contracts.ts";
import { contribute, readBid, type FlowContext } from "./contribute-flow.ts";
import { FLAP_DEFAULTS, flapRequest } from "./create-request.ts";
import { classifyError } from "./friendly-error.ts";
import { PRICE_FACTORY_ADDRESS, PRICE_VAULT_FACTORY_ADDRESS } from "./price-limit.ts";
import { PRICE_RUN_WALLETS, drawPriceRun, priceRunTerms, type PriceRun } from "./price-run.ts";
import { createTemporaryWallet } from "./temporary-wallet.ts";
import { waitForSuccess } from "./wait-for-success.ts";

/** What the paying wallet sends once: Flap's fee and the gas of every wallet. What is left at the end goes back to it. */
export const RUN_COST: Record<PriceRun, bigint> = { price: parseEther("0.016"), "price-miss": parseEther("0.012") };
/** Seconds the sale stays open, for the proofs and four transactions of each wallet. */
const SALE_SECONDS: Record<PriceRun, number> = { price: 420, "price-miss": 300 };
/** Gas money for each wallet after the first, about three times what it uses at 0.1 gwei. */
const EACH = parseEther("0.002");
/** The wallet that buys and sells the token once, so that there is trading tax to share. */
const TRADER = 3;
const TRADE = parseEther("2500");

const ROUTER_ABI = parseAbi([
  "function swapExactTokensForTokensSupportingFeeOnTransferTokens(uint256 amountIn, uint256 amountOutMin, address[] path, address to, uint256 deadline)",
]);

export const RUN_PARTS = {
  pay: "Pay for the run", share: "Give each wallet gas", create: "Create the raise", send: "Send every encrypted limit and amount",
  settle: "Wait for our keeper", claim: "Claim for every wallet", check: "Check what each wallet got", trade: "Trade the token once",
  dividend: "Claim every dividend", back: "Send the leftover back",
} as const;
export type RunPart = keyof typeof RUN_PARTS;
export const runParts = (kind: PriceRun) => (Object.keys(RUN_PARTS) as RunPart[]).filter((part) => kind === "price" || (part !== "trade" && part !== "dividend"));

/** One run, kept in this browser so that a reload can go on with it. The keys hold test money only. */
export interface TeamRun {
  kind: PriceRun;
  keys: Hex[];
  bids: { amount: string; level: number }[];
  payer: Address;
  addresses: Address[];
  paid?: Hex;
  raise?: Address;
  done: RunPart[];
  /** How many wallets got tokens, and how many got every unit of their money back. */
  bought?: number;
  refunded?: number;
}

const random = (max: number) => {
  // Rejects the uneven tail, so every number is as likely.
  const top = Math.floor(2 ** 32 / max) * max;
  for (;;) {
    const [value] = crypto.getRandomValues(new Uint32Array(1));
    if (value! < top) return value! % max;
  }
};

export async function newRun(kind: PriceRun, payer: Address): Promise<TeamRun> {
  const { generatePrivateKey, privateKeyToAddress } = await import("viem/accounts");
  const keys = Array.from({ length: PRICE_RUN_WALLETS[kind] }, generatePrivateKey);
  return {
    kind, keys, payer, done: [], addresses: keys.map(privateKeyToAddress),
    bids: drawPriceRun(kind, keys.length, random).map(({ amount, level }) => ({ amount: amount.toString(), level })),
  };
}

const STORED = "cipherraise.team-run";
export function loadRun(storage: Pick<Storage, "getItem">): TeamRun | null {
  try {
    const run = JSON.parse(storage.getItem(STORED) ?? "null") as TeamRun | null;
    return run && run.kind in PRICE_RUN_WALLETS && run.keys.length === PRICE_RUN_WALLETS[run.kind] ? run : null;
  } catch {
    return null;
  }
}
/** A run whose money could be lost with its keys must not start in a browser that cannot keep them. */
export function saveRun(storage: Pick<Storage, "setItem">, run: TeamRun) {
  storage.setItem(STORED, JSON.stringify(run));
}

/** A wallet that signs by itself, as the visitor's temporary one does, with a key of the run. */
function walletFor(key: Hex, account: Address, transport: Transport): WalletClient {
  const kept: Record<string, string> = { "cipherraise.temporary-wallet": key, "cipherraise.temporary-wallet.connected": "1" };
  const provider = createTemporaryWallet({ storage: () => ({ getItem: (k) => kept[k] ?? null, setItem() {}, removeItem() {} }), transport });
  return createWalletClient({ account, chain: bscTestnet, transport: custom(provider as never) });
}

export interface RunContext {
  client: PublicClient;
  /** The connected wallet, which pays once. */
  payer: WalletClient;
  transport: Transport;
  zama: FlowContext["zama"];
  /** Looks for a launch salt that gives a token address ending in 7777. */
  findSalt: () => Promise<Hex>;
  save: (run: TeamRun) => void;
  onPart: (part: RunPart) => void;
  pause?: (ms: number) => Promise<void>;
  /** Only sends the test BNB back to the paying wallet, for a run that cannot go on. */
  stop?: boolean;
}

/**
 * Takes a run from the payment to the end. Every part first reads what the chain already shows, so calling it again after a
 * reload or an error goes on where it stopped.
 */
export async function runTeam({ client, payer, transport, zama, findSalt, save, onPart, stop = false, pause = (ms) => new Promise((r) => setTimeout(r, ms)) }: RunContext, run: TeamRun): Promise<TeamRun> {
  const terms = priceRunTerms(run.kind);
  const wallets = run.keys.map((key, i) => walletFor(key, run.addresses[i]!, transport));
  const update = (change: Partial<TeamRun>) => save(run = { ...run, ...change });
  const write = async (i: number, request: object) => {
    const hash = await wallets[i]!.writeContract({ ...request, account: run.addresses[i], chain: bscTestnet } as never);
    await waitForSuccess(client, hash);
  };
  /** Zama's kit works for one wallet at a time, so the wallets take turns with it and do the rest side by side. */
  let turn: Promise<unknown> = Promise.resolve();
  const queue = <A, R>(work: (args: A) => Promise<R>) => (args: A): Promise<R> => {
    const next = turn.then(() => work(args));
    turn = next.catch(() => undefined);
    return next;
  };
  const kit = {
    // A proof names the wallet it is for and needs no signature, so one wallet's kit makes them all.
    encryptUint64Value: queue((args) => zama.encryptUint64Value({ ...args, walletClient: wallets[0]! })),
    encryptPriceLevel: queue((args) => zama.encryptPriceLevel({ ...args, walletClient: wallets[0]! })),
    decryptUserHandle: queue(async (args) => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await zama.decryptUserHandle(args);
        } catch (error) {
          // Zama's service can be a few blocks behind the transaction that made a value.
          if (attempt === 5) throw error;
          await pause(5_000);
        }
      }
    }),
  } as FlowContext["zama"];
  /** Everyone at once. All of them end before an error is thrown, so nothing goes on behind a stopped run. */
  const everyone = async <R>(work: (i: number) => Promise<R>): Promise<R[]> => {
    const results = await Promise.allSettled(wallets.map((_, i) => work(i)));
    const failed = results.find((r) => r.status === "rejected");
    if (failed) throw failed.reason;
    return results.map((r) => (r as PromiseFulfilledResult<R>).value);
  };
  const raiseRead = <T>(functionName: string, args: unknown[] = []) =>
    client.readContract({ address: run.raise!, abi: LAUNCHER_ABI, functionName, args } as never) as Promise<T>;
  const held = async (i: number, token: Address) => {
    const handle = await client.readContract({ address: token, abi: CQUOTE_ABI, functionName: "confidentialBalanceOf", args: [run.addresses[i]!] });
    return handle === zeroHash ? 0n : kit.decryptUserHandle({ publicClient: client, walletClient: wallets[i]!, handle, contractAddress: token });
  };
  const finishRaise = async (): Promise<FinishRaise> => ({
    address: run.raise!, state: run.kind === "price" ? 4 : 2, priced: true, launcherKind: "flap", taxVault: await raiseRead<Address>("taxVault"),
  });
  const wrap = terms.walletCap;

  const parts: Record<RunPart, () => Promise<void>> = {
    async pay() {
      if (!run.paid) {
        const hash = await payer.sendTransaction({ account: payer.account ?? run.payer, chain: bscTestnet, to: run.addresses[0]!, value: RUN_COST[run.kind], gas: 21_000n });
        update({ paid: hash });
      }
      await waitForSuccess(client, run.paid!);
    },
    async share() {
      for (const to of run.addresses.slice(1)) {
        if (await client.getBalance({ address: to }) > 0n || await client.getTransactionCount({ address: to }) > 0) continue;
        await waitForSuccess(client, await wallets[0]!.sendTransaction({ account: run.addresses[0]!, chain: bscTestnet, to, value: EACH, gas: 21_000n }));
      }
    },
    async create() {
      // The salt fixes the raise's address, so a reload finds a raise that was already created there.
      if (run.raise && (await client.getCode({ address: run.raise }) ?? "0x") !== "0x") return;
      const fee = await client.readContract({ address: PORTAL_ADDRESS, abi: PORTAL_ABI, functionName: "SALT_LOCK_FEE" });
      const units = (value: bigint) => String(value / 1_000_000n);
      const request = flapRequest({
        ...FLAP_DEFAULTS, name: `CipherRaise team run, ${wallets.length} wallets`, symbol: "CTEAM", salt: await findSalt(),
        minRaise: units(terms.minRaise), hardCap: units(terms.hardCap), walletCap: units(terms.walletCap),
        minContributors: String(terms.minContributors), saleDuration: String(SALE_SECONDS[run.kind]), vaultFactory: PRICE_VAULT_FACTORY_ADDRESS!,
      }, run.addresses[0]!, fee, PRICE_FACTORY_ADDRESS!);
      const { result } = await client.simulateContract(request);
      update({ raise: result as Address });
      await write(0, request);
    },
    async send() {
      const saleDeadline = await raiseRead<bigint>("saleDeadline");
      const raise = { address: run.raise!, cQuote: CUSD_ADDRESS, underlyingToken: QUOTE_USD_ADDRESS, walletCap: terms.walletCap, saleDeadline, priced: true, quoteSymbol: "USD" };
      await everyone(async (i) => {
        const account = run.addresses[i]!;
        const bid = await readBid(client, run.raise!, account);
        if (bid.sent) return;
        await contribute({ client, wallet: wallets[i]!, account, zama: kit, onStatus() {} }, raise, {
          amount: BigInt(run.bids[i]!.amount), wrap, level: bid.limited ? null : run.bids[i]!.level, funding: "mint", onPart() {},
        });
      });
    },
    async settle() {
      const end = run.kind === "price" ? 4 : 2;
      const deadline = Number(await raiseRead<bigint>("saleDeadline"));
      for (;;) {
        const state = Number(await raiseRead<number>("state").catch(() => -1));
        if (state === end) return;
        if (state === 2 || state === 4) throw new Error("The raise ended the other way than this run was drawn for");
        if (Date.now() / 1000 > deadline + 900) throw new Error("Our keeper has not settled this raise in 15 minutes. Press Go on to wait again");
        await pause(4_000);
      }
    },
    async claim() {
      const raise = await finishRaise();
      const [step, flag] = run.kind === "price" ? ["claim", "claimed"] as const : ["refund", "refunded"] as const;
      await everyone(async (i) => {
        if (!await raiseRead<boolean>(flag, [run.addresses[i]!])) await runFinishStep({ client, wallet: wallets[i]!, account: run.addresses[i]! }, step, raise);
      });
    },
    async check() {
      const share = run.kind === "price" ? await raiseRead<Address>("shareToken") : null;
      const got = await everyone(async (i) => ({ tokens: share ? await held(i, share) : 0n, money: await held(i, CUSD_ADDRESS) }));
      // Each wallet wrapped the same public amount, once or, after a lost connection, twice. One that did not buy holds all of it again.
      const bought = got.filter(({ tokens }) => tokens > 0n).length;
      const refunded = got.filter(({ tokens, money }) => tokens === 0n && money > 0n && money % wrap === 0n).length;
      if (bought + refunded !== wallets.length || bought !== (run.kind === "price" ? 4 : 0)) throw new Error("A wallet did not get what it should have");
      update({ bought, refunded });
    },
    async trade() {
      const [token, vault, account] = [await raiseRead<Address>("launchedToken"), await raiseRead<Address>("taxVault"), run.addresses[TRADER]!];
      const synced = () => client.readContract({ address: vault, abi: VAULT_ABI, functionName: "totalRevenueSynced" });
      if (await synced() > 0n) return;
      const balance = (address: Address) => client.readContract({ address, abi: ERC20_ABI, functionName: "balanceOf", args: [account] });
      const swap = (amount: bigint, path: Address[]) => ({
        address: ROUTER_ADDRESS, abi: ROUTER_ABI, functionName: "swapExactTokensForTokensSupportingFeeOnTransferTokens",
        args: [amount, 0n, path, account, BigInt(Math.floor(Date.now() / 1000) + 1_200)], gas: 3_000_000n,
      });
      const approve = (address: Address, amount: bigint) => ({ address, abi: ERC20_ABI, functionName: "approve", args: [ROUTER_ADDRESS, amount], gas: 120_000n });
      if (await balance(token) === 0n) {
        await write(TRADER, { address: QUOTE_USD_ADDRESS, abi: ERC20_ABI, functionName: "mint", args: [account, TRADE], gas: 200_000n });
        await write(TRADER, approve(QUOTE_USD_ADDRESS, TRADE));
        await write(TRADER, swap(TRADE, [QUOTE_USD_ADDRESS, token]));
      }
      const tokens = await balance(token);
      await write(TRADER, approve(token, tokens));
      await write(TRADER, swap(tokens * 8n / 10n, [token, QUOTE_USD_ADDRESS]));
      await write(0, { address: vault, abi: VAULT_ABI, functionName: "syncRevenue", gas: 3_000_000n });
      if (await synced() === 0n) throw new Error("The vault took in no trading tax");
    },
    async dividend() {
      const raise = await finishRaise();
      await everyone(async (i) => {
        const taken = await client.readContract({ address: raise.taxVault, abi: VAULT_ABI, functionName: "claimedTax", args: [run.addresses[i]!] });
        if (taken === zeroHash) await runFinishStep({ client, wallet: wallets[i]!, account: run.addresses[i]! }, "dividend", raise);
      });
    },
    async back() {
      const quoted = await client.getGasPrice();
      // More gas than a plain transfer, because the paying wallet can be a smart account. Twice the price, because the
      // wallet reads it again when it sends.
      const limit = 60_000n;
      const gas = limit * 2n * (quoted > 100_000_000n ? quoted : 100_000_000n);
      await everyone(async (i) => {
        const left = await client.getBalance({ address: run.addresses[i]! });
        if (left <= 2n * gas) return;
        await waitForSuccess(client, await wallets[i]!.sendTransaction({ account: run.addresses[i]!, chain: bscTestnet, to: run.payer, value: left - gas, gas: limit }));
      });
    },
  };

  if (stop) {
    await parts.back();
    return run;
  }
  for (const part of runParts(run.kind)) {
    if (run.done.includes(part)) continue;
    onPart(part);
    for (let attempt = 1; ; attempt++) {
      try {
        await parts[part]();
        break;
      } catch (error) {
        // A lost connection must not end a run that needs nobody. The payment is never tried twice.
        if (part === "pay" || attempt === 4 || classifyError(error) !== "network") throw error;
        await pause(6_000);
      }
    }
    update({ done: [...run.done, part] });
  }
  return run;
}
