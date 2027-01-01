import { parseAbi } from "viem";

export const dividendVaultAbi = parseAbi([
  "function launcher() view returns (address)",
  "function quoteToken() view returns (address)",
  "function totalRevenueSynced() view returns (uint256)",
  "function claimedTax(address contributor) view returns (bytes32)",
  "function claim()",
]);
