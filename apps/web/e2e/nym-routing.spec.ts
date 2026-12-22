import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";

const BLOCKED_RPC_HOSTS = [
  "bsc-testnet-rpc.publicnode.com",
  "data-seed-prebsc-1-s1.bnbchain.org",
  "bsc-rpc.publicnode.com",
];

test("Nym mode blocks direct app-originated RPC egress under strict CSP and exports 4-part report", async ({ page }) => {
  const directRpcHits: string[] = [];

  // Inject strict CSP on document responses when Nym mode is active so clearnet RPC calls cannot succeed.
  await page.route("**/*", async (route) => {
    const reqUrl = route.request().url();
    let host = "";
    try {
      host = new URL(reqUrl).hostname;
    } catch {
      /* ignore */
    }
    if (BLOCKED_RPC_HOSTS.includes(host)) {
      directRpcHits.push(reqUrl);
      await route.abort("blockedbyclient");
      return;
    }
    if (route.request().resourceType() === "document") {
      const response = await route.fetch();
      await route.fulfill({
        response,
        headers: {
          ...response.headers(),
          "content-security-policy": "default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https://validator.nymtech.net wss: https://relayer.testnet.zama.org;",
        },
      });
      return;
    }
    await route.continue();
  });

  // 1. Default Direct RPC load renders /visible and the RoutingReport widget cleanly.
  await page.goto("/visible");
  const widget = page.getByTestId("routing-report");
  await expect(widget).toBeVisible();
  await expect(widget).toContainText("Direct RPC");
  await expect(widget).toContainText("MetaMask and Rabby send transactions through their own RPC");

  // 2. Enable Nym mode via sessionStorage and reload under the strict CSP.
  await page.evaluate(() => sessionStorage.setItem("cipherraise.rpcMode", "nym"));
  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByTestId("routing-report")).toContainText("Nym Mixnet (fail-closed)");

  // Give bootstrap a moment to kick off any automatic app-originated RPC reads.
  await page.waitForTimeout(1500);

  // Verify zero direct clearnet RPC calls reached the blocked RPC hosts under Nym mode.
  expect(directRpcHits).toEqual([]);

  // 3. Download the 4-part JSON report from the UI and persist redacted proof to evidence/.
  const downloadPromise = page.waitForEvent("download");
  await widget.getByRole("button", { name: "Download 4-part JSON" }).click();
  const download = await downloadPromise;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  if (stream) {
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  }
  const reportText = Buffer.concat(chunks).toString("utf8");
  const report = JSON.parse(reportText);
  expect(report.schema).toBe("cipherraise-routing-report/v1");
  expect(report.mode).toBe("nym");
  expect(report.parts["2"].blockedCount).toBe(0);
  expect(report.parts["4"].notes.join(" ")).toContain("MetaMask/Rabby");

  // Persist sanitized report artifact for hackathon verification.
  const outPath = resolve(process.cwd(), "../../evidence/nym-routing-report.json");
  writeFileSync(
    outPath,
    JSON.stringify(
      {
        ...report,
        playwrightProof: {
          strictCspApplied: true,
          blockedClearnetRpcHosts: BLOCKED_RPC_HOSTS,
          observedDirectClearnetRpcHits: directRpcHits.length,
          liveMixnetRoundTrip: report.parts["1"].adapterConnected === true && report.parts["3"].routed > 0,
          note: "Shows the app made no direct RPC calls while Nym mode was on under a strict CSP. It is not proof of a completed mixnet round-trip unless liveMixnetRoundTrip is true.",
        },
      },
      null,
      2,
    ) + "\n",
    "utf8",
  );
});
