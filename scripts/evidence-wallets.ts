import { hkdfSync, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { bytesToHex, hexToBytes, type Hex } from "viem";
import { privateKeyToAddress } from "viem/accounts";

// Each testnet run gets independent accounts. Only the random salt and public addresses persist.
export function evidenceWallets(dir: string, creator: Hex, count: number, started: boolean) {
  const file = join(dir, "accounts.private.json");
  if (existsSync(join(dir, "wallets.private.json"))) {
    throw new Error("Legacy wallet file found. Do not replace the original accounts.");
  }
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  if (!saved && started) throw new Error("Restore the original account record before resuming");
  const salt = saved ? saved.salt : randomBytes(32).toString("hex");
  if (typeof salt !== "string" || !/^[a-f0-9]{64}$/.test(salt)) throw new Error("Invalid account record");
  const keys = Array.from({ length: count }, (_, i) => bytesToHex(new Uint8Array(
    hkdfSync("sha256", hexToBytes(creator), Buffer.from(salt, "hex"), `CipherRaise/97/evidence/${i}`, 32),
  )));
  const addresses = keys.map(key => privateKeyToAddress(key));
  if (!saved) {
    writeFileSync(file, JSON.stringify({ salt, addresses }), { flag: "wx", mode: 0o600 });
  } else if (JSON.stringify(addresses) !== JSON.stringify(saved.addresses)) {
    throw new Error("Wrong signer or wallet count for this run");
  }
  return keys;
}
