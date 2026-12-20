import { expect, test } from "@playwright/test";

test("Sandbox starts either testnet target without carrying simulated amounts", async ({ page }) => {
  await page.goto("/sandbox");
  await page.getByRole("link", { name: "Create on Four.meme fork" }).click();
  await expect(page.locator("#create-of-minRaise")).toHaveValue("0.002");
  await page.goBack();
  await page.getByRole("link", { name: "Create on Flap" }).click();
  await expect(page.locator("#create-minRaise")).toHaveValue("2000");
  await page.locator("#create-salt").fill(`0x${"ab".repeat(32)}`);
  await page.locator("#create-salt").blur();
  await expect(page.locator("#create-salt-help")).toContainText("Mine a new salt");
  await page.getByRole("button", { name: /cWBNB/ }).click();
  await expect(page.locator("#create-minRaise")).toHaveValue("3.5");
});

// Run 5's launcher: an OpenFour raise on BSC Testnet that finished on our own fork of OpenFour (evidence/testnet-run-5-openfour).
const OPENFOUR_RAISE = "0x42EDA21cC9ecAC7CAe9d1fF5c0F034C48fe38F17";

test("the Create page switches between the Flap and the Four.meme target", async ({ page }) => {
  await page.goto("/create");
  const sw = page.getByTestId("launch-target-switch");
  await expect(sw.getByRole("button", { name: "Flap Portal" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("create-raise-form")).toBeVisible();
  await expect(page.getByTestId("create-openfour-form")).toHaveCount(0);

  await sw.getByRole("button", { name: /Four\.meme/ }).click();
  await expect(page).toHaveURL(/target=fourmeme/);
  await expect(page.getByTestId("create-openfour-form")).toBeVisible();
  await expect(page.getByTestId("create-raise-form")).toHaveCount(0);
  await expect(page.getByTestId("openfour-note")).toContainText("our own fork of OpenFour");
  await expect(page.getByTestId("openfour-note")).toContainText("not on OpenFour");
  // No salt to mine on this target: the token is created later by launch.
  await expect(page.locator("#create-salt")).toHaveCount(0);

  // The same limits apply to the shared fields.
  await page.locator("#create-of-walletCap").fill("0.05");
  await page.locator("#create-of-walletCap").blur();
  await expect(page.getByTestId("create-openfour-form")).toContainText("cannot be above the maximum raise");

  await sw.getByRole("button", { name: "Flap Portal" }).click();
  await expect(page).not.toHaveURL(/target=fourmeme/);
  await expect(page.getByTestId("create-raise-form")).toBeVisible();
});

test("a Four.meme target link opens the OpenFour form directly", async ({ page }) => {
  await page.goto("/create?target=fourmeme");
  await expect(page.getByTestId("create-openfour-form")).toBeVisible();
  await expect(page.getByRole("button", { name: "Deploy on OpenFour fork" }).first()).toBeVisible();
});

test("an OpenFour raise page loads without Flap-only parts", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(`/raise/${OPENFOUR_RAISE}`);
  await expect(page.getByTestId("raise-status")).toContainText("CipherRaise OpenFour", { timeout: 20_000 });
  await expect(page.getByTestId("raise-status")).toContainText("Launched");
  await expect(page.getByTestId("openfour-raise-note")).toContainText("our own fork of OpenFour");
  await expect(page.getByText("Flap launcher card")).toBeHidden();
  await expect(page.getByTestId("vault-panel")).toHaveCount(0);
  await expect(page.getByTestId("raise-status")).not.toContainText("Pool");
  expect(errors).toEqual([]);
});
