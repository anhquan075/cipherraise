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
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { getAddress } from "viem";
import { listRoot, newMember, proveMembership } from "../apps/web/src/lib/private-whitelist.ts";

export { DEPTH, listRoot, newMember, proveMembership, raiseScope, toSemaphoreProof } from "../apps/web/src/lib/private-whitelist.ts";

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
