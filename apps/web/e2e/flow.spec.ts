import { expect, test } from "@playwright/test";
import openRaise from "../src/data/open-raise.json" with { type: "json" };

const VERIFIED_RUN1_LAUNCHER = "0xA379fB1eD945acd2859D83678e77009dC05D7bFa";

test.describe("CipherRaise Phase 4 web app verification", () => {
  test("the hero keeps both launch partners on one line", async ({ page }, testInfo) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const heading = page.getByRole("heading", { name: "Raise in private. Launch on BSC Testnet Flap & Four.meme fork" });
    await expect(heading).toBeVisible();
    await page.evaluate(async () => { await document.fonts.ready; });
    const flap = heading.getByText("Flap", { exact: true });
    const four = heading.getByText("Four.meme fork", { exact: true });
    for (const width of [320, 360, 375, 390, 430, 768, 912, 913, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 844 });
      if (width <= 430) {
        const title = heading.locator(":scope > span").first();
        await expect(async () => {
          const size = await title.evaluate(el => parseFloat(getComputedStyle(el).fontSize));
          expect(size).toBeLessThanOrEqual(40);
          expect((await title.boundingBox())!.height).toBeLessThanOrEqual(size * 1.2);
        }, `Compact headline at ${width}px`).toPass({ timeout: 3000 });
        for (const link of await page.locator(".hero-actions a").all()) {
          await expect(link).toBeInViewport({ ratio: 1 });
          expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
        }
        await page.screenshot({ path: testInfo.outputPath(`hero-${width}.png`), animations: "disabled" });
      }
      await expect(flap).toBeInViewport({ ratio: 1 });
      await expect(four).toBeInViewport({ ratio: 1 });
      await expect(async () => {
        const [a, b] = await heading.locator(".hero-flap, .hero-four").evaluateAll(items =>
          items.map(item => item.getBoundingClientRect().toJSON()));
        expect(a.y + a.height / 2).toBeCloseTo(b.y + b.height / 2, 0);
        expect(a.right).toBeLessThan(b.x);
      }, `Partner alignment at ${width}px`).toPass({ timeout: 3000 });
      await expect(page.getByRole("link", { name: "Wallet-free demo" })).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".hero-actions").getByRole("link", { name: "View proof" })).toBeInViewport({ ratio: 1 });
    }
  });

  for (const width of [320, 1440]) {
    test(`View proof opens the full Flap run at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      const proof = page.locator(".hero-actions").getByRole("link", { name: "View proof" });
      await expect(proof).toBeInViewport({ ratio: 1 });
      await proof.click();
      await expect(page).toHaveURL("/proof?run=23");
      await expect(page.locator(".receipt-trail")).toContainText("Step 1/6 · 6 of 23 receipts");
    });
  }

  for (const width of [360, 390]) {
    test(`mobile hero and sandbox call controls fit at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await expect(page.locator(".hero-console .signal-core")).toBeInViewport({ ratio: 1 });
      const start = page.getByRole("link", { name: "Wallet-free demo" });
      await expect(start).toBeInViewport({ ratio: 1 });
      await expect(page.locator(".hero-actions").getByRole("link", { name: "Create a raise" })).toBeInViewport({ ratio: 1 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await start.click();
      const call = page.getByRole("button", { name: /^Call 2:/ });
      await call.click();
      await expect(call).toHaveAttribute("aria-current", "step");
      await expect(page.getByLabel("Current call")).toContainText("Call 2 of 3");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }

  for (const width of [320, 900]) {
    test(`sandbox keeps the active transfer and all stages in reach at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto("/sandbox");
      const stages = page.getByRole("group", { name: "Choose a step" }).getByRole("button");
      await expect(stages).toHaveCount(5);
      for (const stage of await stages.all()) await expect(stage).toBeInViewport({ ratio: 1 });
      const transfer = page.locator(".flow-focus");
      await expect(transfer).toBeInViewport({ ratio: 1 });
      await expect(transfer).not.toContainText("1,250");
      await page.getByRole("group", { name: "Whose view" }).getByRole("button", { name: "Alice" }).click();
      await expect(transfer).toContainText("1,250");

      const controls = page.getByRole("group", { name: "Play the walkthrough" });
      const progress = controls.getByRole("progressbar");
      await controls.getByRole("button", { name: "Play" }).click();
      await expect(controls.getByRole("button", { name: "Pause" })).toBeVisible();
      await controls.getByRole("button", { name: "Next call" }).click();
      await expect(controls.getByRole("button", { name: "Play" })).toBeVisible();
      await expect(progress).toHaveAttribute("aria-valuenow", "2");
      await expect(transfer).not.toContainText("750");
      await stages.last().click();
      await expect(page.getByRole("heading", { name: "Trading tax pays dividends" })).toBeVisible();
      await controls.getByRole("button", { name: "Previous call" }).click();
      await expect(stages.nth(3)).toHaveAttribute("aria-pressed", "true");
      await controls.getByRole("button", { name: "Reset the walkthrough" }).click();
      await expect(progress).toHaveAttribute("aria-valuenow", "1");
      await expect(stages.first()).toHaveAttribute("aria-pressed", "true");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }

  test("compact playback keeps keyboard focus on a continuing contract", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.clock.install();
    await page.goto("/sandbox");
    await page.getByRole("button", { name: "Play", exact: true }).click();
    const token = page.locator(".flow-focus").getByRole("button", { name: "cUSD" });
    await token.focus();
    await page.clock.fastForward(6500);
    await expect(page.getByRole("progressbar", { name: "Walkthrough progress" })).toHaveAttribute("aria-valuenow", "2");
    await expect(token).toBeFocused();
  });

  test("home hero fits above the fold at 1280x800", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");

    const heading = page.getByRole("heading", { name: /Raise in private/ });
    await expect(heading).toBeVisible();
    await expect(page.getByRole("link", { name: "Wallet-free demo" })).toBeInViewport();
    await expect(page.getByText("Encrypted amounts. Public addresses.")).toBeInViewport();
    await expect(page.locator(".hero-copy a")).toHaveCount(Date.now() < openRaise.closesAt * 1000 ? 4 : 3);

    const box = await heading.boundingBox();
    expect(box).not.toBeNull();
    expect((box?.y ?? 999) + (box?.height ?? 0)).toBeLessThan(800);

    expect(errors).toEqual([]);
  });

  test("Home reads both Portals even if the deferred reader disappeared after a release", async ({ page }) => {
    const reader = /\/(?:assets\/public-reads-[^/]+\.js|src\/lib\/public-reads\.ts)$/;
    await page.route(reader, route => route.abort());
    await page.goto("/");
    const portal = page.getByTestId("portal-telemetry");
    await page.getByText("Flap Portal status").scrollIntoViewIfNeeded();
    await expect(portal.getByLabel("BSC Testnet Portal")).toContainText(/v\d+\.\d+\.\d+/, { timeout: 15_000 });
    await expect(portal.getByLabel("BSC Mainnet Portal")).toContainText(/v\d+\.\d+\.\d+/);
    await expect(portal.locator(".net__specs dd")).toHaveText([/\d/, /\d/]);
    await expect(portal.getByRole("link", { name: /Portal/ })).toHaveCount(2);
    await expect(portal.getByRole("alert")).toHaveCount(0);
  });

  test("sandbox walks through five steps and keeps the technical proofs behind one disclosure", async ({ page }) => {
    const errors: string[] = [];
    const startedAt = Date.now();
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/sandbox");

    await expect(page.getByRole("heading", { name: "Follow one raise in five steps" })).toBeVisible();
    await expect(page.getByTestId("sandbox-banner")).toContainText("simulation");

    // The technical proofs show one panel at a time, starting on the threat model
    await expect(page.getByTestId("threat-model")).toBeVisible();
    await expect(page.getByTestId("sandbox-salt-miner")).toBeHidden();

    // The contract diagram plays one call at a time, and the launcher's stored fields follow it
    await expect(page.getByTestId("contract-flow")).toBeVisible();
    await expect(page.getByTestId("launcher-writes")).toContainText("Nothing yet");
    await page.getByRole("button", { name: "Next call" }).click();
    await page.getByRole("button", { name: "Next call" }).click();
    const details = page.getByRole("button", { name: "Contract details" });
    await expect(details).toHaveAttribute("aria-expanded", "false");
    await details.click();
    await expect(page.getByTestId("flow-calls")).toContainText("onConfidentialTransferReceived");
    await details.click();
    await expect(page.getByTestId("launcher-writes")).toContainText("totalRaised (encrypted)");

    // An observer sees locked amounts. Alice's view opens her own 1,250 and still hides Bob's.
    await expect(page.getByTestId("contract-flow")).not.toContainText("1,250");
    await page.getByRole("button", { name: "Alice", exact: true }).first().click();
    await expect(page.getByTestId("contract-flow")).toContainText("1,250");
    await expect(page.getByTestId("contract-flow")).not.toContainText("750");
    await page.getByRole("button", { name: "Observer" }).click();

    // Steps 2 and 4 open too
    await page.getByRole("button", { name: /^Step 2/ }).click();
    await expect(page.getByTestId("sandbox-stepper")).toContainText("Close and reveal the total");
    await page.getByRole("button", { name: /^Step 4/ }).click();
    await expect(page.getByTestId("sandbox-stepper")).toContainText("Claim into a fresh wallet");

    // Jump to the last call of the launch step: the launcher is Launched and knows the tax vault
    await page.getByRole("button", { name: /^Step 3/ }).click();
    await page.getByRole("button", { name: /^Call 4/ }).click();
    await expect(page.getByTestId("launcher-panel")).toContainText("Launched");
    await expect(page.getByTestId("launcher-writes")).toContainText("taxVault");

    // Inspect a contract in the diagram
    await page.getByRole("button", { name: /^Tax vault/ }).click();
    await expect(page.getByTestId("flow-inspector")).toContainText("encrypted dividend");

    // Step 5: the vault holds the public revenue total
    await page.getByRole("button", { name: /^Step 5/ }).click();
    await expect(page.getByTestId("sandbox-stepper")).toContainText("Trading tax pays dividends");
    await page.getByRole("button", { name: /^Call 2/ }).click();
    await expect(page.getByTestId("contract-flow")).toContainText("120.00");
    await page.getByRole("button", { name: /^Call 4/ }).click();
    await expect(page.getByTestId("launcher-writes")).toContainText("Nothing yet");

    // Each proof is its own tab
    await page.getByRole("tab", { name: /Design comparison/ }).click();
    await expect(page.getByTestId("leak-comparator")).toBeVisible();
    await expect(page.getByTestId("threat-model")).toBeHidden();

    // In-browser Web Worker CREATE2 0x7777 salt miner
    await page.getByRole("tab", { name: /Vanity-address miner/ }).click();
    await page.getByRole("button", { name: "Mine 0x7777 salt" }).click();
    // The result block only renders once the worker has found a salt
    const mined = page.getByTestId("sandbox-salt-miner");
    await expect(mined.getByText("Predicted 0x7777 address")).toBeVisible({ timeout: 20_000 });
    await expect(mined).toContainText(/0x[0-9a-fA-F]{36}7777/);
    const salt = await mined.getByText(/^0x[0-9a-fA-F]{64}$/).innerText();

    // Dual-chain Portal telemetry (BSC Testnet 97 & Mainnet 56)
    await page.getByRole("tab", { name: /Live contract reads/ }).click();
    // Each chain's section must hold a real read: a block number, no error, and no "unavailable"
    for (const label of ["BSC Testnet Portal", "BSC Mainnet Portal"]) {
      const section = page.getByTestId("portal-telemetry").getByLabel(label);
      await expect(section).toBeVisible({ timeout: 15_000 });
      await expect(section.getByRole("alert")).toHaveCount(0);
      await expect(section).not.toContainText("unavailable");
      await expect(section.getByText("Latest block").locator("xpath=following-sibling::dd")).toHaveText(/^[\d,]+$/);
      await expect(section).toContainText(/v\d+\.\d+\.\d+/);
    }

    await page.getByRole("tab", { name: /Vanity-address miner/ }).click();
    await mined.getByRole("button", { name: "Use this salt on Flap" }).click();
    await expect(page).toHaveURL("/create");
    await expect(page.locator("#create-salt")).toHaveValue(salt);
    expect(errors).toEqual([]);
    // The box in the plan says the whole walkthrough runs in under 30 seconds
    expect(Date.now() - startedAt).toBeLessThan(30_000);
  });

  test("live BSC Testnet v2.0.0 raise page shows launched 0x7777 token, CrowdTaxVault, and Flap card without leaks", async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`/raise/${VERIFIED_RUN1_LAUNCHER}`);

    await expect(page.getByTestId("raise-status")).toContainText("CipherRaiseLive (CRLIVE)", { timeout: 15_000 });
    await expect(page.getByTestId("raise-status")).toContainText("Launched");
    await expect(page.getByTestId("raise-status")).toContainText("2,000");

    await expect(page.getByTestId("vault-panel")).toContainText("CrowdTaxVault", { timeout: 15_000 });
    await expect(page.getByTestId("vault-panel")).toContainText("123.745406");

    // The privacy map shows what is locked and what is public
    await expect(page.getByTestId("privacy-map")).toBeVisible();
    await expect(page.getByTestId("privacy-cell-total")).toContainText("Public");
    await expect(page.getByTestId("privacy-cell-total")).toContainText("2,000");
    await expect(page.getByTestId("privacy-cell-amount")).toContainText("Locked");
    await expect(page.getByTestId("privacy-cell-amount")).not.toContainText("1,250");

    await page.getByRole("tab", { name: "Flap launcher card" }).click();
    await expect(page.getByTestId("flap-launcher-card")).toContainText("Confidential Crowd Raise");

    // This raise predates relayer-bound claims: the page explains it and offers no signed-claim relay.
    await page.getByRole("tab", { name: "Raise", exact: true }).click();
    await expect(page.getByTestId("creator-share-row")).toContainText("None");
    await page.getByText("Another address or voucher").first().click();
    await expect(page.getByTestId("legacy-signed-claim-note")).toBeVisible();
    await expect(page.getByRole("button", { name: "Relay claimToWithSig" })).toHaveCount(0);

    expect(errors).toEqual([]);
  });

  test("Raise links each recorded stage to its own BscScan receipts on desktop and phone", async ({ page }, testInfo) => {
    await page.goto("/raise/0xB0f59D04E32f921500407c7aFd3eA7f2c370ac63");
    const timeline = page.getByTestId("raise-timeline");
    await expect(timeline.locator('[aria-current="step"]')).toContainText("Claim", { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Launch on Flap" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Start a new testnet raise" })).toHaveAttribute("href", "/create");
    for (const width of [1440, 320]) {
      await page.setViewportSize({ width, height: 950 });
      for (const [stage, count] of [["Fund", 3], ["Close", 1], ["Finalize", 1], ["Unwrap", 1], ["Claim", 4], ["Launch", 1]] as const) {
        await timeline.getByRole("button", { name: new RegExp(stage) }).click();
        const evidence = page.getByRole("region", { name: `${stage} evidence` });
        await expect(evidence).toContainText("Recorded run");
        await expect(evidence.locator('a[href^="https://testnet.bscscan.com/tx/0x"]')).toHaveCount(count);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      }
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.screenshot({ path: testInfo.outputPath(`raise-${width}.png`), animations: "disabled" });
    }
  });

  test("share and dividend disclosures grow independently and retain draft vouchers", async ({ page }) => {
    await page.goto("/raise/0xB0f59D04E32f921500407c7aFd3eA7f2c370ac63");
    await expect(page.locator(".vault-figure__num")).toBeVisible({ timeout: 15_000 });
    const share = page.locator("#claim-share");
    const tax = page.locator("#claim-proceeds");
    // Each panel also holds a nested stealth-address disclosure, so name the outer one.
    const shareToggle = share.locator("summary").first();
    const taxToggle = tax.locator("summary").first();
    for (const width of [1440, 1024, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      const height = (panel: typeof share) => panel.evaluate(el => el.clientHeight);
      const closedShare = await height(share);
      const closedTax = await height(tax);
      await taxToggle.click();
      await expect(tax.locator("#vault-recipient")).toBeVisible();
      await tax.locator("textarea").fill("draft");
      expect(await height(share)).toBe(closedShare);
      await shareToggle.click();
      await expect(share.locator("#claim-voucher")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      await taxToggle.click();
      expect(await height(tax)).toBe(closedTax);
      await shareToggle.click();
      expect(await height(share)).toBe(closedShare);
      await taxToggle.click();
      await expect(tax.locator("textarea")).toHaveValue("draft");
      await taxToggle.click();
    }
  });

  test("create, wallet, and visibility routes render cleanly across desktop and mobile", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/create");
    await expect(page.getByTestId("create-raise-form")).toBeVisible();
    // The summary rail follows the form, and the header links to the raise page
    await expect(page.getByTestId("create-summary")).toContainText("2000 cUSD");
    await page.locator("#create-minRaise").fill("2500");
    await expect(page.getByTestId("create-summary")).toContainText("2500 cUSD");
    // On a phone the page links sit behind the menu button, and the hero is a full screen tall
    const primaryNav = page.getByRole("navigation", { name: "Primary navigation" });
    await expect(primaryNav).toBeHidden();
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(primaryNav.getByRole("link", { name: "Raise" })).toBeVisible();
    await page.getByRole("button", { name: "Close menu" }).click();
    await expect(primaryNav).toBeHidden();

    await page.goto("/wallet");
    await expect(page.getByTestId("wallet-workbench")).toBeVisible();

    await page.goto("/visible");
    const limits = page.getByTestId("visible-list");
    await limits.getByRole("button", { name: /Wallet addresses & timestamps/ }).click();
    await expect(limits).toContainText("Zama FHE hides amounts, not addresses");
    await page.getByRole("button", { name: /^Show all/ }).click();
    await limits.getByRole("button", { name: /Optional read-only auditor/ }).click();
    await expect(limits).toContainText("permanently decrypt");
    await expect(limits).not.toContainText("Zama FHE hides amounts, not addresses");

    const hasHorizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasHorizontalOverflow).toBe(false);
    expect(errors).toEqual([]);
  });
});
