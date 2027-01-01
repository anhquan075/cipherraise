import { lazy, Suspense, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { isAddress, type Address, type Hex } from "viem";
import { useAccount, usePublicClient, useSwitchChain, useWalletClient } from "wagmi";
import { bscTestnet } from "wagmi/chains";
import { Launcher, LauncherConfig } from "../../../../flap-ui/launcher/Component";
import messages from "../../../../flap-ui/launcher/i18n.json";
import { Hint } from "../components/HintButton";
import { useWalletDialog } from "../components/WalletConnection";
import open from "../data/open-raise.json";
import { LAUNCHER_FACTORY_ADDRESS } from "../lib/contracts";
import { findSalt } from "../lib/find-salt";
import { createFlapHost, flapError, readFlapSnapshot } from "../lib/flap-host";
import { flapDemo, flapTokenUrl } from "../lib/flap-demo";
import { usePageMeta } from "../lib/use-page-meta";

/** Flap's toolkit and styles load only for this view. */
const FlapDividends = lazy(() => import("../components/FlapDividends").then((m) => ({ default: m.FlapDividends })));
const DIVIDENDS = "dividends";
const DIVIDEND_LANGUAGES: readonly Language[] = ["en", "zh"];

const LANGUAGES = { en: "English", zh: "中文", ko: "한국어" } as const;
type Language = keyof typeof LANGUAGES;
const IDENTITY = { chainId: bscTestnet.id, factoryAddress: LAUNCHER_FACTORY_ADDRESS };
const FAILED_RAISE = "0xdb87B5CF961862c393E5a863410034Ff36234055";
const VIEWS = [
  { label: "Create a raise", to: "/flap" },
  { label: "Open raise", to: `/flap/${open.launcher}` },
  { label: "Launched", to: `/flap/${flapDemo.launcher}` },
  { label: "Failed", to: `/flap/${FAILED_RAISE}` },
  { label: "Dividends", to: `/flap/${DIVIDENDS}` },
];

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Runs the package we send to Flap, with this site lending it the wallet that Flap's page would. */
export function Flap() {
  usePageMeta("Pages for Flap", "Create a raise, claim tokens, take a refund and claim dividends on the pages we made for Flap. They run here on BSC Testnet.");
  const { address: path } = useParams();
  const launcher = path && isAddress(path, { strict: false }) ? path as Address : undefined;
  const [language, setLanguage] = useState<Language>("en");
  const [pendingHash, setPendingHash] = useState<Hex | null>(null);
  const navigate = useNavigate();
  const connect = useWalletDialog();
  const { address: account, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const client = usePublicClient({ chainId: bscTestnet.id });
  const { data: wallet } = useWalletClient({ chainId: bscTestnet.id });
  const { data: snapshot = null, isPending, refetch } = useQuery({
    queryKey: ["flap-snapshot", launcher, account],
    queryFn: () => readFlapSnapshot(client!, launcher!, account),
    enabled: !!client && !!launcher,
    refetchInterval: 20_000,
  });
  const dividends = path === DIVIDENDS;
  if (path && !launcher && !dividends) return <Navigate to="/flap" replace />;

  const host = {
    wallet: {
      account: account ?? null, chainId: chainId ?? null, pendingHash, connect,
      switchChain: async () => {
        try { await switchChainAsync({ chainId: bscTestnet.id }); } catch (err) { throw flapError(err); }
      },
    },
    refresh: () => void refetch(),
    openLauncher: (address: string) => void navigate(`/flap/${address}`),
    // The package only asks for a token's page, which is on Flap's testnet site.
    redirect: (to: string) => {
      const token = to.match(/^\/bnb-testnet\/(0x[0-9a-f]{40})$/)?.[1];
      if (token) window.open(flapTokenUrl(token), "_blank", "noopener,noreferrer");
      return !!token;
    },
    ...(client && wallet && account
      ? createFlapHost({ client, wallet, account, launcher, findSalt, onSent: setPendingHash })
      : { findSalt, encode: () => "", submit: async () => { throw new Error("connectWallet"); } }),
  };
  // Flap allows no links out of a package, so the ways on to our own pages sit below it.
  const onOurSite = dividends ? flapDemo.launcher : launcher;
  const joinable = !!launcher && snapshot?.state === "0" && Number(snapshot.deadline) * 1000 > Date.now();
  const shownLanguage = dividends && !DIVIDEND_LANGUAGES.includes(language) ? "en" : language;
  const context = { identity: IDENTITY, locale: language };

  return (
    <div className="container section-pad-tight stack-lg">
      <section className="stack-sm">
        <h1>Pages for Flap</h1>
        <p className="lead with-hint">
          They are not on Flap yet, so try them here.
          <Hint label="About these pages">
            These are the packages we made from Flap&apos;s own template. This site lends it a wallet, as Flap&apos;s page would. Flap has not reviewed them.
            Contributing stays on our site, because the browser has to encrypt the amount first.
          </Hint>
        </p>
      </section>
      <div className="row-between flap-pages__bar">
        <nav className="row-wrap" aria-label="Pages">
          {VIEWS.map(({ label, to }) => (
            <Link key={to} to={to} className="btn btn--secondary btn--sm" aria-current={same(to, `/flap${path ? `/${path}` : ""}`) ? "page" : undefined}>{label}</Link>
          ))}
        </nav>
        <select className="input flap-pages__language" aria-label="Language" value={shownLanguage} onChange={(event) => setLanguage(event.target.value as Language)}>
          {(dividends ? DIVIDEND_LANGUAGES : Object.keys(LANGUAGES) as Language[]).map((key) => (
            <option key={key} value={key} lang={key}>{LANGUAGES[key]}</option>
          ))}
        </select>
      </div>
      <div data-testid="flap-page" lang={shownLanguage} key={path ?? "create"}>
        {dividends ? <Suspense fallback={<div className="page-loader" role="status">Loading the panel</div>}><FlapDividends locale={shownLanguage} /></Suspense>
          : !launcher ? <LauncherConfig context={context} messages={messages[language]} host={host} />
          : isPending ? <div className="page-loader" role="status">Reading the raise</div>
          : <Launcher context={{ ...context, launcherAddress: launcher, snapshot }} messages={messages[language]} host={host} />}
      </div>
      {onOurSite && (
        <p className="row-wrap">
          <Link to={`/raise/${onOurSite}`} className={`btn ${joinable ? "btn--primary" : "btn--secondary"}`}>{joinable ? "Contribute to this raise" : "See this raise"}</Link>
          {launcher && same(launcher, flapDemo.launcher) && <Link to={`/flap/${DIVIDENDS}`} className="btn btn--secondary">See its dividends</Link>}
        </p>
      )}
    </div>
  );
}
