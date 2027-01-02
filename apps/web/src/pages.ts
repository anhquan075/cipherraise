import type { ComponentType } from "react";

function page(load: () => Promise<ComponentType>) {
  let pending: Promise<ComponentType> | undefined;
  let component: ComponentType | undefined;
  return {
    load() {
      pending ??= load().then((result) => {
        component = result;
        return result;
      });
      return pending;
    },
    get component() { return component; },
  };
}

export const pages = {
  "": page(() => import("./pages/Home").then(m => m.Home)),
  sandbox: page(() => import("./pages/Sandbox").then(m => m.Sandbox)),
  create: page(() => import("./pages/Create").then(m => m.Create)),
  member: page(() => import("./pages/Member").then(m => m.Member)),
  guest: page(() => import("./pages/Guest").then(m => m.Guest)),
  team: page(() => import("./pages/Team").then(m => m.Team)),
  raises: page(() => import("./pages/Raises").then(m => m.Raises)),
  "not-found": page(() => import("./pages/NotFound").then(m => m.NotFound)),
  raise: page(() => import("./pages/Raise").then(m => m.Raise)),
  wallet: page(() => import("./pages/Wallet").then(m => m.Wallet)),
  visible: page(() => import("./pages/Visible").then(m => m.Visible)),
  proof: page(() => import("./pages/Proof").then(m => m.Proof)),
  shared: page(() => import("./pages/Shared").then(m => m.Shared)),
  auditor: page(() => import("./pages/Auditor").then(m => m.Auditor)),
  flap: page(() => import("./pages/Flap").then(m => m.Flap)),
  judges: page(() => import("./pages/Judges").then(m => m.Judges)),
  "openfour-preview": page(() => import("./pages/OpenFourPreview").then(m => m.OpenFourPreview)),
};

export function preloadPage(pathname: string) {
  const key = pathname.split("/")[1].toLowerCase();
  if (Object.hasOwn(pages, key)) {
    // The route's error boundary handles a failed import on navigation.
    void pages[key as keyof typeof pages].load().catch(() => {});
  }
}
