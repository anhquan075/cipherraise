import { openRaise, openRaiseClosing } from "./open-raise.ts";

const SITE = "https://cipherraise.vercel.app";

/** Built next to index.html. vercel.json serves it at the open raise's address. */
export const OPEN_RAISE_PAGE = "open-raise.html";

const title = "Join our open raise on BNB testnet | CipherRaise";
const description = `The amount you contribute is encrypted. If fewer than ${openRaise.minContributors} wallets count, the total stays sealed and everyone can claim a refund. Test tokens only, open until ${openRaiseClosing}.`;
const image = `${SITE}/previews/open-raise.png`;
const alt = `CipherRaise open raise on BNB testnet. Encrypted amounts, public addresses. Open until ${openRaiseClosing}.`;

const previewTags = [
  ["property", "og:type", "website"],
  ["property", "og:site_name", "CipherRaise"],
  ["property", "og:url", `${SITE}/raise/${openRaise.address}`],
  ["property", "og:title", title],
  ["property", "og:description", description],
  ["property", "og:image", image],
  ["property", "og:image:type", "image/png"],
  ["property", "og:image:width", "1200"],
  ["property", "og:image:height", "630"],
  ["property", "og:image:alt", alt],
  ["name", "twitter:card", "summary_large_image"],
  ["name", "twitter:site", "@CipherRaisePad"],
  ["name", "twitter:title", title],
  ["name", "twitter:description", description],
  ["name", "twitter:image", image],
  ["name", "twitter:image:alt", alt],
].map(([key, name, content]) => `    <meta ${key}="${name}" content="${content}" />`).join("\n");

/**
 * The shared page with the open raise's own title, description and link preview. Sites that show previews
 * read the HTML as served and do not run the app, so these cannot be set from React.
 */
export function openRaiseHtml(shared: string): string {
  const swap = (html: string, pattern: RegExp, replacement: string, what: string) => {
    if (!pattern.test(html)) throw new Error(`index.html has no ${what} to replace`);
    return html.replace(pattern, () => replacement);
  };
  let html = swap(shared, /<title>[^<]*<\/title>/, `<title>${title}</title>`, "title");
  html = swap(html, /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/, `<meta name="description" content="${description}" />`, "description");
  return swap(html, /[ \t]*<\/head>/, `${previewTags}\n  </head>`, "head");
}
