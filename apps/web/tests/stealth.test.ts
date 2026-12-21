import assert from "node:assert/strict";
import test from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import {
  decryptStealthKeystore,
  deriveStealthAddress,
  encryptStealthKeystore,
  generateStealthMetaKeys,
  scanAndRecoverStealthKey,
} from "../src/lib/stealth.ts";

test("ERC-5564 stealth address derivation matches viem privateKeyToAccount and recovers via viewTag", () => {
  const meta = generateStealthMetaKeys();
  assert.ok(meta.metaAddress.startsWith("st:eth:0x"));
  const derived = deriveStealthAddress(meta);
  const account = privateKeyToAccount(derived.stealthPrivKey);
  assert.equal(account.address.toLowerCase(), derived.stealthAddress.toLowerCase());

  const recovered = scanAndRecoverStealthKey({
    ephemeralPubKey: derived.ephemeralPubKey,
    viewTag: derived.viewTag,
    stealthAddress: derived.stealthAddress,
    viewPrivKey: meta.viewPrivKey,
    spendPrivKey: meta.spendPrivKey,
  });
  assert.equal(recovered, derived.stealthPrivKey);

  // Wrong viewTag rejects immediately
  const miss = scanAndRecoverStealthKey({
    ephemeralPubKey: derived.ephemeralPubKey,
    viewTag: (derived.viewTag + 1) & 0xff,
    stealthAddress: derived.stealthAddress,
    viewPrivKey: meta.viewPrivKey,
    spendPrivKey: meta.spendPrivKey,
  });
  assert.equal(miss, null);

  // Different recipient meta keys cannot recover
  const other = generateStealthMetaKeys();
  const wrongKey = scanAndRecoverStealthKey({
    ephemeralPubKey: derived.ephemeralPubKey,
    viewTag: derived.viewTag,
    stealthAddress: derived.stealthAddress,
    viewPrivKey: other.viewPrivKey,
    spendPrivKey: other.spendPrivKey,
  });
  assert.equal(wrongKey, null);
});

test("WebCrypto PBKDF2 + AES-GCM keystore encrypts and rejects wrong passphrase", async () => {
  const meta = generateStealthMetaKeys();
  const derived = deriveStealthAddress(meta);
  const ks = await encryptStealthKeystore(derived, "correct-horse-battery");
  assert.equal(ks.cipher, "AES-256-GCM");
  assert.equal(ks.kdf, "PBKDF2-SHA256");
  assert.ok(!JSON.stringify(ks).includes(derived.stealthPrivKey.slice(2)));

  const unlocked = await decryptStealthKeystore(ks, "correct-horse-battery");
  assert.equal(unlocked.stealthPrivKey, derived.stealthPrivKey);
  assert.equal(unlocked.stealthAddress.toLowerCase(), derived.stealthAddress.toLowerCase());

  await assert.rejects(() => decryptStealthKeystore(ks, "wrong-passphrase"));
  await assert.rejects(() => encryptStealthKeystore(derived, "short"));
});
