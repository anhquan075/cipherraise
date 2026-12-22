import { CHIPS, callToken, type Chip } from "./sandbox-money";
import type { NodeKey } from "./sandbox-flow-nodes";

/** The launcher contract's lifecycle, in the order it moves through it. */
export const LAUNCHER_STATES = [
  { key: "Open", moveIn: null },
  { key: "Closing", moveIn: "close()" },
  { key: "Unwrapping", moveIn: "finalize(total, proof)" },
  { key: "Launched", moveIn: "launch()" },
] as const;

export type LauncherStateKey = (typeof LAUNCHER_STATES)[number]["key"];

export interface FlowCall {
  from: NodeKey;
  to: NodeKey;
  /** Two to five words: what happens, as an action. */
  verb: string;
  /** One short line on what the function does. */
  does: string;
  fn: string;
  /** The longer explanation, kept behind a disclosure. */
  effect: string;
  /** What travels along the arrow during this call. */
  packets: Chip[];
  /** What a contract holds once this call has run, when the call changes it. Replaces that contract's list. */
  after?: Partial<Record<NodeKey, Chip[]>>;
  /** Off-chain messages are drawn dashed: they are not transactions. */
  offChain?: boolean;
  /** The launcher's state once this call has run, when the call changes it. */
  stateAfter?: LauncherStateKey;
  /** What the launcher writes to its storage in this call. */
  writes?: string[];
}

export interface FlowStep {
  calls: FlowCall[];
}

const { aliceIn, bobIn, pot, total, pooled, funds, tokens, reserved, bobShare, revenue, aliceCut } = CHIPS;

export const FLOW_STEPS: FlowStep[] = [
  {
    calls: [
      {
        from: "alice",
        to: "cusd",
        verb: "Alice pays in",
        does: "Sends an encrypted amount.",
        fn: "confidentialTransferAndCall(launcher, encryptedAmount, proof)",
        effect: "Moves an encrypted amount of cUSD toward the launcher. The amount never appears in the transaction.",
        packets: [aliceIn],
        after: { cusd: [aliceIn] },
      },
      {
        from: "bob",
        to: "cusd",
        verb: "Bob pays in",
        does: "Sends an encrypted amount.",
        fn: "confidentialTransferAndCall(launcher, encryptedAmount, proof)",
        effect: "The same call as Alice's, with Bob's own encrypted amount.",
        packets: [bobIn],
        after: { cusd: [aliceIn, bobIn] },
      },
      {
        from: "cusd",
        to: "launcher",
        verb: "Launcher adds them up",
        does: "Adds each amount to the pot, still locked.",
        fn: "onConfidentialTransferReceived(from, amount)",
        effect:
          "Runs once per contribution. The launcher adds the amount to that person's total and to the pool total, still encrypted. An amount over the wallet limit is refunded in the same call, not reverted.",
        packets: [aliceIn, bobIn],
        after: { cusd: [], launcher: [aliceIn, bobIn, pot] },
        writes: ["contributions[Alice] (encrypted)", "contributions[Bob] (encrypted)", "totalRaised (encrypted)"],
      },
    ],
  },
  {
    calls: [
      {
        from: "anyone",
        to: "launcher",
        verb: "Close the raise",
        does: "Checks both minimums while everything is locked.",
        fn: "close()",
        effect: "Allowed once the deadline has passed. The launcher compares the encrypted total and the encrypted wallet count with the minimums. If both are met it lets Zama open the pool total. If not it lets Zama open a zero, so the real total stays sealed.",
        packets: [callToken("close()")],
        stateAfter: "Closing",
        writes: ["state"],
      },
      {
        from: "launcher",
        to: "kms",
        verb: "Zama opens the total",
        does: "Decrypts the total and nothing else.",
        fn: "decrypt totalRaised",
        effect: "The key service decrypts the pool total and returns it with a proof. Individual amounts are not decrypted.",
        packets: [pot],
        after: { kms: [total] },
        offChain: true,
      },
      {
        from: "anyone",
        to: "launcher",
        verb: "Launcher records the total",
        does: "Checks Zama's proof, then stores the total.",
        fn: "finalize(total, proof)",
        effect:
          "The launcher checks the proof and stores the public total. A real total moves the raise on to unwrapping. A zero moves it to refunding.",
        packets: [total],
        after: { launcher: [aliceIn, bobIn, total] },
        stateAfter: "Unwrapping",
        writes: ["revealedTotal", "unwrapRequestId", "state"],
      },
      {
        from: "launcher",
        to: "cusd",
        verb: "Pool becomes plain cUSD",
        does: "Turns the pooled money back into plain tokens.",
        fn: "unwrap(launcher, launcher, min(total, hardCap))",
        effect: "Turns the pooled encrypted cUSD back into plain tokens, up to the maximum raise. Anything above it stays encrypted and goes back with the claims.",
        packets: [pooled],
        after: { cusd: [pooled] },
      },
    ],
  },
  {
    calls: [
      {
        from: "anyone",
        to: "launcher",
        verb: "Press launch",
        does: "Allowed once the cUSD has arrived.",
        fn: "launch()",
        effect: "Allowed once the unwrapped cUSD has arrived at the launcher.",
        packets: [callToken("launch()")],
        after: { cusd: [] },
      },
      {
        from: "launcher",
        to: "portal",
        verb: "Ask Flap for a token",
        does: "Sends the pool to fund the launch.",
        fn: "launchTaxTokenV2(params, distribution)",
        effect: "Flap creates the token, whose address ends in 7777, the trading pool and the tax vault.",
        packets: [funds],
        after: { portal: [funds] },
      },
      {
        from: "portal",
        to: "launcher",
        verb: "Flap hands over the tokens",
        does: "The contributors' half goes to the launcher.",
        fn: "initializeDistribution(token, amount)",
        effect: "Flap hands the contributors' half of the token supply to the launcher.",
        packets: [tokens],
        after: { portal: [], launcher: [aliceIn, bobIn, total, tokens] },
        writes: ["reservedTokens"],
      },
      {
        from: "launcher",
        to: "ctoken",
        verb: "Wrap into encrypted shares",
        does: "Hides who holds what.",
        fn: "deployShareToken(...), then wrap",
        effect:
          "Creates cTOKEN and wraps the contributors' half into encrypted balances. Then launch() records everything it created.",
        packets: [tokens],
        after: { launcher: [aliceIn, bobIn, total], ctoken: [reserved] },
        stateAfter: "Launched",
        writes: ["launchedToken", "launchedPool", "shareToken", "taxVault", "reservedUnits", "state"],
      },
    ],
  },
  {
    calls: [
      {
        from: "anyone",
        to: "launcher",
        verb: "Bob signs, a relayer sends",
        does: "Bob pays no gas.",
        fn: "claimToWithSig(bob, newWallet, relayer, deadline, signature)",
        effect:
          "Bob signed this off chain and named the one relayer allowed to send it, so he pays no gas and the new wallet needs no BNB. The launcher checks the signature and that the sender is that relayer, then marks Bob as claimed. The relayer is not paid by the contract.",
        packets: [callToken("signature")],
        writes: ["claimed[Bob] = true"],
      },
      {
        from: "launcher",
        to: "ctoken",
        verb: "Share goes to a new wallet",
        does: "Sized by his contribution, sent encrypted.",
        fn: "confidentialTransfer(newWallet, share)",
        effect:
          "Works out Bob's share from his encrypted contribution and sends all of it to the new wallet. The relayer gets nothing from the contract.",
        packets: [bobShare],
        after: { ctoken: [reserved, bobShare] },
      },
    ],
  },
  {
    calls: [
      {
        from: "anyone",
        to: "pool",
        verb: "People trade",
        does: "Every trade pays a small tax.",
        fn: "buy and sell the token",
        effect: "Every trade pays a tax, which Flap's tax processor collects.",
        packets: [callToken("buy / sell")],
      },
      {
        from: "pool",
        to: "vault",
        verb: "Vault collects the tax",
        does: "Anyone can trigger the sync.",
        fn: "syncRevenue()",
        effect: "The vault pulls in the collected tax and updates what each contributor is owed, still encrypted.",
        packets: [revenue],
        after: { vault: [revenue] },
      },
      {
        from: "alice",
        to: "vault",
        verb: "Alice asks for her dividend",
        does: "Paid to any wallet she names.",
        fn: "claimTo(newWallet)",
        effect: "Alice asks for her dividend, to be paid to a new wallet.",
        packets: [callToken("claimTo()")],
      },
      {
        from: "launcher",
        to: "vault",
        verb: "Vault checks her contribution",
        does: "Reads it from the launcher, still locked.",
        fn: "read Alice's encrypted contribution",
        effect:
          "The vault reads her contribution from the launcher, which shares it only with its own vault. The launcher itself is only read here.",
        packets: [aliceIn],
      },
      {
        from: "vault",
        to: "alice",
        verb: "Dividend paid, encrypted",
        does: "Only Alice can read the amount.",
        fn: "confidentialTransfer(alice, dividend)",
        effect: "The vault pays Alice her share of the tax as an encrypted amount.",
        packets: [aliceCut],
        after: { alice: [aliceCut] },
      },
    ],
  },
];

/** What every contract holds once call `callIdx` of step `stepIdx` has run, counting everything before it. */
export function holdsAt(stepIdx: number, callIdx: number): Partial<Record<NodeKey, Chip[]>> {
  const holds: Partial<Record<NodeKey, Chip[]>> = {};
  for (let s = 0; s <= stepIdx; s++) {
    const calls = FLOW_STEPS[s].calls;
    const last = s === stepIdx ? callIdx : calls.length - 1;
    for (let c = 0; c <= last; c++) Object.assign(holds, calls[c].after);
  }
  return holds;
}

/** The launcher state before step `stepIdx` begins. */
export function stateBeforeStep(stepIdx: number): LauncherStateKey {
  let state: LauncherStateKey = "Open";
  for (let s = 0; s < stepIdx; s++) {
    for (const c of FLOW_STEPS[s].calls) if (c.stateAfter) state = c.stateAfter;
  }
  return state;
}

export interface LauncherSnapshot {
  state: LauncherStateKey;
  /** Everything written so far in this step. */
  writes: string[];
  /** What the current call wrote. */
  fresh: string[];
}

/** What the launcher looks like once call `callIdx` of step `stepIdx` has run. */
export function launcherAt(stepIdx: number, callIdx: number): LauncherSnapshot {
  let state = stateBeforeStep(stepIdx);
  const writes: string[] = [];
  const calls = FLOW_STEPS[stepIdx].calls;
  for (let i = 0; i <= callIdx; i++) {
    if (calls[i].stateAfter) state = calls[i].stateAfter!;
    for (const w of calls[i].writes ?? []) if (!writes.includes(w)) writes.push(w);
  }
  return { state, writes, fresh: calls[callIdx].writes ?? [] };
}
