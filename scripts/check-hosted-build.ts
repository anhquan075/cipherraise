import { readdir, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import deployment from "../contracts/deployments/bsc-testnet.json" with { type: "json" };

const dist = fileURLToPath(new URL("../apps/web/dist/", import.meta.url));
const origin = new URL(process.argv[2] ?? "https://cipherraise.vercel.app");
if (origin.protocol !== "https:" && !(origin.protocol === "http:" && origin.hostname === "127.0.0.1")) {
  throw new Error("Use an HTTPS origin or the local preview on 127.0.0.1");
}
if (origin.username || origin.password || origin.pathname !== "/" || origin.search || origin.hash) {
  throw new Error("Provide the public origin only");
}

async function compare(path: string, file: string) {
  const url = new URL(path, origin);
  if (url.origin !== origin.origin) throw new Error("Expected a same-origin asset");
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30_000) });
  if (response.status !== 200) throw new Error(`${path}: HTTP ${response.status}`);
  const local = await readFile(join(dist, file));
  if (!local.equals(Buffer.from(await response.arrayBuffer()))) {
    throw new Error(`${path} differs from the local build. Stop before signing.`);
  }
}

const launcher = deployment.cipherraise.livePhase3E2E.run1.launcher;
const routes = [
  "/", "/create?target=fourmeme", `/raise/${launcher}`, "/wallet", "/visible",
  "/sandbox", "/proof?run=7&step=returns", "/auditor", `/auditor/${launcher}`,
];
for (const route of routes) await compare(route, "index.html");

const files = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter(file => file.isFile())
  .map(file => relative(dist, join(file.parentPath, file.name)))
  .filter(file => file !== "index.html");
if (!files.some(file => file.endsWith(".js"))) throw new Error("Build the app before checking the release");
for (let i = 0; i < files.length; i += 4) {
  await Promise.all(files.slice(i, i + 4).map(file => compare(`/${file.split(sep).map(encodeURIComponent).join("/")}`, file)));
}
console.log(`${routes.length} routes and ${files.length} assets match the local build. Wallet behavior not tested.`);
