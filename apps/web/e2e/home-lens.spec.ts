import { expect, test } from "@playwright/test";

test.describe("landing page: observer and wallet view", () => {
  test("amounts stay redacted until the example wallet decrypts, and the address is public throughout", async ({ page }) => {
    await page.goto("/");
    const lens = page.getByTestId("home-lens");
    await lens.scrollIntoViewIfNeeded();

    await expect(lens).toContainText("Address is public");
    await expect(lens).toContainText("Example data");
    await expect(lens).not.toContainText("1,250");

    await lens.getByRole("button", { name: "Decrypt as this wallet" }).click();
    await expect(lens).toContainText("1,250");
    await expect(lens).toContainText("3,750");
    await expect(lens).not.toContainText(/anonymous/i);

    await lens.getByRole("button", { name: "Seal again" }).click();
    await expect(lens).not.toContainText("1,250");
  });
});
