import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { openRaise, replacedOpenRaises } from "../src/lib/open-raise.ts";
import { OPEN_RAISE_PAGE, openRaiseHtml } from "../src/lib/raise-preview.ts";
import { SHARED_DESCRIPTION, SHARED_TITLE } from "../src/lib/use-page-meta.ts";

const file = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url));
const shared = file("index.html").toString();
const page = openRaiseHtml(shared);
const tag = (name: string) => page.match(new RegExp(`<meta (?:property|name)="${name}" content="([^"]*)"`))?.[1];

test("the open raise page carries a large preview image that X and other sites can read without running the app", () => {
  assert.equal(tag("twitter:card"), "summary_large_image");
  assert.equal(tag("og:image"), "https://cipherraise.vercel.app/previews/open-raise.png");
  assert.equal(tag("twitter:image"), tag("og:image"));
  assert.ok(tag("og:image:alt"));
  assert.equal(tag("og:url"), `https://cipherraise.vercel.app/raise/${openRaise.address}`);
  assert.match(tag("og:title")!, /open raise/i);
  assert.match(tag("og:description")!, /21 January 2027/);
  assert.equal(tag("description"), tag("og:description"));
  assert.equal(page.match(/<title>/g)?.length, 1);
  assert.equal(page.match(/name="description"/g)?.length, 1);
});

test("the open raise page still starts the same app", () => {
  assert.match(page, /<div id="root">/);
  assert.match(page, /src="\/src\/main\.tsx"/);
  assert.throws(() => openRaiseHtml("<html><head></head></html>"), /title/);
});

test("the preview image is a 1200 by 630 PNG small enough for every site", () => {
  const png = file("public/previews/open-raise.png");
  assert.equal(png.toString("latin1", 1, 4), "PNG");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630]);
  assert.ok(png.length < 1_000_000, `${png.length} bytes`);
});

test("Vercel serves that page for the open raise only, before the rule that covers every address", () => {
  const { rewrites } = JSON.parse(file("vercel.json").toString());
  assert.deepEqual(rewrites[0], { source: `/raise/${openRaise.address}`, destination: `/${OPEN_RAISE_PAGE}` });
  assert.equal(rewrites.at(-1).destination, "/index.html");
});

test("the title and description the app restores are the ones in index.html", () => {
  assert.ok(shared.includes(`<title>${SHARED_TITLE}</title>`));
  assert.ok(shared.includes(`content="${SHARED_DESCRIPTION}"`));
});

test("the QR code's short link and the links to replaced raises forward to the open raise, and only for now", () => {
  const { redirects } = JSON.parse(file("vercel.json").toString());
  const destination = `/raise/${openRaise.address}`;
  assert.deepEqual(redirects, ["/open", ...replacedOpenRaises.map((address) => `/raise/${address}`)].map((source) => ({ source, destination, permanent: false })));
  assert.ok(!replacedOpenRaises.includes(openRaise.address));
});
