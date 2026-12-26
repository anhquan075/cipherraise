import { expect, test } from "@playwright/test";
import deployment from "../src/data/bsc-testnet.json" with { type: "json" };
import current from "../src/data/current-runs.json" with { type: "json" };
import crowd from "../src/data/flap-crowd-runs.json" with { type: "json" };
import demo from "../src/data/flap-run-23.json" with { type: "json" };
import { unmatchedSources, verifiedSources } from "../src/lib/proof-ledger.ts";

test("the wallet-free tour distinguishes the simulation, live fork and visibility limits", async ({ page }) => {
  await page.goto("/sandbox?tour=1");
  await page.getByRole("button", { name: "Holder view", exact: true }).click();
  await expect(page.getByText("350 cUSD · Returned in full")).toBeVisible();
  await page.getByRole("link", { name: "Trace the Flap launch on testnet" }).click();
  await page.getByRole("button", { name: "Four.meme fork" }).click();
  await page.getByRole("button", { name: /06\s*Returns/ }).click();
  await expect(page).toHaveURL("/proof?run=22&step=returns");
  await page.getByRole("button", { name: "Check Run 22 on chain" }).click();
  await expect(page.getByText(/11 receipts matched · v1.5 settings confirmed/)).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "What can observers infer?" }).click();
  await expect(page).toHaveURL("/visible");
});

test("the dividend run separates public receipts from local checks on Home, Proof and Raise", async ({ page }, testInfo) => {
  const token = `https://testnet.flap.sh/bnb-testnet/${demo.token.toLowerCase()}`;
  const flap = page.getByRole("link", { name: `${demo.symbol} on Flap` });
  await page.goto("/");
  await expect(page.locator("section", { has: page.getByRole("heading", { name: `${demo.symbol} on BSC Testnet` }) }).getByRole("link", { name: `${demo.symbol} on Flap` })).toHaveAttribute("href", token);
  await page.getByRole("link", { name: "Inspect dividends" }).click();
  await expect(page).toHaveURL("/proof?run=23&step=dividends");
  // Home stays mounted while the page change animates, and it has the same link.
  await expect(flap).toHaveCount(1);
  await expect(flap).toHaveAttribute("href", token);
  const trail = page.locator(".receipt-trail");
  await expect(trail).toContainText("5/5");
  await expect(trail).toContainText("5 of 23 receipts");
  await expect(trail.getByText("Local pass")).toHaveCount(5);
  await expect(trail.getByLabel("Claim routes").getByRole("listitem")).toHaveText(["4 direct claims", "1 relayed"]);
  await expect(trail.getByText("Signed and received cUSD")).toBeVisible();
  await expect(trail.getByText("Paid gas for B")).toBeVisible();
  await expect(trail.getByRole("link", { name: /B · relayed/ })).toHaveAttribute("href", new RegExp(demo.txHashes["wallet2.dividend"]));
  await trail.getByText("How the wallets checked their payouts").click();
  for (const width of [320, 360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await trail.getByRole("button", { name: "Check Run 23 on chain" }).click();
  await expect(trail.getByRole("button", { name: /Run 23 matched/ })).toBeVisible({ timeout: 20_000 });
  const status = trail.getByRole("status").filter({ hasText: "23 receipts matched" });
  await expect(status).toContainText("Private amounts not verified on chain");
  await expect(trail.getByLabel("Matched events in order").getByRole("listitem")).toHaveCount(4);
  await expect(trail.getByRole("link", { name: /pool 0x/ })).toHaveAttribute("href", new RegExp(demo.pool, "i"));
  await trail.getByRole("button", { name: "Check decryption permissions" }).click();
  await expect(trail.locator(".access-sample strong")).toHaveText(["Off", "Allowed", "Off", "Off", "Off", "Off"], { timeout: 15_000 });
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const panel = trail.locator(".trail-overview");
    expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    if (width === 390 || width === 1440) {
      await page.setViewportSize({ width, height: 1440 });
      await panel.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await panel.screenshot({ path: testInfo.outputPath(`verified-${width}.png`), animations: "disabled" });
      await trail.locator(".receipt-scene").evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await trail.locator(".receipt-scene").screenshot({ path: testInfo.outputPath(`dividends-${width}.png`), animations: "disabled" });
    }
  }
  await trail.getByRole("link", { name: "Open Run 23 raise" }).click();
  await expect(page.getByTestId("raise-status")).toContainText(`${demo.name} (${demo.symbol})`, { timeout: 15_000 });
  // The band above the raise, and the token's row in its details.
  await expect(flap).toHaveCount(2);
  for (const link of await flap.all()) await expect(link).toHaveAttribute("href", token);
  await expect(page.getByRole("link", { name: "See five payouts" })).toHaveAttribute("href", "/proof?run=23&step=dividends");
  await page.getByTestId("raise-timeline").getByRole("button", { name: /Launch/ }).click();
  await expect(page.getByRole("region", { name: "Launch evidence" }).getByRole("link", { name: /^Launch / })).toHaveAttribute("href", new RegExp(demo.txHashes.launch));
  for (const address of [demo.token, demo.pool, demo.taxVault]) {
    await expect(page.locator(`a[href*="testnet.bscscan.com/address/${address}" i]`).first()).toBeVisible();
  }
});

test("links already shared to older runs still open, and point to the current one", async ({ page }) => {
  for (const [run, version, receipts] of [[7, "v1.1.0", 14], [8, "v1.3.0", 14], [13, "v1.4.0", 15]] as const) {
    await page.goto(`/proof?run=${run}&step=returns`);
    const trail = page.locator(".receipt-trail");
    await expect(trail).toContainText(`Run ${run} · ${receipts} receipts`);
    await expect(trail).toContainText(version);
    await trail.getByRole("link", { name: "See Run 22 on the current version" }).click();
    await expect(page).toHaveURL("/proof?run=22&step=returns");
    await expect(trail).toContainText("Run 22 · 14 receipts");
    await expect(trail).toContainText("v1.5.0");
  }
  await page.goto("/proof?run=10&step=dividends");
  const trail = page.locator(".receipt-trail");
  await expect(trail).toContainText("Run 10 · Flap v3.0.0 · 23 receipts");
  await expect(trail.getByRole("link", { name: "CRFIVE on Flap" })).toBeVisible();
  await expect(trail.getByText("Local pass")).toHaveCount(5);
  await trail.getByRole("button", { name: "Check Run 10 on chain" }).click();
  await expect(trail.getByText("23 receipts matched")).toBeVisible({ timeout: 20_000 });
  await trail.getByRole("link", { name: "See Run 23 on the current version" }).click();
  await expect(page).toHaveURL("/proof?run=23&step=dividends");
  for (const [run, result] of [[8, /11 receipts matched · v1.3 settings confirmed/], [13, /12 receipts matched · v1.4 settings confirmed/]] as const) {
    await page.goto(`/proof?run=${run}`);
    await page.getByRole("button", { name: `Check Run ${run} on chain` }).click();
    await expect(page.getByText(result)).toBeVisible({ timeout: 20_000 });
  }
});

test("main pages send visitors only to runs that are still featured", async ({ page }) => {
  const retired = [deployment.cipherraise.livePhase3E2E.run1.launcher, deployment.cipherraise.livePhase3E2E.run2.launcher];
  for (const path of ["/", "/sandbox", "/proof", "/proof?run=22", "/proof?view=presets", "/proof?view=contracts", "/visible", "/create"]) {
    await page.goto(path);
    await expect(page.locator("h1").first()).toBeVisible();
    const links = await page.locator("a[href]").evaluateAll(items => items.map(item => item.getAttribute("href")!));
    for (const address of retired) expect(links.filter(link => link.startsWith(`/raise/${address}`)), path).toEqual([]);
    expect(links.filter(link => /^\/proof\?.*run=(4|7|8|10|13)\b/.test(link)), path).toEqual([]);
  }
});

test("a raise that missed its money minimum keeps its total sealed too", async ({ page }) => {
  await page.goto(`/raise/${current.run17.launcher}`);
  const status = page.getByTestId("raise-status");
  await expect(status).toContainText(`${current.run17.name} (${current.run17.symbol})`, { timeout: 15_000 });
  await expect(status).toContainText("Sealed");
  await expect(page.getByTestId("privacy-cell-total")).toContainText("Locked");
  await expect(page.getByTestId("privacy-floor-inference")).toContainText("stayed sealed");
  await expect(page.getByRole("region", { name: "Refund evidence" }).getByRole("link", { name: /^Refund \d/ })).toHaveCount(3);
  await page.goto("/proof");
  await page.getByRole("button", { name: "What if launch fails?" }).click();
  await page.getByRole("button", { name: "Check Run 17 on chain" }).click();
  await expect(page.getByText(/Zero published in place of the total/)).toBeVisible({ timeout: 20_000 });
});

test("an oversubscribed raise shows what goes back to its contributors", async ({ page }) => {
  await page.goto(`/raise/${current.run16.launcher}`);
  await expect(page.getByTestId("raise-status")).toContainText(`(${current.run16.symbol})`, { timeout: 15_000 });
  await expect(page.getByTestId("raise-excess")).toBeVisible();
  await expect(page.getByTestId("privacy-cell-total")).toContainText("Total raised");
});

test("a raise that missed its minimum crowd shows its total as sealed, with its own receipts", async ({ page }) => {
  await page.goto(`/raise/${crowd.run12.launcher}`);
  const status = page.getByTestId("raise-status");
  await expect(status).toContainText("CipherRaise crowd-miss (EVMIS)", { timeout: 15_000 });
  await expect(status).toContainText("Sealed");
  await expect(status).not.toContainText("Not finalized");
  await expect(page.getByTestId("privacy-cell-total")).toContainText("Locked");
  await expect(page.getByTestId("privacy-cell-total")).not.toContainText("Publicly decryptable");
  await expect(page.getByTestId("privacy-floor-inference")).toContainText("stayed sealed");
  await expect(page.getByRole("region", { name: "Refund evidence" }).getByRole("link", { name: /^Refund \d/ })).toHaveCount(3);
});

test("the payout shortcut from a legacy launch opens the five dividend checks", async ({ page }) => {
  await page.goto("/proof?step=launch");
  await page.getByRole("link", { name: "See five checked payouts in Run 23" }).click();
  await expect(page).toHaveURL("/proof?run=23&step=dividends");
  await expect(page.getByText("Local pass")).toHaveCount(5);
});

test("Run 4 checks live BSC Testnet receipts without a wallet", async ({ page }) => {
  await page.goto("/proof?run=4");
  const trail = page.getByRole("region", { name: "From raise to dividend" });
  await trail.getByRole("button", { name: "Check Run 4 on chain" }).click();
  await expect(trail.getByRole("status").filter({ hasText: "10 receipts matched" })).toBeVisible({ timeout: 20_000 });
  await expect(trail.getByRole("link", { name: /pool 0x/ })).toHaveAttribute("href", /208c9e67b54824fe11ce30f06fb02338346c644e/i);
  await expect(trail.getByRole("button", { name: /Run 4 matched/ })).toBeVisible();
  await trail.getByRole("button", { name: "Check decryption permissions" }).click();
  await expect(trail.locator(".access-sample strong")).toHaveText(["Off", "Allowed", "Off", "Off"], { timeout: 15_000 });
});

test("Run 7 reconciles the recorded budget and separates rounding from claim amounts", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/proof?run=7&step=returns");
  await page.getByRole("button", { name: "Check Run 7 on chain" }).click();
  await expect(page.locator("dl.access-sample dd")).toHaveText([
    "1,875,000,000,000,000", "1,854,374,999,999,998", "20,000,000,000,000", "625,000,000,002",
  ], { timeout: 20_000 });
  await expect(page.getByRole("button", { name: "About rounding" })).toHaveAccessibleDescription(/fictional 25%/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("small pool inference is fictional and the privacy notes download with the site", async ({ page }) => {
  await page.goto("/visible");
  await expect(page.getByText(/The other wallet contributed/)).toBeVisible();
  await page.getByRole("button", { name: "3 wallets" }).click();
  await expect(page.getByText(/500 \+ 700/)).toBeVisible();
  const url = await page.getByRole("link", { name: "Download limits" }).getAttribute("href");
  const response = await page.request.get(url!);
  expect(response.ok()).toBeTruthy();
  expect(await response.text()).toContain("Unwrapping an encrypted balance");
});

test("Run 4 indicates progress, fails over and lets a phone retry without a false match", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("https://bsc-testnet-rpc.publicnode.com/**", async route => {
    await gate;
    await route.abort();
  });
  const primary = "https://bsc-testnet-rpc.publicnode.com";
  const backup = "https://data-seed-prebsc-1-s1.bnbchain.org:8545/**";
  await page.route(backup, route => route.abort());
  await page.goto("/proof?run=4");
  await page.getByRole("button", { name: "Check Run 4 on chain" }).click();
  await expect(page.getByRole("button", { name: "Checking 0 of 10" })).toBeDisabled();
  release();
  await expect(page.getByText(/Could not read all records/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Check decryption permissions" })).toHaveCount(0);
  await page.unroute(backup);
  // The backup uses port 8545, which some networks block. Answer for it with live data from the main node.
  await page.route(backup, async route => {
    const response = await page.request.post(primary, { data: route.request().postDataJSON() });
    await route.fulfill({ response, headers: { ...response.headers(), "access-control-allow-origin": "*" } });
  });
  await page.getByRole("button", { name: "Retry Run 4" }).click();
  await expect(page.getByRole("button", { name: /Run 4 matched/ })).toBeVisible({ timeout: 12_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

for (const width of [320, 1440]) {
  test(`preset simulations and separate launch receipts at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/create");
    const link = page.getByRole("link", { name: "Preset checks" });
    await expect(link).toHaveAttribute("href", "/proof?view=presets");
    await expect(link).toHaveAttribute("target", "_blank");
    await page.goto("/proof");
    await page.getByRole("link", { name: "Preset checks" }).click();
    const checks = page.getByRole("region", { name: "Preset checks" });
    await expect(checks).toContainText("No transactions were sent");
    await expect(checks.locator('a[href*="/block/"]')).toHaveCount(1);
    await expect(checks.locator('a[href*="/tx/"]')).toHaveCount(0);
    await expect(checks.getByRole("rowheader")).toHaveText(["cUSD", "cWBNB", "Micro", "Standard", "Large"]);
    await expect(checks.getByLabel("Passed")).toHaveCount(10);
    await checks.getByText("Reproduce the checks").click();
    await expect(checks).toContainText("test kit");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    for (const run of [23, 22]) {
      await checks.getByRole("link", { name: `Run ${run} testnet receipts` }).click();
      await expect(page).toHaveURL(`/proof?run=${run}&step=launch`);
      await expect(page.getByRole("group", { name: "Recorded milestones" }).getByRole("button", { pressed: true })).toContainText("Launch");
      await expect(page.locator('.receipt-trail a[href*="/tx/"]')).toHaveCount(run === 23 ? 4 : 1);
      await page.goBack();
    }
  });
}

test("source matches and unmatched address links stay separate on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  await page.goto("/proof");
  await page.getByRole("button", { name: /^Show all/ }).click();
  await page.getByRole("button", { name: /Source matches on Sourcify/ }).click();
  const matched = Object.keys(verifiedSources(deployment).contracts).length;
  const unmatched = unmatchedSources(deployment).length;
  const matches = page.getByRole("list", { name: "Sourcify runtime matches" });
  const missing = page.getByRole("list", { name: "Unmatched addresses on BscScan" });
  await expect(matches.locator('a[href^="https://repo.sourcify.dev/97/"]')).toHaveCount(matched);
  await expect(missing.locator('a[href^="https://testnet.bscscan.com/address/"]')).toHaveCount(unmatched);
  const addresses = await matches.or(missing).getByRole("link").evaluateAll(links =>
    links.map(link => link.getAttribute("href")!.split("/").pop()!.toLowerCase()));
  expect(new Set(addresses).size).toBe(matched + unmatched);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

for (const width of [360, 1440]) {
  test(`OpenFour deep links and unavailable checks stay separate from Flap at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const readers: string[] = [];
    page.on("request", request => {
      if (/\/(?:assets\/public-reads-[^/]+\.js|src\/lib\/public-reads\.ts)$/.test(request.url())) {
        readers.push(request.url());
      }
    });
    await page.route("https://bsc-testnet-rpc.publicnode.com/**", route => route.fulfill({
      json: { jsonrpc: "2.0", id: route.request().postDataJSON()?.id, result: "0x38" },
    }));
    await page.goto("/proof?run=7&step=returns");
    const trail = page.getByRole("region", { name: "From raise to returned quote" });
    await expect(trail).toContainText("3 of 14 receipts");
    await expect(trail).toContainText("20 of 1,875");
    await expect(trail.getByRole("button", { name: "What if launch fails?" })).toHaveCount(0);
    expect(readers).toHaveLength(0);
    await trail.getByRole("button", { name: "Check Run 7 on chain" }).click();
    await expect(trail).toContainText("Wrong network");
    expect(readers).toHaveLength(1);
    await expect(trail.getByRole("button", { name: "Check decryption permissions" })).toHaveCount(0);
    await trail.getByRole("button", { name: "Back to raise" }).click();
    for (const [stage, count] of [["Raise", 4], ["Close", 2], ["Unwrap", 1], ["Launch", 1], ["Shares", 3], ["Returns", 3]] as const) {
      await trail.getByRole("group", { name: "Recorded milestones" }).getByRole("button", { name: new RegExp(stage) }).click();
      await expect(trail.locator('a[href*="/tx/0x"]')).toHaveCount(count);
      await expect(page).toHaveURL(`/proof?run=7&step=${stage.toLowerCase()}`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    }
    await trail.getByRole("button", { name: "Flap" }).click();
    await expect(page).toHaveURL("/proof");
    await expect(page.getByText("Wrong network", { exact: false })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Check Run 23 on chain" })).toBeVisible();
  });

  test(`wallet-free receipt trail and cap comparison at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/proof?step=raise");
    const trail = page.getByRole("region", { name: "From raise to dividend" });
    const map = trail.getByRole("group", { name: "Recorded milestones" });
    const stages = map.getByRole("button");
    await expect(stages).toHaveCount(6);
    const positions = await stages.evaluateAll((items) => items.map((item) => item.getBoundingClientRect().toJSON()));
    expect(positions[3].top > positions[2].top).toBe(width === 360);
    expect(positions[5].left < positions[3].left).toBe(width === 360);
    await trail.getByRole("button", { name: "Next: Launch" }).press("Enter");
    await expect(trail.getByRole("button", { name: "Next: Shares" })).toBeFocused();
    for (const [name, count] of [["Raise", 3], ["Launch", 4], ["Shares", 2], ["Trade", 2], ["Vault", 1], ["Dividends", 2]] as const) {
      const stage = map.getByRole("button", { name: new RegExp(`^0\\d\\s*${name}$`) });
      await stage.click();
      await expect(stage).toHaveAttribute("aria-pressed", "true");
      await expect(map.getByRole("button", { pressed: true })).toHaveCount(1);
      await expect(trail).toContainText(`${count} of 14 receipts`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const receipts = trail.locator('a[href*="/tx/0x"]');
      await expect(receipts).toHaveCount(count);
      for (const link of await receipts.all()) {
        const hash = (await link.getAttribute("href"))!.split("/tx/")[1];
        await expect(link).toContainText(`${hash.slice(0, 8)}...${hash.slice(-4)}`);
      }
    }
    await expect(trail).toContainText("Neither wallet checked");
    await trail.getByRole("button", { name: "What if launch fails?" }).click();
    await expect(trail).toContainText("Legacy v1 wrappers have no cancelUnwrap exit");
    await expect(trail).toContainText("balance not checked");
    await expect(trail).toContainText("all three wallets verified");
    await expect(trail).toBeInViewport();
    await trail.getByRole("link", { name: "Try the simulation" }).click();
    const cap = page.getByRole("region", { name: "Did both transfers count?" });
    await expect(cap.getByText("Credit encrypted")).toHaveCount(2);
    await cap.getByRole("button", { name: "Holder view" }).click();
    await expect(cap).toContainText("300 cUSD · Accepted");
    await expect(cap).toContainText("350 cUSD · Returned in full");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
    await cap.getByRole("button", { name: "Public view" }).click();
    await expect(cap).not.toContainText("350 cUSD");
  });
}

test("the evidence ledger labels each claim and separates scope from BscScan receipts", async ({ page }, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/proof");
  const first = page.getByTestId("proof-testnet").locator(".ledger-list > li").filter({ hasText: demo.symbol });
  await first.getByRole("button").press("Enter");
  await expect(first.getByText("Scope")).toBeVisible();
  const receipts = first.getByRole("list", { name: "BscScan receipts" });
  await expect(receipts.getByRole("link")).toHaveCount(5);
  await expect(receipts.getByRole("link", { name: /Wallet B · relayed/ })).toHaveAttribute("href", new RegExp(demo.txHashes["wallet2.dividend"]));
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await first.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    expect(await first.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
    if (width === 390 || width === 1440) {
      await first.screenshot({ path: testInfo.outputPath(`ledger-${width}.png`), animations: "disabled" });
    }
  }
});

test("the proof page separates shown, tested and not-shown claims, and every shown claim links a transaction", async ({
  page,
}) => {
  // Opens every evidence row in turn, so it grows with the ledger. Animations are checked elsewhere.
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));

  await page.goto("/proof");
  await expect(page).toHaveTitle(/Proof \| CipherRaise/);
  await expect(page.getByRole("heading", { name: "Proof", level: 1 })).toBeVisible();

  const shown = page.getByTestId("proof-testnet");
  const tested = page.getByTestId("proof-tests");
  const open = page.getByTestId("proof-open");
  await expect(shown).toBeVisible();
  await expect(shown.getByRole("link")).toHaveCount(0);

  // Every row in the "shown" section carries at least one explorer link to a full transaction hash.
  const shownRows = shown.locator(".ledger-list > li");
  await expect(shownRows).toHaveCount(8);
  await shown.getByRole("button", { name: /^Show all/ }).click();
  const rowCount = await shownRows.count();
  expect(rowCount, "the button shows every counted result").toBe(
    Number(await page.getByRole("tab", { name: "Shown on testnet" }).locator(".num").innerText()),
  );
  for (let i = 0; i < rowCount; i++) {
    const toggle = shownRows.nth(i).getByRole("button");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const links = shownRows.nth(i).locator('a[href*="/tx/0x"], a[href*="repo.sourcify.dev/97/0x"]');
    expect(await links.count(), `row ${i} has no transaction or verification link`).toBeGreaterThan(0);
    const href = await links.first().getAttribute("href");
    expect(href).toMatch(/\/tx\/0x[0-9a-fA-F]{64}$|repo\.sourcify\.dev\/97\/0x[0-9a-fA-F]{40}$/);
  }
  await expect(shown).toContainText("No contribution amount appears");
  await expect(shownRows.filter({ hasText: "abortLaunch" }).getByRole("link")).toHaveCount(2);
  await expect(shownRows.filter({ hasText: "abortStalledClose" }).getByRole("link")).toHaveCount(2);
  await expect(shownRows.filter({ hasText: "OpenFour v1.1 sale and returns" }).getByRole("link")).toHaveCount(4);
  await shownRows.first().getByRole("button").click();
  await expect(shownRows.first().getByRole("link")).toHaveCount(0);

  await page.getByRole("tab", { name: "Tests only" }).click();
  await expect(tested).toBeVisible();
  await expect(tested).toContainText("contracts/test/fork/");
  await page.getByRole("tab", { name: "Not shown yet" }).click();
  await expect(open).toBeVisible();
  await expect(open.locator('a[href*="/tx/"]')).toHaveCount(0);
  await expect(open).not.toContainText("abortStalledClose");
  await expect(open).not.toContainText("abortLaunch");
  await expect(open).not.toContainText("leak-check script is planned");
  await expect(open).toContainText("verified on BscScan");
  expect(errors).toEqual([]);
});

test("the payout diagram leads to receipts and evidence tabs work by keyboard", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/proof");
  const payout = page.getByRole("button", { name: /See dividends. 5 of 5 local payout checks passed/ });
  const check = page.getByRole("button", { name: "Check Run 23 on chain" });
  for (const width of [320, 390, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    const raise = page.locator(".trail-toolbar a");
    await expect(raise).toHaveAccessibleName(width <= 768 ? "Open raise" : "Open Run 23 raise");
    await expect(check).toBeInViewport({ ratio: 1 });
    await expect(payout).toBeInViewport({ ratio: 1 });
    await payout.press("Enter");
    await expect(page.getByRole("button", { name: "06 Dividends" })).toBeFocused();
    await expect(page.getByRole("link", { name: /B · relayed/ })).toBeInViewport();
    await expect(page.getByText("Local pass")).toHaveCount(5);
    await page.getByRole("button", { name: "Back to raise" }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
  }
  await page.getByRole("tab", { name: /Shown on testnet/ }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: /Tests only/ })).toBeFocused();
  await expect(page.getByTestId("proof-tests")).toBeVisible();
});

test("the proof page stays readable on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/proof");
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the visibility page lists who can do what, each row with its source file", async ({ page }) => {
  await page.goto("/visible");
  await page.getByRole("tab", { name: "Who can do what" }).click();
  const trust = page.getByTestId("trust-assumptions");
  await expect(trust).toBeVisible();
  await expect(trust.getByRole("heading", { name: "Who can do what" })).toBeVisible();

  const rows = trust.locator(".ledger-list > li");
  expect(await rows.count()).toBe(9);
  for (const who of [
    "Public observer",
    "Contributor",
    "Raise creator",
    "Named auditor",
    "Zama KMS",
    "Flap Guardian",
    "Web app host",
    "Keeper",
    "Claim relayer",
  ]) {
    const row = rows.filter({ has: page.getByRole("button", { name: who, exact: true }) });
    await row.getByRole("button").click();
    for (const term of ["Can", "Cannot", "Source"]) await expect(row.getByText(term, { exact: true })).toBeVisible();
    await expect(row.locator("code"), `${who} names its source`).toHaveText(/\S/);
  }
  await expect(trust).not.toContainText(/anonymous|untraceable|unlinkable/i);
});

test("a link to a result past the first eight opens that result", async ({ page }) => {
  await page.goto("/proof?row=mainnet-supply");
  const row = page.locator("#proof-mainnet-supply");
  await expect(row).toBeInViewport({ timeout: 20_000 });
  await expect(row).toContainText("800 million of 1 billion tokens");
  await expect(row.getByRole("link")).toHaveCount(3);
  await expect(page.getByRole("button", { name: "Show fewer" })).toBeVisible();
});
