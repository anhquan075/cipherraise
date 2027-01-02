export interface PageLink {
  label: string;
  path: string;
  /** Another route that belongs under this link. */
  also?: string;
}

/** The links a visitor always sees. Each label is also the start of that page's heading or title. */
export const MAIN_PAGES: PageLink[] = [
  { label: "Try a raise", path: "/guest" },
  { label: "Raises", path: "/raises", also: "/raise" },
  { label: "Create", path: "/create" },
  { label: "How it works", path: "/sandbox" },
  { label: "Proof", path: "/proof" },
];

/** The rest, grouped by why someone would open them. */
export const MORE_PAGES: { group: string; pages: PageLink[] }[] = [
  { group: "Your amounts", pages: [{ label: "Token wallet", path: "/wallet" }, { label: "Auditor view", path: "/auditor" }] },
  { group: "Private lists", pages: [{ label: "Member code", path: "/member" }] },
  { group: "Check our claims", pages: [{ label: "What stays visible", path: "/visible" }, { label: "Judge checks", path: "/judges" }] },
  { group: "Built for partners", pages: [{ label: "Pages for Flap", path: "/flap" }, { label: "OpenFour modules", path: "/openfour-preview" }] },
];

export function isCurrent({ path, also }: PageLink, pathname: string): boolean {
  return [path, also].some((root) => root !== undefined && (pathname === root || pathname.startsWith(`${root}/`)));
}
