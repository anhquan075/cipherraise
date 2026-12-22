import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";

// A raise is created from an ABI-encoded settings tuple. If a script's copy of that tuple falls behind the Solidity
// struct, the factory refuses the call (or reads the wrong field), and only a live run would show it.
const root = new URL("../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

function structFields(path: string, name: string): string {
  const body = read(path).match(new RegExp(`struct ${name} \\{([^}]*)\\}`))?.[1];
  assert.ok(body, `struct ${name} not found in ${path}`);
  return [...body.replace(/\/\/.*$/gm, "").matchAll(/(\w+)\s+(\w+)\s*;/g)].map(([, type, field]) => `${type} ${field}`).join(", ");
}

const flap = structFields("contracts/src/ConfidentialCrowdLauncher.sol", "RaiseConfig");
const openFour = structFields("contracts/src/adapters/OpenFourCrowdLauncher.sol", "OpenFourRaiseConfig");

const tuples = ["scripts/", "apps/web/src/lib/"].flatMap((dir) =>
  readdirSync(new URL(dir, root))
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .flatMap((file) =>
      [...read(dir + file).matchAll(/\((string name, string symbol, string meta, [^()]*)\)/g)].map((m) => ({ file: dir + file, fields: m[1] })),
    ),
);

test("every raise settings tuple has exactly the fields of the Solidity struct", () => {
  for (const kind of [flap, openFour]) assert.ok(tuples.some((t) => t.fields === kind), "no tuple matches the contract");
  const stale = tuples.filter((t) => t.fields !== (t.fields.includes("bytes32 salt") ? flap : openFour)).map((t) => t.file);
  assert.deepEqual(stale, []);
});

test("no script pins a launcher version other than the deployed one", () => {
  const { version } = JSON.parse(read("contracts/deployments/bsc-testnet.json")).cipherraise;
  assert.ok(read("contracts/src/ConfidentialCrowdLauncher.sol").includes(`return "${version}";`), "the record and the source disagree");
  const pinned = readdirSync(new URL("scripts/", root))
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .flatMap((file) => [...read(`scripts/${file}`).matchAll(/[!=]== "(v\d+\.\d+\.\d+)"/g)].map((m) => `${file} ${m[1]}`));
  assert.deepEqual(pinned.filter((p) => !p.endsWith(` ${version}`)), []);
});
