import { createConfig, createConnector } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { injected } from "wagmi/connectors";

import { BSC_TESTNET_RPC } from "./contracts";
import { createDynamicRpcTransport } from "./nym-transport";
import { createTemporaryWallet } from "./temporary-wallet";

export const TEMPORARY_WALLET = "temporary";

const temporaryWallet = createConnector((config) => {
  const wallet = createTemporaryWallet({ storage: () => window.localStorage, transport: createDynamicRpcTransport(BSC_TESTNET_RPC) });
  const accounts = (method: string) => wallet.request({ method }) as Promise<readonly `0x${string}`[]>;
  return {
    id: TEMPORARY_WALLET,
    name: "Temporary wallet",
    type: TEMPORARY_WALLET,
    // wagmi types this by whether the caller asked for capabilities, which this wallet has none of.
    connect: async () => ({ accounts: await accounts("eth_requestAccounts"), chainId: bscTestnet.id }) as never,
    disconnect: async () => wallet.disconnect(),
    getAccounts: () => accounts("eth_accounts"),
    getChainId: async () => bscTestnet.id,
    getProvider: async () => wallet,
    isAuthorized: () => accounts("eth_accounts").then((list) => list.length > 0, () => false),
    onAccountsChanged() {},
    onChainChanged() {},
    onDisconnect: () => config.emitter.emit("disconnect"),
  };
});

export const wagmiConfig = createConfig({
  chains: [bscTestnet],
  connectors: [injected(), temporaryWallet],
  transports: {
    [bscTestnet.id]: createDynamicRpcTransport(BSC_TESTNET_RPC),
  },
});
