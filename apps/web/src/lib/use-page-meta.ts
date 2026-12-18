import { useEffect } from "react";

const SITE = "CipherRaise";

/**
 * Gives a route its own tab title and meta description while it is on screen, and puts the shared ones back when it
 * leaves. Without it every page carries the home page's title, so browser tabs, history entries and screen-reader
 * page announcements cannot tell the routes apart.
 */
export function usePageMeta(title: string, description: string): void {
  useEffect(() => {
    const previousTitle = document.title;
    const meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const previousDescription = meta?.getAttribute("content") ?? null;

    document.title = `${title} | ${SITE}`;
    meta?.setAttribute("content", description);

    return () => {
      document.title = previousTitle;
      if (meta && previousDescription !== null) meta.setAttribute("content", previousDescription);
    };
  }, [title, description]);
}
