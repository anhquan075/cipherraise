# CipherRaise: X thread (draft)

**[owner]** Post it yourself and link it from the entry. Add the clip, the links and the track tags once they exist: **[app link]**, **[repo link]**, **[video link]**. Check the tags against the current track pages.

1. Token raises show how much each wallet put in. CipherRaise doesn't: contribution amounts are encrypted with Zama FHE, and only the total is revealed. Built for @flapdotsh Pool Launch on BSC testnet. [clip]
2. How it works: wallets send encrypted amounts. At the deadline the contract reveals only the total, then launches the token through Flap's Portal. Shares and trading-tax dividends stay encrypted.
3. What it does not do: it hides amounts, not addresses. Wallets, timing and wraps stay public, a failed raise still reveals its total, and with few contributors the total gives amounts away. Full list: [repo]/docs/limits.md
4. Proof, not promises: recorded testnet runs with every transaction hash, a check that finds no amount in the clear, a check that a stranger is refused decryption. [repo]/evidence
5. Try the 30-second sandbox with no wallet: [app link]. It is a simulation and says so. Code: [repo link]. Not audited by a third party; testnet only.
