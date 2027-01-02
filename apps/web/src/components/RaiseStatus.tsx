import type { GuestContract } from "../lib/guest-raise";
import { useEffect, useState, type ReactNode } from "react";
import { ExternalLink } from "lucide-react";
import { RAISE_STATE_LABELS, addressUrl, shortHex } from "../lib/contracts";
import { formatUnits6 } from "../lib/zama";
import { formatDuration } from "../lib/raise-form-validation";
import { RaiseMeter } from "./RaiseMeter";
import { FlapTokenLink } from "./FlapTokenLink";
import { Hint } from "./HintButton";
import { formatPrice, priceAtLevel, splitRaise } from "../lib/price-limit";
import { PriceLadder } from "./PriceLadder";
import { launcherLabel } from "../lib/launcher-kind";

export interface RaiseSnapshot {
  address: `0x${string}`;
  name: string;
  symbol: string;
  meta: string;
  state: number;
  saleDeadline: bigint;
  minRaise: bigint;
  hardCap: bigint;
  walletCap: bigint;
  contributorCount: bigint;
  revealedTotal: bigint;
  totalFinalized: boolean;
  creator: `0x${string}`;
  /** Wallet that can decrypt each wallet's credited amount, or the zero address when none was named. */
  auditor: `0x${string}`;
  cQuote: `0x${string}`;
  underlyingToken: `0x${string}`;
  quoteSymbol: string;
  isNativeQuote: boolean;
  launchedToken: `0x${string}`;
  launchedPool: `0x${string}`;
  shareToken: `0x${string}`;
  taxVault: `0x${string}`;
  reservedUnits: bigint;
  /** Wallets needed before the total is opened, 0 when the raise set no minimum crowd. */
  minContributors: number;
  /** Smallest credited amount, in 6-decimal units, that counts a wallet toward that crowd. */
  minCountedUnit: bigint;
  /** What the launcher reports from `version()`, for example "v3.2.0". */
  launcherVersion: string;
  /** True when a v3.2.0 `confirmCrowd()` ended the raise. Later launchers never say which minimum was missed. */
  crowdFailed?: boolean;
  /** True when this launcher keeps the total of every failed raise sealed (`hasSealedClose`). */
  sealsFailures: boolean;
  /** True when this raise failed and its total was never opened. */
  totalSealed: boolean;
  openFourParamsHash?: `0x${string}`;
  /** Public creator share in basis points of the distributed supply, 0 when none. */
  creatorBps: number;
  /** Seconds the creator share vests over, 0 when none. */
  vestingDuration: number;
  /** The vesting wallet that holds the creator share once launched, or the zero address. */
  vestingWallet: `0x${string}`;
  vaultFactory: `0x${string}`;
  /** Which launcher this is: the Flap launcher or the OpenFour (Four.meme) variant, from `version()`. */
  launcherKind: "flap" | "openfour";
  /** True when each wallet also set a hidden highest price. The page then opens a price, never the total raised. */
  priced: boolean;
  /** The step that set the price. Meaningful only when `priced` and `revealedTotal` is not zero. */
  clearingLevel: number;
  /** Set when only members of a private list can contribute: the fingerprint of the list, and whether the connected wallet is in. */
  list?: { root: bigint; admitted: boolean };
  /** The visitor who started this guest raise. Unset for every other raise. */
  guest?: `0x${string}`;
  /** The contract of ours that made this guest raise. */
  guestContract?: GuestContract;
}

const ZERO = "0x0000000000000000000000000000000000000000";

/**
 * The raise as a summary card: its name and state, the revealed pool total as the largest figure, where it sits
 * between the minimum and the cap, the lifecycle as a strip and two plain figures. Actions live in the rail.
 */
export function RaiseStatus({ data, children }: { data: RaiseSnapshot; children: ReactNode }) {
  const stateLabel = RAISE_STATE_LABELS[data.state] ?? `State ${data.state}`;
  const revealed = data.totalFinalized;
  const { pool, excess } = splitRaise(data);
  const cleared = data.priced && revealed && data.revealedTotal > 0n;
  const [whole, fraction] = (cleared ? formatPrice(priceAtLevel(data, data.clearingLevel)) : formatUnits6(data.revealedTotal)).split(".");

  return (
    <section className="raise-head" data-testid="raise-status">
      <header className="raise-head__title">
        <div className="raise-head__name">
          <h1>
            {data.name} ({data.symbol})
          </h1>
          <span className="state-pill" data-state={data.state}>
            {stateLabel}
          </span>
        </div>
        <div className="row-wrap meta-txt">
          <span>{launcherLabel(data.launcherVersion)}{data.list && " · Private list"}</span>
          <a
            href={addressUrl(data.address)}
            target="_blank"
            rel="noreferrer"
            className="accent-link meta-txt raise-mono row-wrap"
            aria-label={`Launcher ${data.address}`}
          >
            <span>{shortHex(data.address)}</span>
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </div>
      </header>

      <div className="raise-head__body">
        <div className="raise-total">
          <span className="label-txt">{data.priced ? revealed ? "Final price per million tokens" : "Price per million tokens" : revealed ? "Revealed total" : "Total raised"}</span>
          <p className="raise-total__num num">
            {revealed ? <>{whole}{fraction && <span className="raise-total__fraction">{`.${fraction}`}</span>}</> : data.state === 0 || data.state === 5 || data.totalSealed ? "Sealed" : "Not finalized"}
            {revealed && <span className="raise-total__unit">{data.quoteSymbol}</span>}
          </p>
          {data.priced && <PriceLadder terms={data} symbol={data.quoteSymbol} final={cleared ? data.clearingLevel : null} />}
          {cleared && (
            <p className="meta-txt with-hint" data-testid="price-demand">
              {formatUnits6(data.revealedTotal)} {data.quoteSymbol} wanted this price, {formatUnits6(pool)} went in
              <Hint label="About the demand">
                This counts only the wallets that accept the final price. The money of every other wallet stays sealed and goes back to it.
              </Hint>
            </p>
          )}
          {revealed && !data.priced && (
            <RaiseMeter total={data.revealedTotal} minRaise={data.minRaise} hardCap={data.hardCap} symbol={data.quoteSymbol} />
          )}
          {revealed && excess > 0n && (
            <p className="meta-txt with-hint" data-testid="raise-excess">
              {formatUnits6(excess)} {data.quoteSymbol} goes back
              <Hint label="About the part above the cap">
                The pool takes {data.priced ? "a fixed amount at each price" : "the hard cap at most"}. The rest is split by contribution and returned encrypted, {data.launcherKind === "openfour" ? "with the returned quote" : "in the same call as the token share"}.
              </Hint>
            </p>
          )}
        </div>

        <dl className="raise-facts">
          <div>
            <dt className="meta-txt">Wallets that tried</dt>
            <dd className="num">{data.contributorCount.toString()}</dd>
          </div>
          <div>
            <dt className="meta-txt">Wallet cap</dt>
            <dd className="num">
              {formatUnits6(data.walletCap)} <span>{data.quoteSymbol}</span>
            </dd>
          </div>
        </dl>
      </div>

      {children}
    </section>
  );
}

/** Time left as the two largest units, so it does not tick in raw seconds. */
function formatRemaining(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  return `${m}m ${seconds % 60}s left`;
}

/** The on-chain facts of a raise as plain rows: caps, deadline, creator and, once launched, the token and pool. */
export function RaiseDetails({ data }: { data: RaiseSnapshot }) {
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, []);

  const remaining = Math.max(0, Number(data.saleDeadline) - nowSec);
  const deadline = new Date(Number(data.saleDeadline) * 1000).toLocaleString();
  const link = (address: `0x${string}`, text = shortHex(address)) => (
    <a href={addressUrl(address)} target="_blank" rel="noreferrer" className="accent-link raise-mono">
      {text}
    </a>
  );
  return (
    <section className="raise-card" data-plain data-testid="raise-details">
      <h2 className="raise-card__title">On chain</h2>
      <div className="facts-grid">
        <div className="fact-row">
          <span className="label-txt">Hard cap</span>
          <span className="num raise-mono">
            {formatUnits6(data.hardCap)} {data.quoteSymbol}
          </span>
        </div>
        {data.minContributors > 1 && (
          <div className="fact-row">
            <span className="label-txt">Minimum crowd</span>
            <span className="num raise-mono">{data.minContributors} wallets</span>
          </div>
        )}
        <div className="fact-row">
          <span className="label-txt">Deadline</span>
          <span className="num raise-mono" title={deadline}>
            {remaining > 0 ? formatRemaining(remaining) : "Passed"}
          </span>
        </div>
        <div className="fact-row">
          <span className="label-txt">Auditor</span>
          {data.auditor.toLowerCase() === ZERO ? <span>None</span> : link(data.auditor)}
        </div>
        <div className="fact-row">
          <span className="label-txt">Creator</span>
          {link(data.creator)}
        </div>
        <div className="fact-row" data-testid="creator-share-row">
          <span className="label-txt">Creator share</span>
          {data.creatorBps === 0 ? (
            <span>None</span>
          ) : (
            <span className="num raise-mono">
              {data.creatorBps / 100}% of the distributed supply, vesting over {formatDuration(data.vestingDuration)}, public; contributors share the rest
              {data.vestingWallet !== ZERO && <>, held in {link(data.vestingWallet, "this wallet")}</>}
            </span>
          )}
        </div>
        {data.launchedToken !== ZERO && (
          <>
            <div className="fact-row" data-testid="token-row">
              <span className="label-txt">Token</span>
              <span className="row-wrap">
                {data.launcherKind === "flap" && <FlapTokenLink token={data.launchedToken} symbol={data.symbol} />}
                {link(data.launchedToken)}
              </span>
            </div>
            {data.launchedPool !== ZERO && (
              <div className="fact-row" data-testid="pool-row">
                <span className="label-txt">Pool</span>
                {link(data.launchedPool)}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
