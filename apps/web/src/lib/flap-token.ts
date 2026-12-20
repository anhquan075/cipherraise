import { getContractAddress, keccak256, type Address, type Hex } from "viem";

export function tokenPredictor(portal: Address, tokenImpl: Address) {
  const bytecodeHash = keccak256(`0x3d602d80600a3d3981f3363d3d373d3d3d363d73${tokenImpl.slice(2)}5af43d82803e903d91602b57fd5bf3`);
  return (salt: Hex) => getContractAddress({ opcode: "CREATE2", from: portal, salt, bytecodeHash });
}
