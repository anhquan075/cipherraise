import assert from "node:assert/strict";
import { test } from "node:test";
import deployment from "../src/data/bsc-testnet.json" with { type: "json" };
import { acceptsContributions, openRaise, raisesToLoad } from "../src/lib/open-raise.ts";
import { recordedRaises } from "../src/lib/recorded-raises.ts";

test("the open raise runs on contracts the site still knows and is not one of the finished raises", () => {
  const known = [deployment.cipherraise, ...Object.values(deployment.previousDeployments)].map(({ version }) => version);
  assert.ok(known.includes(openRaise.version));
  assert.ok(!recordedRaises.some(({ address }) => address === openRaise.address));
});

test("the site invites visitors only until the sale deadline", () => {
  assert.equal(acceptsContributions(openRaise.closesAt * 1000 - 1), true);
  assert.equal(acceptsContributions(openRaise.closesAt * 1000), false);
});

test("the open raise is listed first and once, whatever the factory search finds", () => {
  const other = recordedRaises[0].address;
  assert.deepEqual(raisesToLoad([]), [openRaise.address]);
  assert.deepEqual(raisesToLoad([other, openRaise.address.toLowerCase() as typeof other]), [openRaise.address, other]);
  assert.equal(raisesToLoad(Array.from({ length: 9 }, (_, i) => `0x${String(i).repeat(40)}` as typeof other)).length, 6);
});
