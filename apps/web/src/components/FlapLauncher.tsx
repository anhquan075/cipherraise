import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { usePublicClient } from "wagmi";
import { formatEther } from "viem";
import { bscTestnet } from "wagmi/chains";
import { LAUNCHER_ABI, RAISE_STATE_LABELS, addressUrl, shortHex } from "../lib/contracts";
import { formatUnits6 } from "../lib/zama";
import type { RaiseSnapshot } from "./RaiseStatus";
import { describeError } from "../lib/friendly-error";
import { contributorUnits, launchPrice, pricePerMillion } from "../lib/launch-price";
import { splitRaise } from "../lib/price-limit";
import { Hint } from "./HintButton";

interface ParsedDescription {
  name?: string;
  symbol?: string;
  quoteToken?: string;
  targetRaise?: string;
  poolTokenRatio?: string;
  titleEn?: string;
  summaryEn?: string;
  titleZh?: string;
  summaryZh?: string;
}

export function FlapLauncher({ raise }: { raise: RaiseSnapshot }) {
  const publicClient = usePublicClient({ chainId: bscTestnet.id });
  const [desc, setDesc] = useState<ParsedDescription | null>(null);
  const [rawError, setRawError] = useState("");

  useEffect(() => {
    if (!publicClient) return;
    publicClient
      .readContract({ address: raise.address, abi: LAUNCHER_ABI, functionName: "description" })
      .then((raw) => {
        try {
          setDesc(JSON.parse(raw) as ParsedDescription);
        } catch {
          setRawError("Unable to parse launcher.description() JSON");
        }
      })
      .catch((err) => setRawError(describeError(err, "Failed to load Flap launcher card")));
  }, [publicClient, raise.address]);

  const ratioPct =
    desc?.poolTokenRatio && /^\d+$/.test(desc.poolTokenRatio)
      ? `${((Number(desc.poolTokenRatio) / 1e18) * 100).toFixed(0)}%`
      : "50%";

  const targetFormatted =
    desc?.targetRaise && /^\d+$/.test(desc.targetRaise)
      ? `${formatEther(BigInt(desc.targetRaise))} ${raise.quoteSymbol}`
      : `${formatUnits6(raise.minRaise)} ${raise.quoteSymbol}`;

  const units = contributorUnits(raise.creatorBps);
  const launched = launchPrice({ ...raise, pool: raise.priced ? splitRaise(raise).pool : undefined });
  const perMillion = (quote: bigint) => formatUnits6(pricePerMillion(quote, units));
  const price = launched ? perMillion(launched.poolQuote)
    : raise.minRaise === raise.hardCap ? perMillion(raise.hardCap)
    : `${perMillion(raise.minRaise)} to ${perMillion(raise.hardCap)}`;
  const premium = launchPrice({ revealedTotal: raise.hardCap, hardCap: raise.hardCap, reservedUnits: units })?.premiumBps ?? 0;

  return (
    <div className="well--raised stack-md" data-testid="flap-launcher-card">
      <div className="row-between">
        <h3>Flap Pool Launch card: {desc?.titleEn ?? `${raise.name} (${raise.symbol})`}</h3>
        <span className="seg-btn" aria-pressed="true">
          {RAISE_STATE_LABELS[raise.state] ?? "Active"}
        </span>
      </div>

      <p className="lead">{desc?.summaryEn ?? "Individual contribution amounts stay encrypted via Zama FHE."}</p>

      <div className="stack-xs">
        <div className="hair-row">
          <span className="label-txt">Minimum target raise</span>
          <span className="num">{targetFormatted}</span>
        </div>
        <div className="hair-row">
          <span className="label-txt">Seeded DEX pool ratio</span>
          <span className="num">{ratioPct}</span>
        </div>
        {raise.state !== 2 && <>
          <div className="hair-row" data-testid="contributor-price">
            <span className="label-txt">Price per million tokens</span>
            <span className="num">{price} {raise.quoteSymbol}</span>
          </div>
          <div className="hair-row" data-testid="price-against-pool">
            <span className="label-txt with-hint">Against the pool
              <Hint label="About this price">
                {raise.priced ? "Everyone who gets tokens pays one price, set by the wallets’ hidden limits." : "Everyone in the raise pays one price, set by the total."} Half the tokens go to the pool with the money, and
                contributors share the rest. A creator share comes out of their half, so it raises their price.
              </Hint>
            </span>
            <span className="num">{premium === 0 ? "Same as its opening price" : `${premium / 100}% above its opening price`}</span>
          </div>
        </>}
        <div className="hair-row">
          <span className="label-txt">Quote adapter / asset</span>
          <span className="num">
            {raise.quoteSymbol} ({raise.isNativeQuote ? "native BNB via WBNB" : "ERC-20"})
          </span>
        </div>
        <div className="hair-row">
          <span className="label-txt">Tax vault provenance</span>
          <a href={addressUrl(raise.vaultFactory)} target="_blank" rel="noreferrer" className="accent-link num row-wrap">
            <span>Factory {shortHex(raise.vaultFactory)}</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </div>
      </div>

      {rawError && <p className="err-txt meta-txt">{rawError}</p>}
    </div>
  );
}
