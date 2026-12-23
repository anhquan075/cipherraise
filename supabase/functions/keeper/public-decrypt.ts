// Zama public decryption over plain HTTP. The full SDK loads WebAssembly, which does not fit an Edge Function's CPU limit.
// The contract verifies the returned proof on chain, so a wrong answer from the relayer reverts and changes nothing.
import type { Hex } from "viem";

const RELAYER = "https://relayer.testnet.zama.org/v2/public-decrypt";

interface Io {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  sleep: (ms: number) => Promise<unknown>;
}

/** `kmsContextId` comes from `KMSVerifier.getCurrentKmsContextId()`; version byte 01 precedes it in `extraData`. */
export async function publicDecrypt(handle: Hex, kmsContextId: Hex, io: Io) {
  const extraData: Hex = `0x01${kmsContextId.slice(2)}`;
  const post = await io.fetch(RELAYER, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ciphertextHandles: [handle], extraData }),
  });
  const jobId = post.ok ? (await post.json())?.result?.jobId : undefined;
  if (typeof jobId !== "string") throw new Error(`relayer refused the decryption (HTTP ${post.status})`);

  for (let attempt = 0; attempt < 15; attempt++) {
    const res = await io.fetch(`${RELAYER}/${encodeURIComponent(jobId)}`);
    const body = await res.json();
    if (body?.status === "succeeded") {
      const { decryptedValue, signatures } = body.result as { decryptedValue: string; signatures: string[] };
      if (!signatures.length) throw new Error("relayer returned no signatures");
      const bare = (hex: string) => hex.replace(/^0x/, "");
      const count = signatures.length.toString(16).padStart(2, "0");
      return {
        clearValues: { [handle]: BigInt(`0x${bare(decryptedValue)}`) } as Record<Hex, bigint>,
        decryptionProof: `0x${count}${signatures.map(bare).join("")}${extraData.slice(2)}` as Hex,
      };
    }
    if (body?.status === "failed" || res.status >= 400) throw new Error(`decryption failed (HTTP ${res.status})`);
    await io.sleep(2_000);
  }
  throw new Error("decryption not ready after 30 s");
}
