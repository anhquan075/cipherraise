import { expect, test, type Page } from "@playwright/test";
import run from "../src/data/flap-run-23.json" with { type: "json" };
import open from "../src/data/open-raise.json" with { type: "json" };

async function priceOf(page: Page, launcher: string) {
  await page.goto(`/raise/${launcher}`);
  await page.getByRole("tab", { name: "Flap launcher card" }).click({ timeout: 20_000 });
  return [page.getByTestId("contributor-price"), page.getByTestId("price-against-pool")];
}

test("a launched raise shows the one price its contributors paid", async ({ page }) => {
  const [price, pool] = await priceOf(page, run.launcher);
  await expect(price).toContainText("5.1429 USD");
  await expect(pool).toContainText("Same as its opening price");
});

test("a raise with a creator share says contributors pay more than the pool", async ({ page }) => {
  const [, pool] = await priceOf(page, "0xB0f59D04E32f921500407c7aFd3eA7f2c370ac63");
  await expect(pool).toContainText("11.11% above its opening price");
});

test("a raise that has not launched shows a range, not a price", async ({ page }) => {
  test.skip(Date.now() / 1000 > open.closesAt, "the open raise has ended");
  const [price] = await priceOf(page, open.launcher);
  await expect(price).toContainText(/ to .* USD/);
});
