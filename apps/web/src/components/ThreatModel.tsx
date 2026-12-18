import { Eye, ShieldAlert, TriangleAlert } from "lucide-react";
import { RichText } from "./RichText";

/** Who can read each piece of data, taken from the launcher's access rules (`FHE.allow` calls) and its close step. */
const READERS: { data: string; who: string; when: string }[] = [
  { data: "Your contribution amount", who: "You, and an auditor only if the creator named one when creating the raise", when: "Always encrypted" },
  { data: "The pool total", who: "Everyone", when: "Only after the raise closes" },
  { data: "Your share of the tokens", who: "You", when: "Always encrypted" },
  { data: "Your tax dividends", who: "You, or the wallet you name", when: "Always encrypted" },
  { data: "Which wallets took part, and when", who: "Everyone", when: "Always public" },
];

/** What an attacker tries, what stops it in the contracts, and what honestly remains. */
const ATTACKS: { attacker: string; tries: string; stops: string; left: string }[] = [
  {
    attacker: "Copy bidder",
    tries: "Read other people's amounts and copy the biggest.",
    stops: "Amounts are encrypted and never decrypted, not even after launch.",
    left: "They can see that a wallet took part.",
  },
  {
    attacker: "Sniper at the close",
    tries: "Pay in at the last second for a better price.",
    stops: "Every share is amount divided by the total, so timing changes nothing.",
    left: "Nothing.",
  },
  {
    attacker: "Whale over the cap",
    tries: "Send more than the wallet cap or the hard cap.",
    stops: "Caps are checked on the encrypted amount. An over-cap payment is refunded, and the size is never shown.",
    left: "Nothing about the size leaks.",
  },
  {
    attacker: "Claim redirector",
    tries: "Send someone's claim to their own wallet.",
    stops: "The signed claim names the recipient, so a swapped wallet is rejected. It also names the one wallet allowed to submit it, so a copied signature is useless to anyone else.",
    left: "A relayer sees the claim it carries.",
  },
  {
    attacker: "Decryption stalls at close",
    tries: "Zama's key service never answers after the raise closes.",
    stops: "After 7 days anyone can abort the close, and every contributor takes a refund.",
    left: "Funds can wait up to 7 days.",
  },
  {
    attacker: "Unwrap stalls after the total is known",
    tries: "Zama's service never finishes turning the pooled cUSD back into plain tokens.",
    stops: "Nothing on chain. Launching and aborting both need that unwrapped quote to arrive first.",
    left: "This is the one case with no exit. Funds wait on Zama's service.",
  },
  {
    attacker: "Launch cannot go through",
    tries: "The unwrapped quote has arrived but the launch never happens.",
    stops: "After 24 hours anyone can abort the launch, and every contributor takes a refund.",
    left: "Funds can wait up to 24 hours.",
  },
  {
    attacker: "Failed raise",
    tries: "The total ends below the minimum.",
    stops: "The raise moves to refunding and each contributor pulls their own encrypted refund.",
    left: "Nothing.",
  },
  {
    attacker: "Upgrade or rule change",
    tries: "Change the rules after people paid in.",
    stops: "Caps, minimum and deadline are fixed when the raise is created.",
    left: "Contract upgrades are controlled by Flap's Guardian (0x00004d58…0000), the same for every Flap launcher.",
  },
];

/** Limits that stay true, said plainly so they are read here first and not found later. Each has a headline to scan. */
const LIMITS: { title: string; detail: string }[] = [
  {
    title: "Addresses are public",
    detail: "Wallet addresses and timing can be seen. Only the amounts are hidden.",
  },
  {
    title: "Few wallets give amounts away",
    detail: "With one or two contributors, the public total reveals their amounts. Privacy needs several wallets.",
  },
  {
    title: "One price, not an auction",
    detail:
      "The opening price is the total raised divided by the pool tokens. Everyone pays that one price and gets a pro-rata share.",
  },
  {
    title: "About 18.4 trillion units",
    detail:
      "A raise is bounded by 64-bit numbers with 6 decimals. Cap checks cannot overflow, and tax-vault revenue stops before it would.",
  },
  {
    title: "Encryption runs on testnet",
    detail:
      "The Flap launch path is checked on a BNB mainnet fork. Mainnet needs Zama's mainnet and Flap enabling the factory.",
  },
  {
    title: "Caps are public numbers",
    detail: "The caps and the minimum raise can be read. Only the checks against them run on encrypted values.",
  },
  {
    title: "Not audited by a third party",
    detail: "Reviewed by us and fuzz-tested. There is no outside audit yet.",
  },
];

export function ThreatModel() {
  return (
    <div className="stack-lg" data-testid="threat-model">
      <section className="stack-sm">
        <h3 className="threat__title">
          <Eye size={18} aria-hidden="true" />
          Who can read what
        </h3>
        <table className="data-table data-table--stack">
          <thead>
            <tr>
              <th>Data</th>
              <th>Who can read it</th>
              <th>When</th>
            </tr>
          </thead>
          <tbody>
            {READERS.map((r) => (
              <tr key={r.data}>
                <td data-label="Data">{r.data}</td>
                <td data-label="Who can read it">{r.who}</td>
                <td data-label="When">
                  <RichText>{r.when}</RichText>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="stack-sm">
        <h3 className="threat__title">
          <ShieldAlert size={18} aria-hidden="true" />
          Attacks and what stops them
        </h3>
        <table className="data-table data-table--stack">
          <thead>
            <tr>
              <th>Attacker</th>
              <th>Tries to</th>
              <th>What stops it</th>
              <th>What is left</th>
            </tr>
          </thead>
          <tbody>
            {ATTACKS.map((a) => (
              <tr key={a.attacker}>
                <td data-label="Attacker">{a.attacker}</td>
                <td data-label="Tries to">{a.tries}</td>
                <td data-label="What stops it">
                  <RichText>{a.stops}</RichText>
                </td>
                <td data-label="What is left">{a.left}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="stack-sm">
        <h3 className="threat__title">
          <TriangleAlert size={18} aria-hidden="true" />
          Limits we state up front
        </h3>
        <ul className="threat__limits">
          {LIMITS.map((limit) => (
            <li key={limit.title} className="threat__limit">
              <strong className="threat__limit-title">{limit.title}</strong>
              <span className="threat__limit-detail">{limit.detail}</span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
