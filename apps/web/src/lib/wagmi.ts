import { http, createConfig } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { injected } from "wagmi/connectors";

export const BSC_TESTNET_RPC =
  import.meta.env.VITE_BSC_TESTNET_RPC_URL ?? "https://bsc-testnet-rpc.publicnode.com";

export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected()],
  transports: {
    [bscTestnet.id]: http(BSC_TESTNET_RPC),
  },
});
