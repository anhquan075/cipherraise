import { expect, test, type Page } from "@playwright/test";
import { verifyProof } from "@semaphore-protocol/proof";
import { decodeAbiParameters, decodeFunctionData, parseAbiParameters, type Hex } from "viem";
import { PORTAL_ABI, PRIVATE_WHITELIST_ABI } from "../src/lib/contracts.ts";
import { FLAP_RAISE_CONFIG } from "../src/lib/create-request.ts";
import { LIST_FACTORY_ADDRESS, WHITELIST_ADDRESS, listLink } from "../src/lib/member-list.ts";
import { listRoot, newMember, toSemaphoreProof, type MembershipProof } from "../src/lib/private-whitelist.ts";
import { LAUNCHER } from "./chain";
import { connect, fits, picture, visit } from "./page";

const members = [newMember(), newMember(), newMember()];
const codes = members.map((member) => member.code);
const root = BigInt(listRoot(codes));
const raise = `/raise/${LAUNCHER}`;
const withList = listLink("", LAUNCHER, codes);
const listed = { priced: false, list: { root, admitted: false } };

const keep = (page: Page, member: { secret: string; code: string }) =>
  page.addInitScript((value) => localStorage.setItem("cipherraise.member", value), JSON.stringify(member));

/** Every call the page tries out before it asks the wallet, as raw data. */
function triedCalls(page: Page) {
  const calls: Hex[] = [];
  page.on("request", (request) => {
    if (request.method() !== "POST") return;
    for (const call of [request.postDataJSON()].flat()) if (call?.method === "eth_call") calls.push(call.params[0].data);
  });
  return calls;
}
const decoded = <T>(calls: Hex[], decode: (data: Hex) => T) => calls.flatMap((data) => { try { return [decode(data)]; } catch { return []; } });

test("a member joins with a proof made in the browser, which names the wallet and not the member", async ({ page }, info) => {
  const calls = triedCalls(page);
  const asked: string[] = [];
  page.on("request", (request) => asked.push(request.url()));
  await keep(page, members[1]);
  await visit(page, withList, listed);
  const list = page.getByTestId("private-list");
  await expect(list).toContainText("You are on this list of 3.", { timeout: 20_000 });
  await expect(page.getByTestId("contribute-steps")).toHaveCount(0);
  await connect(page);
  const join = list.getByRole("button", { name: "Join with this wallet" });
  await expect(join).toBeEnabled();
  await fits(page);
  await picture(page, "join", (file) => info.outputPath(file));
  await join.click();
  // Nothing is mined in these tests: the chain turns the tried join down, after the proof was made.
  await expect(list.getByRole("status").last()).toContainText("Could not join", { timeout: 40_000 });
  const [tried] = decoded(calls, (data) => {
    const { functionName, args } = decodeFunctionData({ abi: PRIVATE_WHITELIST_ABI, data });
    if (functionName !== "join") throw new Error("another call");
    return args;
  });
  const [toRaise, wallet, nullifier, points] = tried;
  expect(toRaise).toBe(LAUNCHER);
  const proof: MembershipProof = { root: String(root), nullifier: String(nullifier), points: points.map(String) };
  expect(await verifyProof(toSemaphoreProof(proof, wallet, { chainId: 97, whitelist: WHITELIST_ADDRESS, raise: LAUNCHER }))).toBe(true);
  // The proving files come from this site. No address the page asked for holds the code, the secret or the list.
  expect(asked.filter((url) => url.includes("semaphore-16")).every((url) => new URL(url).hostname === "127.0.0.1")).toBe(true);
  expect(asked.some((url) => url.includes("#list") || url.includes(members[1].code))).toBe(false);
});

test("a wallet that joined sees the contribution form, and a reload keeps the list", async ({ page }) => {
  await visit(page, withList, { ...listed, list: { root, admitted: true } });
  await expect(page.getByTestId("private-list")).toBeVisible({ timeout: 20_000 });
  await connect(page);
  await expect(page.getByTestId("private-list")).toContainText("This wallet is on the private list.");
  await expect(page.getByTestId("contribute-steps")).toContainText("Contribute with one button");
  expect(await page.evaluate((key) => localStorage.getItem(key), `cipherraise.list:${LAUNCHER}`)).toBe(JSON.stringify(codes));
});

test("after the sale a raise with a private list says that our keeper takes the next step", async ({ page }) => {
  await visit(page, raise, { state: 1, priced: false, list: { root, admitted: true } });
  await expect(page.getByTestId("keeper-note")).toHaveText("Our keeper does this, usually within two minutes. You can also press the button.", { timeout: 20_000 });
  await fits(page);
});

test("somebody without a code, without the list or with another list is told what to do", async ({ page }) => {
  await visit(page, raise, listed);
  const list = page.getByTestId("private-list");
  const box = list.getByRole("textbox", { name: "Member codes" });
  await expect(box).toBeVisible({ timeout: 20_000 });
  await box.fill([newMember().code, newMember().code].join("\n"));
  await expect(list).toContainText("These codes are not the list of this raise.");
  await box.fill(codes.join("\n"));
  await expect(list).toContainText("This browser has no member code.");
  await expect(list.getByRole("button", { name: "Join with this wallet" })).toHaveCount(0);
  await list.locator("input[type=file]").setInputFiles({ name: "member.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(newMember())) });
  await expect(list).toContainText("Your code is not on this list.");
  await list.locator("input[type=file]").setInputFiles({ name: "member.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(members[0])) });
  await expect(list).toContainText("You are on this list of 3.");
});

test("a member makes a code, saves a backup and finds the same code again", async ({ page }, info) => {
  await visit(page, "/member");
  await page.getByRole("button", { name: "Make my code" }).click();
  const code = page.getByTestId("member-code");
  await expect(code).toHaveText(/^\d{60,78}$/);
  const mine = await code.textContent();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save a backup" }).click();
  const saved = JSON.parse(await (await import("node:fs/promises")).readFile(await (await download).path(), "utf8"));
  expect(saved.code).toBe(mine);
  expect(newMember(saved.secret).code).toBe(mine);
  await expect(page.locator("main")).not.toContainText(saved.secret);
  await fits(page);
  await picture(page, "member", (file) => info.outputPath(file));
  await page.reload();
  await expect(code).toHaveText(mine!);
});

test("Create turns the pasted codes into one number and sends only that", async ({ page }, info) => {
  const calls = triedCalls(page);
  await visit(page, "/create");
  const choice = page.getByRole("button", { name: "Private list", exact: true });
  await choice.click();
  await expect(choice).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(/access=list/);
  await expect(page.getByTestId("launch-target-switch")).toContainText(LIST_FACTORY_ADDRESS.slice(0, 6));
  await expect(page.locator("#create-saleDuration")).toHaveValue("86400");
  const box = page.getByRole("textbox", { name: "Member codes" });
  await box.fill(codes[0]);
  await box.blur();
  await expect(page.locator("#create-codes-help")).toContainText("at least two members");
  await box.fill(codes.join("\n"));
  await expect(page.locator("#create-codes-help")).toContainText("3 members");
  // The two special kinds of raise have a factory each.
  await page.getByRole("button", { name: "Hidden limits", exact: true }).click();
  await expect(box).toHaveCount(0);
  await choice.click();
  await expect(page.getByRole("button", { name: "Hidden limits", exact: true })).toHaveAttribute("aria-pressed", "false");
  await expect(box).toHaveValue(codes.join("\n"));
  await page.getByRole("button", { name: "Mine 0x7777 salt" }).click();
  await expect(page.locator("#create-salt")).toHaveValue(/^0x[0-9a-f]{64}$/, { timeout: 60_000 });
  await connect(page);
  await fits(page);
  await picture(page, "create-list", (file) => info.outputPath(file));
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole("button", { name: "Deploy via Flap Portal" }).click();
  await expect(page.getByTestId("create-summary").getByRole("status").last()).toContainText("Failed to create launcher", { timeout: 20_000 });
  const [sent] = decoded(calls, (data) => {
    const { functionName, args } = decodeFunctionData({ abi: PORTAL_ABI, data });
    if (functionName !== "newLauncher") throw new Error("another call");
    return args;
  });
  expect(sent[0]).toBe(LIST_FACTORY_ADDRESS);
  const type = parseAbiParameters("(bytes32 a)")[0];
  const [config] = decodeAbiParameters([{ ...type, components: [...FLAP_RAISE_CONFIG[0].components, { name: "whitelistRoot", type: "uint256" }] }] as const, sent[1]);
  expect(config.whitelistRoot).toBe(root);
});

test("the creator gets a link for members, with the list behind the #", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await visit(page, withList, listed);
  await connect(page);
  const list = page.getByTestId("private-list");
  await expect(list).toBeVisible({ timeout: 20_000 });
  await list.getByRole("button", { name: "Copy member link" }).click();
  await expect(list.getByRole("button", { name: "Copied" })).toBeVisible();
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toBe(new URL(withList, page.url()).href);
});

for (const [path, limit] of [[withList, 255], ["/create?access=list", 150], ["/member", 90]] as const) {
  test(`${path.slice(0, 24)} keeps its visible text short`, async ({ page }) => {
    await visit(page, path, listed);
    await expect(page.locator("main h1, main h2").first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1_500);
    const { words, long } = await page.locator("main").evaluate((main: HTMLElement) => ({
      words: main.innerText.trim().split(/\s+/).length,
      long: [...main.querySelectorAll<HTMLElement>("p, li, dd, td")].filter((el) => !el.querySelector("p, li, dd, div"))
        .map((el) => el.innerText.trim()).filter((text) => text.split(/\s+/).length > 18),
    }));
    expect(long).toEqual([]);
    expect(words).toBeLessThanOrEqual(limit);
  });
}
