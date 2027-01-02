/**
 * The zero-knowledge part of a private list (docs/private-whitelist.md). It brings a large library, so pages load it only
 * when somebody makes a code, creates a raise with a list or joins one.
 */
import { Group } from "@semaphore-protocol/group";
import { Identity } from "@semaphore-protocol/identity";
import { generateProof, type SemaphoreProof } from "@semaphore-protocol/proof";
import { encodeAbiParameters, getAddress, keccak256, type Address } from "viem";
import { codesProblem, type Member } from "./member-list.ts";

/** Every proof uses the same size, room for 65,536 members, so a proof does not show how long the list is. */
export const DEPTH = 16;

export interface Raise {
  chainId: number;
  whitelist: Address;
  raise: Address;
}

export interface MembershipProof {
  root: string;
  nullifier: string;
  points: string[];
}

/** 32 random bytes as text, and the code made from them. The code goes to the creator, the secret to nobody. */
export function newMember(secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))): Member {
  return { secret, code: new Identity(secret).commitment.toString() };
}

/** Sorted, so that everybody who holds the codes builds the same tree, and a place in it says nothing. */
function group(codes: string[]): Group {
  const problem = codesProblem(codes);
  if (problem) throw new Error(problem);
  return new Group(codes.map(BigInt).sort((a, b) => (a < b ? -1 : 1)));
}

export function listRoot(codes: string[]): string {
  return group(codes).root.toString();
}

/** Must match `PrivateWhitelist.scopeOf`. */
export function raiseScope({ chainId, whitelist, raise }: Raise): bigint {
  return BigInt(
    keccak256(
      encodeAbiParameters(
        [{ type: "uint256" }, { type: "address" }, { type: "address" }],
        [BigInt(chainId), getAddress(whitelist), getAddress(raise)],
      ),
    ),
  );
}

export async function proveMembership(
  input: Raise & { secret: string; codes: string[]; wallet: Address; artifacts?: { wasm: string; zkey: string } },
): Promise<MembershipProof> {
  const member = new Identity(input.secret);
  const members = group(input.codes);
  if (members.indexOf(member.commitment) === -1) throw new Error("This member is not on this list");
  const proof = await generateProof(member, members, BigInt(getAddress(input.wallet)), raiseScope(input), DEPTH, input.artifacts);
  return { root: proof.merkleTreeRoot, nullifier: proof.nullifier, points: [...proof.points] };
}

export function toSemaphoreProof(proof: MembershipProof, wallet: Address, raise: Raise): SemaphoreProof {
  return {
    merkleTreeDepth: DEPTH,
    merkleTreeRoot: proof.root,
    nullifier: proof.nullifier,
    message: BigInt(getAddress(wallet)).toString(),
    scope: raiseScope(raise).toString(),
    points: proof.points as SemaphoreProof["points"],
  };
}
