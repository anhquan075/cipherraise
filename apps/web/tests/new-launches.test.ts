import assert from "node:assert/strict";
import { test } from "node:test";
import { getContractAddress, type Address } from "viem";
import { DEPLOYMENTS, LAUNCHER_FACTORY_ADDRESS, PORTAL_ADDRESS, VAULT_FACTORY_ADDRESS } from "../src/lib/contracts.ts";
import { guestContracts } from "../src/lib/guest-raise.ts";
import { findNewLaunches, listRaises, type LaunchReader } from "../src/lib/new-launches.ts";
import { PRICE_FACTORY_ADDRESS } from "../src/lib/price-limit.ts";
import { openRaise } from "../src/lib/open-raise.ts";
import { recordedRaises } from "../src/lib/recorded-raises.ts";

const addr = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as Address;
const DEPLOYER = DEPLOYMENTS.cipherraise.shareTokenDeployer as Address;

interface Launch { nonce: number; factory?: Address; vaultFactory?: Address; shareToken?: Address; guest?: boolean; name?: string; address?: Address }

/** Just the reads the search makes, answered from a list of launches. Anything else reverts, as it would on chain. */
function chain(nonce: number, launches: Launch[]): LaunchReader {
  const answers = new Map<string, unknown>();
  for (const l of launches) {
    const share = getContractAddress({ from: DEPLOYER, nonce: BigInt(l.nonce) });
    const [token, vault, raise] = [addr(l.nonce + 1000), addr(l.nonce + 2000), l.address ?? addr(l.nonce + 3000)];
    const set = (address: Address, name: string, value: unknown, arg = "") => answers.set(`${address}.${name}(${arg})`.toLowerCase(), value);
    set(share, "underlying", token);
    set(PORTAL_ADDRESS, "getLaunchVault", [vault, l.vaultFactory ?? VAULT_FACTORY_ADDRESS], token);
    set(vault, "launcher", raise);
    set(PORTAL_ADDRESS, "getLauncher", { launcherFactory: l.factory ?? LAUNCHER_FACTORY_ADDRESS }, raise);
    set(raise, "shareToken", l.shareToken ?? share);
    set(raise, "name", l.name ?? `Raise ${l.nonce}`);
    set(raise, "symbol", `R${l.nonce}`);
    set(raise, "minRaise", 1n);
    set(raise, "contributorCount", 3n);
    set(raise, "saleDeadline", 1_798_082_000n);
    set(raise, "creator", l.guest ? guestContracts[0].address : addr(1));
  }
  return {
    getTransactionCount: async () => nonce,
    readContract: async ({ address, functionName, args = [] }) => {
      const key = `${address}.${functionName}(${args.join()})`.toLowerCase();
      if (!answers.has(key)) throw new Error(`reverted: ${key}`);
      return answers.get(key);
    },
  } as LaunchReader;
}

test("the newest launches come first, with their Flap token", async () => {
  const found = await findNewLaunches(chain(9, [{ nonce: 5 }, { nonce: 6 }, { nonce: 7 }, { nonce: 8 }]), 3);
  assert.deepEqual(found.map(({ symbol }) => symbol), ["R8", "R7", "R6"]);
  assert.equal(found[0]!.flapToken, addr(1008));
  assert.equal(found[0]!.state, 4);
});

test("only launches Flap records as ours are listed, because anyone can call the deployer", async () => {
  const found = await findNewLaunches(chain(9, [
    { nonce: 3 },
    { nonce: 4, factory: addr(66) },
    { nonce: 5, vaultFactory: addr(66) },
    { nonce: 6, shareToken: addr(66) },
    // 7 is a vesting wallet or a raise on the OpenFour fork: Flap has no launch for it.
  ]), 3);
  assert.deepEqual(found.map(({ symbol }) => symbol), ["R3"]);
});

test("a guest raise says at least two of its wallets are ours, and a very long name is cut", async () => {
  const [guest, other] = await findNewLaunches(chain(3, [{ nonce: 1, name: "x".repeat(300) }, { nonce: 2, guest: true }]), 3);
  assert.match(guest!.note, /^At least two wallets are ours · /);
  assert.doesNotMatch(other!.note, /ours/);
  assert.ok(other!.name.length <= 40);
});

test("a new deployer has nothing to list", async () => {
  assert.deepEqual(await findNewLaunches(chain(1, []), 3), []);
});

test("the open raise leads, new launches follow, and nothing is listed twice", () => {
  const known = { ...recordedRaises[1]!, address: recordedRaises[1]!.address.toLowerCase() as Address };
  const fresh = { ...known, address: addr(9) };
  const open = { ...openRaise, note: "" };
  const list = listRaises(open, [fresh, known]);
  assert.deepEqual(list.slice(0, 3).map(({ address }) => address), [open.address, fresh.address, recordedRaises[0]!.address]);
  assert.equal(list.length, recordedRaises.length + 2);
});

test("a raise with hidden price limits is listed like the others", async () => {
  const found = await findNewLaunches(chain(6, [{ nonce: 5, factory: PRICE_FACTORY_ADDRESS! }]), 3);
  assert.deepEqual(found.map(({ symbol }) => symbol), ["R5"]);
});

test("a launch the site already records does not take the place of a newer one", async () => {
  const recorded = recordedRaises[1]!.address.toLowerCase() as Address;
  const found = await findNewLaunches(chain(6, [{ nonce: 3 }, { nonce: 4 }, { nonce: 5, address: recorded }]), 2);
  assert.deepEqual(found.map(({ symbol }) => symbol), ["R4", "R3"]);
});
