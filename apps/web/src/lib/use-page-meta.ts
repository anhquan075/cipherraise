import { useEffect } from "react";

const SITE = "CipherRaise";

/** The title and description in index.html. The open raise's page is served with its own, so they cannot be read back. */
export const SHARED_TITLE = "CipherRaise | Confidential token launches on BSC Testnet";
export const SHARED_DESCRIPTION = "Explore encrypted contributions, shares and dividends on BSC Testnet. Try Flap or the OpenFour testnet fork. Wallet addresses stay public.";

/**
 * Gives a route its own tab title and meta description while it is on screen, and puts the shared ones back when it
 * leaves. Without it every page carries the home page's title, so browser tabs, history entries and screen-reader
 * page announcements cannot tell the routes apart.
 */
export function usePageMeta(title: string, description: string): void {
  useEffect(() => {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');

    document.title = `${title} | ${SITE}`;
    meta?.setAttribute("content", description);

    return () => {
      document.title = SHARED_TITLE;
      meta?.setAttribute("content", SHARED_DESCRIPTION);
    };
  }, [title, description]);
}
