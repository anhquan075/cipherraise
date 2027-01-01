/**
 * Private whitelist for a raise. The chain sees one number, the fingerprint (Merkle root) of the list.
 *
 *   npx tsx scripts/private-whitelist.ts new                     a member makes a secret and the code to give the creator
 *   npx tsx scripts/private-whitelist.ts root codes.txt          the creator turns the codes, one per line, into the fingerprint
 *   npx tsx scripts/private-whitelist.ts prove member.private.json codes.txt <chainId> <whitelist> <raise> <wallet>
 *                                                                a member proves that the list has them, for one wallet
 *
 * The secret never leaves the member's machine. Whoever holds it can take that member's place, so a creator who makes
 * the secrets for others could also link them to their wallets. Members should make their own.
 *
 * Proofs use the circuits of Semaphore v4 and their public trusted setup. `prove` downloads the proving files
 * (about 5 MB) once; the download does not contain anything about the member.
 */
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { Group } from "@semaphore-protocol/group";
import { Identity } from "@semaphore-protocol/identity";
import { generateProof, type SemaphoreProof } from "@semaphore-protocol/proof";
import { encodeAbiParameters, getAddress, keccak256, type Address } from "viem";

/** Every proof uses the same size, room for 65,536 members, so a proof does not show how long the list is. */
export const DEPTH = 16;
const FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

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

export function newMember(secret = randomBytes(32).toString("base64")): { secret: string; code: string } {
  return { secret, code: new Identity(secret).commitment.toString() };
}

/** Sorted, so that everybody who holds the codes builds the same tree, and a place in it says nothing. */
function group(codes: string[]): Group {
  const values = codes.map(code => {
    if (!/^[1-9]\d*$/.test(code) || BigInt(code) >= FIELD) throw new Error(`"${code.slice(0, 20)}" is not a member code`);
    return BigInt(code);
  });
  if (new Set(values).size !== values.length) throw new Error("A code is in the list twice. Each member needs their own.");
  if (values.length < 2) throw new Error("A list needs at least two members. With one, everybody knows who joined.");
  if (values.length > 2 ** DEPTH) throw new Error(`A list can have ${2 ** DEPTH} members at most`);
  return new Group(values.sort((a, b) => (a < b ? -1 : 1)));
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

const readCodes = (file: string) => readFileSync(file, "utf8").split(/\s+/).filter(Boolean);

async function main([command, ...args]: string[]): Promise<void> {
  if (command === "new") {
    const file = args[0] ?? "member.private.json";
    if (existsSync(file)) throw new Error(`${file} exists. Name another file so no secret is lost.`);
    const member = newMember();
    writeFileSync(file, `${JSON.stringify(member, null, 2)}\n`, { mode: 0o600 });
    console.log(`Secret saved in ${file}. Keep it private.\nGive the creator this code: ${member.code}`);
  } else if (command === "root" && args.length === 1) {
    console.log(listRoot(readCodes(args[0])));
  } else if (command === "prove" && args.length === 6) {
    const [file, codes, chainId, whitelist, raise, wallet] = args;
    const proof = await proveMembership({
      secret: JSON.parse(readFileSync(file, "utf8")).secret,
      codes: readCodes(codes),
      chainId: Number(chainId),
      whitelist: getAddress(whitelist),
      raise: getAddress(raise),
      wallet: getAddress(wallet),
    });
    console.log(JSON.stringify(proof, null, 2));
  } else {
    throw new Error("Usage: private-whitelist.ts new [file] | root <codes> | prove <member> <codes> <chainId> <whitelist> <raise> <wallet>");
  }
  // snarkjs keeps worker threads open.
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
