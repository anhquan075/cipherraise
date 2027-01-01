import { parseAbi, zeroHash, type Address, type PublicClient } from "viem";
import deployments from "../data/bsc-testnet.json" with { type: "json" };
import { checkOutsiderBuy, OPEN_TOKEN, type CheckStatus } from "./outsider-buy.ts";

const ZAMA_ACL = deployments.zama.acl as Address;
const ACL_ABI = parseAbi([
  "function persistAllowed(bytes32 handle, address account) view returns (bool)",
  "function isAllowedForDecryption(bytes32 handle) view returns (bool)",
  "function getUserDecryptionDelegationExpirationDate(address delegator, address delegate, address contractAddress) view returns (uint64)",
]);
const RAISE_ABI = parseAbi([
  "function contributions(address) view returns (bytes32)",
  "function revealedTotal() view returns (uint64)",
]);

/** Run 15, which names an auditor. */
export const AUDITED = {
  launcher: "0xd7952357265C9f213B0C8B8Bf1D73dA90F902bE1" as Address,
  auditor: "0x2727C562Cf6071cA7Be1Dc899B3c40CD750cB475" as Address,
  contributor: "0xDb4f8D213ec87CdEE6294C7eD617948397aC784B" as Address,
  other: "0x5599158d6Ea385e146aaD82769CF091bf2Eb1292" as Address,
};
/** Run 26, where a contributor shared an amount with a viewer and then took the permission back. */
export const SHARED = {
  launcher: "0x652a9fE9Fc2e6262dd43AEA63d8702E7fD230ACA" as Address,
  contributor: "0x2F31447250C67f6e5C49364084ee96a921D53afA" as Address,
  other: "0x17474Bf1Ba8e1F3b2869ffd98E283517367CA1B3" as Address,
  viewer: "0xb713e326cd796458e6cF512De80965b695e2453C" as Address,
};
/** Runs 17 and 18: one missed its minimum money, the other its minimum crowd. */
export const FAILED_RAISES = {
  money: "0xdb87B5CF961862c393E5a863410034Ff36234055" as Address,
  crowd: "0x1b9870f0c3694c19cB6E20c5819D1B16C738725E" as Address,
};

export interface JudgeCheck {
  id: string;
  question: string;
  /** What a pass means, in plain words. */
  answer: string;
  /** The contract to look at. */
  address: Address;
  status: CheckStatus;
  /** What the chain returned. */
  detail: string;
}

type Client = Pick<PublicClient, "readContract" | "simulateContract">;
type Outcome = { status: CheckStatus; detail: string };
const outcome = (passed: boolean, detail: string): Outcome => ({ status: passed ? "pass" : "fail", detail });

async function auditor(client: Client): Promise<Outcome> {
  const amount = await client.readContract({ address: AUDITED.launcher, abi: RAISE_ABI, functionName: "contributions", args: [AUDITED.contributor] });
  const mayRead = (who: Address) => client.readContract({ address: ZAMA_ACL, abi: ACL_ABI, functionName: "persistAllowed", args: [amount, who] });
  const [named, other, everyone] = await Promise.all([
    mayRead(AUDITED.auditor), mayRead(AUDITED.other),
    client.readContract({ address: ZAMA_ACL, abi: ACL_ABI, functionName: "isAllowedForDecryption", args: [amount] }),
  ]);
  return outcome(amount !== zeroHash && named && !other && !everyone, `auditor: ${named}, other wallet: ${other}, everyone: ${everyone}`);
}

async function shared(client: Client): Promise<Outcome> {
  const amount = await client.readContract({ address: SHARED.launcher, abi: RAISE_ABI, functionName: "contributions", args: [SHARED.contributor] });
  const [until, other] = await Promise.all([
    client.readContract({
      address: ZAMA_ACL, abi: ACL_ABI, functionName: "getUserDecryptionDelegationExpirationDate",
      args: [SHARED.contributor, SHARED.viewer, SHARED.launcher],
    }),
    client.readContract({ address: ZAMA_ACL, abi: ACL_ABI, functionName: "persistAllowed", args: [amount, SHARED.other] }),
  ]);
  return outcome(amount !== zeroHash && until === 0n && !other, `viewer's permission ends at: ${until}, other contributor: ${other}`);
}

async function unopened(client: Client, address: Address): Promise<Outcome> {
  const total = await client.readContract({ address, abi: RAISE_ABI, functionName: "revealedTotal" });
  return outcome(total === 0n, `revealedTotal: ${total}`);
}

const CHECKS: (Pick<JudgeCheck, "id" | "question" | "answer" | "address"> & { run: (client: Client) => Promise<Outcome> })[] = [
  { id: "auditor", question: "Can another wallet read someone's amount?", answer: "No. Only the contributor and the named auditor can.", address: AUDITED.launcher, run: auditor },
  { id: "shared", question: "Can a viewer still open an amount after the owner takes access back?", answer: "No. The permission is gone from the chain.", address: SHARED.launcher, run: shared },
  { id: "money", question: "Did the raise that missed its money goal publish a total?", answer: "No. The chain still shows 0.", address: FAILED_RAISES.money, run: (client) => unopened(client, FAILED_RAISES.money) },
  { id: "crowd", question: "Did the raise that missed its crowd publish a total?", answer: "No. The chain still shows 0.", address: FAILED_RAISES.crowd, run: (client) => unopened(client, FAILED_RAISES.crowd) },
  { id: "outsider", question: "Can an outsider buy the token before it launches?", answer: "No. Only the raise contract gets past the check.", address: OPEN_TOKEN.core, run: checkOutsiderBuy },
];

/** The questions before any answer is in, so the page keeps its shape while the chain is read. */
export const pendingJudgeChecks = (): JudgeCheck[] =>
  CHECKS.map(({ run: _, ...check }) => ({ ...check, status: "pending", detail: "" }));

/** Reads BSC Testnet. Nothing is sent. A question the chain did not answer is "skipped", never a pass or a fail. */
export function runJudgeChecks(client: Client): Promise<JudgeCheck[]> {
  return Promise.all(CHECKS.map(async ({ run, ...check }) => {
    const result = await run(client).catch((): Outcome => ({ status: "skipped", detail: "BSC Testnet did not answer." }));
    return { ...check, ...result };
  }));
}
