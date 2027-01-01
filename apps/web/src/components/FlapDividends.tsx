import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { VaultRuntimeProvider } from "@flapsdk/vault-runtime/host";
import { parseAbi, type Address } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import Panel from "../../../../flap-ui/cipherraise-dividends/Component";
import messages from "../../../../flap-ui/cipherraise-dividends/i18n.json";
import manifest from "../../../../flap-ui/cipherraise-dividends/manifest.json";
import { DEPLOYMENTS, PORTAL_ADDRESS } from "../lib/contracts";
import { flapDemo } from "../lib/flap-demo";
import { useWalletDialog } from "./WalletConnection";
import "../styles/flap-kit.css";

const TOKEN = flapDemo.token as Address;
const LAUNCH_VAULT_ABI = parseAbi(["function getLaunchVault(address token) view returns (address vault, address vaultFactory)"]);

/**
 * The dividend panel for Flap's token page, running in Flap's own toolkit. The toolkit looks tokens up in Flap's standard
 * Portal, which does not list tokens from a pool launch, so the vault comes from the Pool Launch Portal. Flap gives no risk
 * status for it there, and the panel says so.
 */
export function FlapDividends({ locale }: { locale: string }) {
  const client = usePublicClient({ chainId: bscTestnet.id });
  const { isConnected } = useAccount();
  const openWallets = useWalletDialog();
  const { data: vaultAddress, isError, refetch } = useQuery({
    queryKey: ["flap-launch-vault", TOKEN],
    queryFn: async () => {
      const [vault, factory] = await client!.readContract({ address: PORTAL_ADDRESS, abi: LAUNCH_VAULT_ABI, functionName: "getLaunchVault", args: [TOKEN] });
      if (factory.toLowerCase() !== DEPLOYMENTS.cipherraise.crowdTaxVaultFactory.toLowerCase()) throw new Error("not our vault");
      return vault;
    },
    enabled: !!client,
    staleTime: Infinity,
  });
  const context = useMemo(() => ({
    chainId: bscTestnet.id, tokenAddress: TOKEN, factoryAddress: DEPLOYMENTS.cipherraise.crowdTaxVaultFactory as Address, vaultAddress,
  }), [vaultAddress]);
  if (!vaultAddress && isError) {
    return (
      <div className="stack-sm" role="alert">
        <p>The token could not be read from BSC Testnet.</p>
        <button type="button" className="btn btn--secondary btn--sm" onClick={() => void refetch()}>Try again</button>
      </div>
    );
  }
  if (!vaultAddress) return <div className="page-loader" role="status">Reading the token</div>;
  return (
    // Flap's toolkit connects the first browser wallet and does nothing without one. Our window also offers a temporary wallet.
    <div className="flap-kit" onClickCapture={(event) => {
      if (isConnected || !(event.target as Element).closest("[data-connect-wallet]")) return;
      event.stopPropagation();
      openWallets();
    }}>
      <VaultRuntimeProvider manifest={manifest as never} i18n={messages} locale={locale} runtimeContext={context}>
        <Panel />
      </VaultRuntimeProvider>
    </div>
  );
}
