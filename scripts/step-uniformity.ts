// Compares what the chain shows when several wallets take the same step: gas, input size and the shape of the logs.
// If wallets with different amounts look the same, those three say nothing about the amounts.

export type StepTx = {
  step: string;
  gasUsed: bigint;
  input: string;
  /** Emitters, event ids and data lengths of every log, in order. */
  shape: string;
  /** The first transaction with an encrypted operation in its block. Zama's contract starts a new block counter there. */
  opensBlock: boolean;
  /** The raise's first contribution, which also sets up an encrypted zero. */
  opensRaise: boolean;
};

export type StepGroup = { position: string; gas: bigint; wallets: number };
export type StepRow = {
  step: string;
  /** The function called. It is public, so only calls to the same one are compared. */
  selector: string;
  wallets: number;
  /** Wallets that had at least one equal to be compared with. */
  compared: number;
  minGas: bigint;
  maxGas: bigint;
  inputBytes: number[];
  groups: StepGroup[];
  uniform: boolean;
};

const POSITIONS = ["first in the raise", "first in its block", "any other"] as const;

/** What the bytes themselves cost. Ciphertext bytes are random, so this part varies without saying anything. */
export function calldataGas(input: string): bigint {
  let gas = 0n;
  for (let i = 2; i < input.length; i += 2) gas += input.slice(i, i + 2) === "00" ? 4n : 16n;
  return gas;
}

/** "wallet12.contribute" is a wallet's step; "close" and "creator.fundGas" have nothing to be compared with. */
export function walletStep(label: string): string | undefined {
  return /^wallet\d+\.(\w+)$/.exec(label)?.[1];
}

export function compareSteps(txs: StepTx[]): StepRow[] {
  const call = (t: StepTx) => `${t.step} ${t.input.slice(0, 10)}`;
  return [...new Set(txs.map(call))].map((key) => {
    const all = txs.filter((t) => call(t) === key);
    const [step, selector] = key.split(" ");
    const inputBytes = [...new Set(all.map((t) => (t.input.length - 2) / 2))];
    const groups: StepGroup[] = [];
    let uniform = inputBytes.length === 1;
    let compared = 0;
    for (const position of POSITIONS) {
      const same = all.filter((t) => position === (t.opensRaise ? POSITIONS[0] : t.opensBlock ? POSITIONS[1] : POSITIONS[2]));
      if (same.length === 0) continue;
      const costs = [...new Set(same.map((t) => t.gasUsed - calldataGas(t.input)))];
      if (costs.length > 1 || new Set(same.map((t) => t.shape)).size > 1) uniform = false;
      if (same.length > 1) compared += same.length;
      for (const gas of costs) groups.push({ position, gas, wallets: same.filter((t) => t.gasUsed - calldataGas(t.input) === gas).length });
    }
    const gas = all.map((t) => t.gasUsed).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    return { step, selector, wallets: all.length, compared, minGas: gas[0], maxGas: gas[gas.length - 1], inputBytes, groups, uniform };
  });
}
