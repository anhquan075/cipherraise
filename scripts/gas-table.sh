#!/usr/bin/env bash
# Prints the markdown gas table rows for 1, 10, 50 and 100 wallets.
# FHE runs on the Foundry mock coprocessor, so figures show scaling and non-FHE cost, not live coprocessor cost.
# --isolate runs each top-level call as its own transaction, so storage and addresses touched by setup or an
# earlier step are cold again, as they would be on chain. Without it every step shares one warm transaction.
# Figures are gasleft() deltas around each call, so they are close to, not exactly, the transaction gas.
set -euo pipefail
cd "$(dirname "$0")/.."
echo "| Wallets | contribute (first) | contribute (last) | close | finalize | finalizeUnwrap | launch | claim | claimTo |"
echo "|---|---|---|---|---|---|---|---|---|"
forge test --root contracts --isolate --match-contract GasByWalletCount -vv 2>&1 \
  | grep -E '^\s*\| [0-9]+ \|' | sed 's/^ *//' | sort -t'|' -k2,2n
