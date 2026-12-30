import { parseAbi } from "viem";

export const crowdTaxVaultAbi = parseAbi([
  "function launcher() view returns (address)",
  "function quoteToken() view returns (address)",
  "function cQuote() view returns (address)",
  "function revealedTotal() view returns (uint64)",
  "function totalRevenueSynced() view returns (uint256)",
  "function accRevenuePerUnit() view returns (uint256)",
  "function revenueRemainder() view returns (uint256)",
  "function version() pure returns (string)",
  "function syncRevenue() returns (uint64)",
]);
