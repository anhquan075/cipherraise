import assert from "node:assert/strict";
import { test } from "node:test";
import { hashTypedData } from "viem";
import { claimTypedData } from "../src/lib/claim-typed-data.ts";

/**
 * The same inputs are hashed in `contracts/test/unit/Eip712Claim.t.sol` and in the vault test. The two
 * implementations (Solidity and viem) must agree, or a signature made in the browser would never verify.
 */
const INPUT = {
  chainId: 97,
  verifyingContract: "0x1111111111111111111111111111111111111111",
  contributor: "0x2222222222222222222222222222222222222222",
  recipient: "0x3333333333333333333333333333333333333333",
  relayer: "0x4444444444444444444444444444444444444444",
  nonce: 7n,
  deadline: 1_800_000_000n,
} as const;

test("the launcher claim hashes to the same digest as the contract's fixed vector", () => {
  const digest = hashTypedData(claimTypedData({ kind: "launcher", ...INPUT }));
  assert.equal(digest, "0x0f1f4a5f5b8b73e77ceac5f3ae7982caa0ae344f7c7d81c8836f28ca784de9c9");
});

test("the vault claim hashes to the same digest as the vault's fixed vector", () => {
  const digest = hashTypedData(claimTypedData({ kind: "vault", ...INPUT }));
  assert.equal(digest, "0x46873c4d63a247cbf83e0a7dfa50012ac4c0e9c9ea78532dc6c4d0357f564a1f");
});

test("the signed struct names the relayer and carries no fee", () => {
  const data = claimTypedData({ kind: "launcher", ...INPUT });
  assert.deepEqual(
    data.types.ClaimTo.map((f) => f.name),
    ["contributor", "recipient", "relayer", "nonce", "deadline"],
  );
  assert.equal(data.message.relayer, INPUT.relayer);
});
