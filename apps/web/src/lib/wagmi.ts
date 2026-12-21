import { createConfig } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { injected } from "wagmi/connectors";

import { BSC_TESTNET_RPC } from "./contracts";
import { createDynamicRpcTransport } from "./nym-transport";

export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected()],
  transports: {
    [bscTestnet.id]: createDynamicRpcTransport(BSC_TESTNET_RPC),
  },
});
