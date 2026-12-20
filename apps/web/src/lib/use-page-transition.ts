import { useEffect } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";
import { preloadPage } from "../pages";

/**
 * Wraps every internal link click in a browser view transition, so the old page fades out and the new one fades in
 * and rises a few pixels (the look is in app.css, under "Page transition"). The router's own Link handling does not start a view
 * transition when it runs inside a plain BrowserRouter, so the click is taken in the capture phase instead.
 *
 * It steps aside, and the router navigates as usual, when the browser has no view transitions, when the visitor asks
 * for reduced motion, for modified clicks and new-tab links, for other origins, and for links to the page already open.
 */
export function usePageTransition() {
  const navigate = useNavigate();

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;

      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      preloadPage(url.pathname);
      if (!document.startViewTransition || reduced.matches) return;

      // Stop the router's own handler, so the page is not navigated twice.
      event.preventDefault();
      event.stopPropagation();

      document.startViewTransition(() => {
        flushSync(() => navigate(url.pathname + url.search + url.hash));
        // The new page is captured at the top, not wherever the old one was scrolled to.
        window.scrollTo({ top: 0, behavior: "instant" });
      });
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [navigate]);
}
