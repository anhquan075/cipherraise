// Throwaway check, never on main: the real relayer opens two values with one proof and Zama's real contract accepts it.
import { createPublicClient, encodeAbiParameters, http, parseAbi, type Hex } from "viem";
import { bscTestnet } from "viem/chains";
import { sleep } from "../supabase/functions/_shared/keeper-step.ts";
import { publicDecrypt } from "../supabase/functions/keeper/public-decrypt.ts";
const client = createPublicClient({ chain: bscTestnet, transport: http("https://bsc-testnet-rpc.publicnode.com") });
const kms = "0x1F7CAD0c05fDED5F988683AdfDB4F242b310cdcB" as const;
const abi = parseAbi(["function totalRaised() view returns (bytes32)", "function revealedTotal() view returns (uint64)", "function getCurrentKmsContextId() view returns (bytes32)", "function verifyDecryptionEIP712KMSSignatures(bytes32[] handles, bytes result, bytes proof) returns (bool)"]);
const raises = ["0x2c728Da2e0c5B0fC78f2419d1Ede7Cc505c3695D", "0x419fb2a5e5F2668C29BE074cc3B5170AD5AcB9c7"] as const;
const handles = await Promise.all(raises.map((address) => client.readContract({ address, abi, functionName: "totalRaised" }))) as Hex[];
const totals = await Promise.all(raises.map((address) => client.readContract({ address, abi, functionName: "revealedTotal" })));
const context = await client.readContract({ address: kms, abi, functionName: "getCurrentKmsContextId" });
const res = await publicDecrypt(handles, context, { fetch: (u, i) => fetch(u, i), sleep });
const values = handles.map((h) => res.clearValues[h]!);
if (values.some((v, i) => v !== totals[i])) throw new Error("values differ from the chain");
const check = async (order: Hex[]) => (await client.simulateContract({ address: kms, abi, functionName: "verifyDecryptionEIP712KMSSignatures",
  args: [order, encodeAbiParameters([{ type: "uint64" }, { type: "uint64" }], values as [bigint, bigint]), res.decryptionProof] })).result;
console.log("accepted in order:", await check(handles));
console.log("swapped order:", await check([...handles].reverse()).catch((e) => "refused: " + e.shortMessage));
