import { BaseError, ContractFunctionRevertedError, parseAbi, toFunctionSelector, type Address, type Hex, type PublicClient } from "viem";

/** The fork's Core, and the second token from Run 22. Its sale is still open, unlike the token that launched. */
export const OPEN_TOKEN = {
  core: "0x4C4ED54F3c9277d7284b115F42E02C4427B02999" as Address,
  token: "0x9e89d907cE37733B65251087047bD7d232e0E6Ee".toLowerCase() as Address,
  /** The only buyer our trade module lets through. */
  launcher: "0x57751e95140Bd704Fed533749469aE27bCAeFc94" as Address,
  outsider: "0x305C1595A3d12A0E3b6FcDD7eF909E03EA08749b" as Address,
};

export const CORE_BUY_ABI = parseAbi([
  "function buy(address token, uint256 amount, uint256 maxPayAmount, uint256 options, bytes proof) payable",
]);

/** What Core answers when a trade module refuses a buy. */
const TRADE_REJECTED = toFunctionSelector("CoreErrTradeRejected()");

export type CheckStatus = "pending" | "pass" | "fail" | "skipped";

/** The refusal code for one buyer, "allowed" if the buy would work, or nothing if the chain did not answer. */
async function tryBuy(client: Pick<PublicClient, "simulateContract">, account: Address): Promise<Hex | "allowed" | undefined> {
  try {
    await client.simulateContract({
      address: OPEN_TOKEN.core, abi: CORE_BUY_ABI, functionName: "buy",
      // The same call an outside wallet really sent in Run 22.
      args: [OPEN_TOKEN.token, 10n ** 24n, 10n ** 15n, 0n, "0x"], account,
    });
    return "allowed";
  } catch (error) {
    const revert = error instanceof BaseError ? error.walk((cause) => cause instanceof ContractFunctionRevertedError) : null;
    if (!(revert instanceof ContractFunctionRevertedError)) return;
    // A revert with a text reason carries no signature here. Error(string) is its selector.
    return revert.signature ?? revert.raw?.slice(0, 10) as Hex | undefined ?? "0x08c379a0";
  }
}

/**
 * Asks Core, without sending anything, whether an outside wallet could buy before the launch. A token can refuse buys for
 * other reasons, so the raise's own contract is asked too: it must get past the check that stops the outsider.
 */
export async function checkOutsiderBuy(client: Pick<PublicClient, "simulateContract">): Promise<{ status: CheckStatus; detail: string }> {
  const [outsider, launcher] = await Promise.all([tryBuy(client, OPEN_TOKEN.outsider), tryBuy(client, OPEN_TOKEN.launcher)]);
  if (!outsider || !launcher) return { status: "skipped", detail: "BSC Testnet did not answer." };
  const detail = `outside wallet: ${outsider}, raise contract: ${launcher}, refusal code: ${TRADE_REJECTED}`;
  return { status: outsider === TRADE_REJECTED && launcher !== TRADE_REJECTED ? "pass" : "fail", detail };
}
