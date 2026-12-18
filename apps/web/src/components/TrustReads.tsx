import { useEffect, useState } from "react";
import { createPublicClient, getAddress, http } from "viem";
import { bscTestnet } from "wagmi/chains";
import { Check, ExternalLink, TriangleAlert } from "lucide-react";
import { LAUNCHER_ABI, PORTAL_ADDRESS, VERIFIED_E2E_RUN1, addressUrl, shortHex } from "../lib/contracts";
import { BSC_TESTNET_RPC } from "../lib/wagmi";
import { describeError } from "../lib/friendly-error";

/** The Guardian address Flap documents for Pool Launch; the live read below is checked against it. */
const DOCUMENTED_GUARDIAN = "0x00004d58290854c5E9880F4b5B1993c6Ad8b0000";

interface Reads {
  version: string;
  guardian: string;
  hub: string;
}

/**
 * Who can change a launcher, read from the chain: the implementation version and the Guardian that controls its
 * upgrades, each compared with what Flap documents, so the trust assumption is shown and not only described.
 */
export function TrustReads() {
  const [reads, setReads] = useState<Reads | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    const client = createPublicClient({ chain: bscTestnet, transport: http(BSC_TESTNET_RPC) });
    const address = VERIFIED_E2E_RUN1.launcher as `0x${string}`;
    Promise.all([
      client.readContract({ address, abi: LAUNCHER_ABI, functionName: "version" }),
      client.readContract({ address, abi: LAUNCHER_ABI, functionName: "guardian" }),
      client.readContract({ address, abi: LAUNCHER_ABI, functionName: "hub" }),
    ])
      .then(([version, guardian, hub]) => live && setReads({ version, guardian, hub }))
      .catch((err) => live && setError(describeError(err, "Could not read the chain")));
    return () => {
      live = false;
    };
  }, []);

  const guardianOk = reads ? getAddress(reads.guardian) === getAddress(DOCUMENTED_GUARDIAN) : false;
  const hubOk = reads ? getAddress(reads.hub) === getAddress(PORTAL_ADDRESS) : false;

  return (
    <div className="well stack-md" data-testid="trust-reads">
      <div className="stack-xs">
        <h3>Who can change the launcher</h3>
        <p className="meta-txt">
          Read live from the verified raise on BSC Testnet. The upgrade key is Flap&apos;s Guardian, the same for every Flap
          launcher.
        </p>
      </div>
      {error ? (
        <p className="err-txt meta-txt" role="alert">
          {error}
        </p>
      ) : !reads ? (
        <p className="meta-txt">Reading the chain…</p>
      ) : (
        <dl className="facts">
          <ReadRow label="Implementation version" value={reads.version} />
          <ReadRow label="Guardian" value={reads.guardian} ok={guardianOk} note="matches Flap's documented Guardian" />
          <ReadRow label="Portal it answers to" value={reads.hub} ok={hubOk} note="matches the Pool Launch Portal" />
        </dl>
      )}
    </div>
  );
}

/** One labelled fact: the label, the value (an address links to the explorer) and, under it, whether it matches what is documented. */
function ReadRow({ label, value, ok, note }: { label: string; value: string; ok?: boolean; note?: string }) {
  const isAddress = value.startsWith("0x");
  return (
    <div className="fact">
      <dt className="fact__label">{label}</dt>
      <dd className="fact__value num">
        {isAddress ? (
          <a href={addressUrl(value)} target="_blank" rel="noreferrer" className="accent-link row-wrap">
            {shortHex(value)}
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        ) : (
          <span>{value}</span>
        )}
      </dd>
      {ok === true && (
        <dd className="trust__ok">
          <Check size={14} aria-hidden="true" />
          {note}
        </dd>
      )}
      {ok === false && (
        <dd className="trust__bad">
          <TriangleAlert size={14} aria-hidden="true" />
          differs from what is documented
        </dd>
      )}
    </div>
  );
}
