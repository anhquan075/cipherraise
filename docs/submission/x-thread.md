# CipherRaise: X thread (draft)

**[owner]** Before posting, make the repository public, add the clip and **[video link]**, and check the current track tags. Link the thread from the entry.

1. CipherRaise encrypts contribution amounts with Zama FHE. Wallet addresses stay public and the pool total is revealed at close. Built for @flapdotsh Pool Launch on BSC testnet. [clip]
2. How it works: wallets send encrypted amounts. At close the contract reveals the total. On success it launches the token through Flap's Portal. Shares and trading-tax dividends stay encrypted.
3. Wallets, timing and wraps stay public. Even a failed raise reveals its total, which can give away amounts in a small pool. https://github.com/anhquan075/cipherraise/blob/main/docs/limits.md
4. Our testnet evidence includes transaction hashes, a scan for clear contribution amounts in two runs, and a check that a stranger was refused decryption. https://github.com/anhquan075/cipherraise/tree/main/evidence
5. Try the 30-second sandbox with no wallet: https://cipherraise.vercel.app/sandbox. It is a simulation and says so. Code: https://github.com/anhquan075/cipherraise. Not audited by a third party; testnet only.
