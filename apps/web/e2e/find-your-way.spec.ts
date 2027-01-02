import { expect, test } from "@playwright/test";
import dividends from "../src/data/flap-run-23.json" with { type: "json" };
import current from "../src/data/current-runs.json" with { type: "json" };
import open from "../src/data/open-raise.json" with { type: "json" };
import { MORE_PAGES } from "../src/lib/navigation";

const nav = "Primary navigation";

test("the More menu works by keyboard and closes on Escape, a click outside and Tab", async ({ page }) => {
  await page.goto("/create");
  const button = page.getByRole("navigation", { name: nav }).getByRole("button", { name: "More pages" });
  const wallet = page.getByRole("navigation", { name: nav }).getByRole("link", { name: "Token wallet" });
  await expect(wallet).toBeHidden();
  await button.press("Enter");
  await expect(button).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(wallet).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(wallet).toBeHidden();
  await expect(button).toBeFocused();
  await button.click();
  await page.locator("main h1").click();
  await expect(wallet).toBeHidden();
  await button.press("Enter");
  const pages = MORE_PAGES.flatMap((group) => group.pages).length;
  for (let i = 0; i <= pages; i++) await page.keyboard.press("Tab");
  await expect(wallet).toBeHidden();
});

test("every page shows where it sits in the menu", async ({ page }) => {
  const primary = page.getByRole("navigation", { name: nav });
  for (const [path, label] of [["/guest", "Try a raise"], ["/raises", "Raises"], [`/raise/${open.launcher}`, "Raises"], ["/sandbox", "How it works"]] as const) {
    await page.goto(path);
    await expect(primary.locator('[aria-current="page"]')).toHaveText(label);
  }
  for (const [path, label] of [["/judges", "Judge checks"], ["/flap/dividends", "Pages for Flap"], ["/openfour-preview", "OpenFour modules"]] as const) {
    await page.goto(path);
    await expect(primary.getByRole("button", { name: "More pages" })).toHaveAttribute("data-current", "true");
    await expect(primary.locator('[aria-current="page"]')).toHaveText(label);
  }
});

test("Raises puts the open raise first, then sorts the rest by how they ended", async ({ page }) => {
  await page.clock.setFixedTime((open.closesAt - 86_400) * 1000);
  // Without the chain the page still lists the recorded raises.
  await page.route("https://bsc-testnet-rpc.publicnode.com/**", (route) => route.abort());
  await page.goto("/raises");
  const section = (name: string) => page.getByRole("region", { name });
  await expect(section("Open now").locator(".hair-row")).toHaveCount(1);
  await expect(section("Open now")).toContainText(open.name);
  await expect(section("Open now").getByRole("link", { name: "Join this raise" })).toHaveAttribute("href", `/raise/${open.launcher}`);
  await expect(section("Refunded, total never opened")).toContainText(current.run17.name);
  await expect(section("Launched")).not.toContainText(current.run17.name);
  await expect(section("Launched")).toContainText(`(${dividends.symbol})`);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
  await page.clock.setFixedTime((open.closesAt + 60) * 1000);
  await page.reload();
  await expect(section("Open now")).toContainText("No raise is open to everyone right now");
  await expect(section("Open now").getByRole("link", { name: "Try a raise" })).toHaveAttribute("href", "/guest");
  await expect(section("Launched")).not.toContainText(open.name);
  await expect(section("Closed, not settled yet")).toContainText(open.name);
});

test("a raise leads back to the list, and /raise without an address opens it", async ({ page }) => {
  await page.goto(`/raise/${open.launcher}`);
  await page.getByRole("link", { name: "All raises" }).click({ timeout: 20_000 });
  await expect(page).toHaveURL("/raises");
  await page.goto("/raise");
  await expect(page).toHaveURL("/raises");
});

test("a wrong address says so and offers a way on", async ({ page }) => {
  await page.goto("/no-such-page");
  await expect(page).toHaveURL("/no-such-page");
  await expect(page.getByRole("heading", { name: "Page not found", level: 1 })).toBeVisible();
  await expect(page).toHaveTitle("Page not found | CipherRaise");
  await page.getByRole("link", { name: "See all raises" }).click();
  await expect(page).toHaveURL("/raises");
});

test("the wallet button opens a menu, and only Disconnect disconnects", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", { value: { writeText: async (text: string) => { document.body.dataset.copied = text; } } });
  });
  await page.goto("/guest");
  await page.getByRole("banner").getByRole("button", { name: "Connect testnet" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Use a temporary wallet" }).click();
  const wallet = page.getByRole("button", { name: /^Wallet 0x/ });
  await wallet.click();
  await expect(wallet).toBeVisible();
  await page.getByRole("button", { name: "Copy address" }).click();
  await expect(page.getByRole("button", { name: "Address copied" })).toBeVisible();
  await expect(page.locator("body")).toHaveAttribute("data-copied", /^0x[0-9a-fA-F]{40}$/);
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(page.getByRole("button", { name: "Disconnect" })).toBeInViewport({ ratio: 1 });
  }
  await page.getByRole("button", { name: "Disconnect" }).click();
  await expect(page.getByRole("banner").getByRole("button", { name: "Connect testnet" })).toBeVisible();
});
