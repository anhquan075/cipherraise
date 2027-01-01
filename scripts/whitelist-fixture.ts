/**
 * Writes the zero-knowledge proofs the contract tests use. Run it only when `test_recordedProofsAreForTheAddressesOfThisTest`
 * fails, with the addresses that test prints:
 *
 *   npx tsx scripts/whitelist-fixture.ts <whitelist> <raise> <otherRaise>
 *
 * Every run makes new members and throws their secrets away, so the file holds proofs only.
 */
import { writeFileSync } from "node:fs";
import { getAddress, type Address } from "viem";
import { privateKeyToAddress } from "viem/accounts";
import { DEPTH, listRoot, newMember, proveMembership } from "./private-whitelist.ts";

const [whitelist, raise, otherRaise] = process.argv.slice(2).map(a => getAddress(a));
if (!otherRaise) throw new Error("Usage: whitelist-fixture.ts <whitelist> <raise> <otherRaise>");

// The test wallets of `BaseUnitTest.sol`.
const wallet = (key: number): Address => privateKeyToAddress(`0x${key.toString(16).padStart(64, "0")}`);
const alice = wallet(0xa11ce111);
const bob = wallet(0xb0b222);
const carol = wallet(0xca401333);
const aliceSecond = getAddress("0x0000000000000000000000000000000000a11ce2");

const members = Array.from({ length: 5 }, () => newMember());
const codes = members.map(m => m.code);
const stranger = newMember();

const plan = {
  alice: { secret: members[0].secret, wallet: alice, raise, codes },
  bob: { secret: members[1].secret, wallet: bob, raise, codes },
  carol: { secret: members[2].secret, wallet: carol, raise, codes },
  aliceSecondWallet: { secret: members[0].secret, wallet: aliceSecond, raise, codes },
  bobForAlicesWallet: { secret: members[1].secret, wallet: alice, raise, codes },
  aliceOtherRaise: { secret: members[0].secret, wallet: alice, raise: otherRaise, codes },
  bobOtherRaise: { secret: members[1].secret, wallet: bob, raise: otherRaise, codes },
  strangerOwnList: { secret: stranger.secret, wallet: bob, raise, codes: [stranger.code, newMember().code] },
};

const proofs: Record<string, unknown> = {};
for (const [name, p] of Object.entries(plan)) {
  const { nullifier, points } = await proveMembership({ ...p, chainId: 97, whitelist });
  proofs[name] = { wallet: p.wallet, nullifier, points };
}
writeFileSync(
  new URL("../contracts/test/fixtures/whitelist.json", import.meta.url),
  `${JSON.stringify({ chainId: 97, depth: DEPTH, whitelist, raise, otherRaise, root: listRoot(codes), proofs }, null, 2)}\n`,
);
console.log(`Wrote ${Object.keys(proofs).length} proofs`);
process.exit(0);
