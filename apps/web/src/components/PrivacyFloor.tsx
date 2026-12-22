import { FLOOR_ALWAYS_PUBLIC, PRIVACY_FLOOR_WIDER_FROM, readPrivacyFloor } from "../lib/privacy-floor";

/**
 * What an observer can work out about this raise from public data alone, read from the number of wallets that
 * tried to contribute. It says how thin the crowd is. It never says the raise is private or safe: addresses
 * and the wrap step are public, and the count includes refused attempts.
 */
export function PrivacyFloor({ state, contributorCount, crowdFailed, minContributors }: { state: number; contributorCount: bigint; crowdFailed?: boolean; minContributors?: number }) {
  const reading = readPrivacyFloor({ state, contributorCount, crowdFailed, minContributors });

  return (
    <div className="stack-md floor" data-testid="privacy-floor" data-level={reading.level}>
      <div className="floor__head">
        <div className="floor__rail" role="img" aria-label={`Crowd size: ${reading.label}`}>
          {[1, 2, 3].map((segment) => (
            <span key={segment} className="floor__seg" data-lit={segment <= reading.filled} />
          ))}
        </div>
        <p className="floor__level" data-testid="privacy-floor-level">
          {reading.label}
        </p>
      </div>

      <div className="stack-xs">
        <p className="floor__headline" data-testid="privacy-floor-headline">
          {reading.headline}
        </p>
        <p data-testid="privacy-floor-inference">{reading.inference}</p>
      </div>

      <details className="floor__facts">
        <summary>What stays public whatever the count</summary>
        <dl className="stack-sm">
          {FLOOR_ALWAYS_PUBLIC.map((fact) => (
            <div key={fact.title} className="stack-xs">
              <dt className="label-txt">{fact.title}</dt>
              <dd className="meta-txt">{fact.text}</dd>
            </div>
          ))}
        </dl>
      </details>

      <p className="meta-txt">
        A rule of thumb, not a guarantee. Reads wider from {PRIVACY_FLOOR_WIDER_FROM} wallets.
      </p>
    </div>
  );
}
