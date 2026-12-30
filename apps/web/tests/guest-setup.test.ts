import assert from "node:assert/strict";
import { test } from "node:test";
import { getContractAddress, parseEther, zeroHash, type Address, type Hex } from "viem";
import deployment from "../src/data/guest-deploy.json" with { type: "json" };
import { CREATE2_FACTORY, guestContracts, readGuestContract } from "../src/lib/guest-raise.ts";
import { GUEST_FUNDS, SETUP_GAS, setupCost, setupSteps } from "../src/lib/guest-setup.ts";

const owner = deployment.owner as Address;
const stranger = `0x${"1".repeat(40)}` as Address;
const [next, old] = guestContracts;

test("the recorded address is the one the page's deployment gives, whoever sends it", () => {
  const address = getContractAddress({ opcode: "CREATE2", from: CREATE2_FACTORY, salt: zeroHash, bytecode: deployment.initCode as Hex });
  assert.equal(next.address, address);
  assert.deepEqual(next.fillers, [1n, 2n].map((nonce) => getContractAddress({ from: address, nonce })));
  // The account that may take the money back is part of the code, so nobody can deploy it for themselves.
  assert.ok(deployment.initCode.toLowerCase().includes(owner.slice(2).toLowerCase()));
});

test("the guest page uses the new contract once it is deployed and can pay for a raise", async () => {
  const fee = parseEther("0.005");
  const chain = (code: Hex | undefined, funds: bigint) => ({
    getCode: async () => code, getBalance: async () => funds, readContract: async () => fee,
  }) as never;
  assert.equal((await readGuestContract(chain("0x60", fee))).address, next.address);
  assert.equal((await readGuestContract(chain("0x60", fee - 1n))).address, old!.address);
  assert.equal((await readGuestContract(chain(undefined, fee))).address, old!.address);
});

test("only what is missing is asked of the wallet, and the older contract's money only of its owner", () => {
  const fresh = { deployed: false, funds: 0n, oldFunds: parseEther("0.215"), oldOwner: owner };
  assert.deepEqual(setupSteps(fresh, owner), ["deploy", "withdraw", "fund"]);
  assert.deepEqual(setupSteps(fresh, stranger), ["deploy", "fund"]);
  assert.deepEqual(setupSteps({ ...fresh, deployed: true, oldFunds: 0n }, owner), ["fund"]);
  assert.deepEqual(setupSteps({ ...fresh, deployed: true, funds: GUEST_FUNDS }, owner), []);
  // The money it takes back pays for the new contract, so the owner needs gas alone.
  assert.equal(setupCost(fresh, owner), SETUP_GAS);
  assert.equal(setupCost(fresh, stranger), SETUP_GAS + GUEST_FUNDS);
  assert.equal(setupCost({ ...fresh, oldFunds: parseEther("0.04") }, owner), SETUP_GAS + parseEther("0.06"));
});
