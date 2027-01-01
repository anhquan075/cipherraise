import { expect, test } from "@playwright/test";
import { OPENFOUR_MODULES } from "../src/lib/openfour";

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
  await expect(page.getByTestId("openfour-note")).toContainText("Our own fork of OpenFour, not production");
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

// Run 22's launcher, which launched with our two modules (evidence/testnet-run-22-openfour-modules).
const MODULES_RAISE = "0x57751e95140Bd704Fed533749469aE27bCAeFc94";

test("a creator can pick our two OpenFour modules, and the form says what they do", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/create?target=fourmeme");
  const form = page.getByTestId("create-openfour-form");
  const settings = form.getByRole("group", { name: "Token settings" });
  const standard = settings.getByRole("button", { name: "Bonding V1" });
  const ours = settings.getByRole("button", { name: /Our modules/ });
  await expect(standard).toHaveAttribute("aria-pressed", "true");
  await expect(form).toContainText("Preset 1778027615722");

  await ours.click();
  await expect(ours).toHaveAttribute("aria-pressed", "true");
  await expect(standard).toHaveAttribute("aria-pressed", "false");
  await expect(form).toContainText("Preset 20261222");
  await expect(form).not.toContainText("Preset 1778027615722");
  await expect(form).toContainText("Set from the raise’s own address");
  for (const [name, address] of OPENFOUR_MODULES) {
    await expect(form).toContainText(name);
    await expect(form.locator(`a[href$="${address}"]`)).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  await page.getByRole("button", { name: "About token settings" }).click();
  await expect(page.getByRole("tooltip")).toContainText("Four.meme has not reviewed them");
});

test("the raise page names our modules on a raise that used them, and only there", async ({ page }) => {
  await page.goto(`/raise/${MODULES_RAISE}`);
  await expect(page.getByTestId("openfour-raise-note")).toContainText("Our two modules", { timeout: 20_000 });
  await page.goto(`/raise/${OPENFOUR_RAISE}`);
  await expect(page.getByTestId("openfour-raise-note")).toContainText("our own fork of OpenFour", { timeout: 20_000 });
  await expect(page.getByTestId("openfour-raise-note")).not.toContainText("Our two modules");
});
