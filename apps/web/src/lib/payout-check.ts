export type PayoutKind = "share" | "dividend" | "refund" | "leftover";

export function dividendRecord(receipt: string, direct: boolean, matched: boolean) {
  return {
    chainId: 97,
    receipt,
    claim: direct ? "direct" : "relayed",
    localCheck: matched ? "pass" : "fail",
    rule: "Positive balance increase = floor(credited units x cumulative revenue index / 1e9) - previously claimed units",
  };
}

type Terms =
  | { kind: "share"; reserved: bigint; total: bigint }
  | { kind: "leftover"; unused: bigint; total: bigint }
  | { kind: "dividend"; accumulator: bigint; paidBefore: bigint; paidAfter: bigint }
  | { kind: "refund"; remaining: bigint };

// Use the vault's cumulative index (including carried remainders), not a rounded percentage of the last sync.
export function payoutMatches(contribution: bigint, before: bigint, after: bigint, terms: Terms): boolean {
  const increase = after - before;
  if (increase <= 0n || contribution <= 0n) return false;
  switch (terms.kind) {
    case "refund":
      return terms.remaining === 0n && increase === contribution;
    case "share":
      return terms.total >= contribution && increase === (contribution * terms.reserved) / terms.total;
    case "leftover":
      return terms.total >= contribution && terms.unused <= terms.total
        && increase === (contribution * terms.unused) / terms.total;
    case "dividend": {
      const entitled = (contribution * terms.accumulator) / 1_000_000_000n;
      return terms.paidAfter === entitled && increase === entitled - terms.paidBefore;
    }
  }
}
