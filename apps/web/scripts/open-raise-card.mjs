/**
 * Draws public/previews/open-raise.png, the image X and other sites show for the open raise link.
 * Uses the home page's own artwork, fonts and colors. Build and start the preview first:
 *
 *   npm run build && npm run preview
 *   node scripts/open-raise-card.mjs http://127.0.0.1:4173
 */
import { readFileSync } from "node:fs";
import { chromium } from "@playwright/test";
import QRCode from "qrcode";

const site = process.argv[2] ?? "http://127.0.0.1:4173";
const raise = JSON.parse(readFileSync(new URL("../src/data/open-raise.json", import.meta.url)));
const closes = new Date(raise.closesAt * 1000)
  .toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

// The short link keeps the code coarse enough to scan at the size X shows. vercel.json forwards it to the raise.
const qr = await QRCode.toString("https://cipherraise.vercel.app/open", {
  type: "svg", errorCorrectionLevel: "M", margin: 0, color: { dark: "#090806", light: "#ffffff" },
});

const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROME_PATH || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, reducedMotion: "reduce" });
  await page.goto(site);
  await page.locator("svg.signal-core").waitFor({ state: "attached" });
  await page.evaluate(({ closes, wallets, qr }) => {
    const art = document.querySelector("svg.signal-core");
    const stage = document.createElement("main");
    stage.className = "card";
    stage.innerHTML = `
      <div class="copy">
        <div class="brand"><img src="/favicon.svg" alt=""><span>Cipher<b>Raise</b></span></div>
        <h1>Join our<br><b>open raise.</b></h1>
        <p>Your amount stays encrypted.<br>Your address is public.</p>
        <ul><li>BNB testnet</li><li>${wallets} wallets needed</li><li>Until ${closes}</li></ul>
      </div>
      <figure><div>${qr}</div><figcaption>Scan to join</figcaption></figure>`;
    stage.prepend(art);
    document.body.replaceChildren(stage);
    const style = document.createElement("style");
    style.textContent = `
      html, body { margin: 0; overflow: hidden; background: #040302; }
      .card { position: relative; width: 1200px; height: 630px; overflow: hidden; color: #f7f5f0; font-family: Geologica, sans-serif;
        background: linear-gradient(#ffffff0a 1px, transparent 1px) 0 -1px / 70px 70px, linear-gradient(90deg, #ffffff0a 1px, transparent 1px) -1px 0 / 70px 70px, #040302; }
      .card > svg { position: absolute !important; inset: auto !important; left: 470px !important; color: #f6c04a !important; -webkit-mask-image: linear-gradient(90deg, transparent 10%, #000 28%, #000 66%, transparent 96%); top: 82px !important; width: 600px !important; height: 492px !important; max-width: none !important; opacity: 1 !important; transform: none !important; }
      .card figure { position: absolute; right: 52px; top: 161px; margin: 0; padding: 22px 22px 14px; border-radius: 22px; background: #fff; color: #090806; }
      .card figure svg { display: block; width: 236px; height: 236px; }
      .card figcaption { margin-top: 12px; text-align: center; font-size: 26px; font-weight: 500; }
      .copy { position: absolute; inset: 0 auto 0 64px; display: flex; flex-direction: column; justify-content: center; }
      .brand { display: flex; align-items: center; gap: 14px; font-size: 34px; font-weight: 400; }
      .brand img { width: 52px; height: 52px; }
      .card b { color: #f6c04a; font-weight: inherit; }
      .card h1 { margin: 34px 0 24px; font-size: 98px; line-height: 1.02; letter-spacing: -0.045em; font-weight: 500; }
      .card p { margin: 0; font-size: 34px; line-height: 1.35; color: #d8d3c8; }
      .card ul { display: flex; gap: 12px; margin: 34px 0 0; padding: 0; list-style: none; }
      .card li { padding: 11px 20px; border: 1.5px solid #7d6a3a; border-radius: 99px; background: #0b0906; font-size: 24px; white-space: nowrap; }`;
    document.head.append(style);
  }, { closes, wallets: raise.minContributors, qr });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(500);
  await page.screenshot({ path: new URL("../public/previews/open-raise.png", import.meta.url).pathname });
} finally {
  await browser.close();
}
