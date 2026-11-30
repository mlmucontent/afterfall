import { createServer } from "node:http";
import { networkInterfaces } from "node:os";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.ts";
import { FileStore } from "./store.ts";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "0.0.0.0";
const dataDir = resolve(process.env.DATA_DIR ?? resolve(repoRoot, "data"));
const staticDir = resolve(process.env.STATIC_DIR ?? resolve(repoRoot, "apps/web/dist"));

const store = new FileStore(dataDir);
const handler = createApp({
  store,
  staticDir,
  adminUsers: (process.env.AFTERFALL_ADMINS ?? "").split(",").map((s) => s.trim()).filter(Boolean),
});

createServer((req, res) => void handler(req, res)).listen(port, host, () => {
  console.log(`AFTERFALL server beží: http://localhost:${port}`);
  for (const list of Object.values(networkInterfaces()))
    for (const a of list ?? []) if (a.family === "IPv4" && !a.internal) console.log(`  v sieti: http://${a.address}:${port}`);
  console.log(`  dáta: ${dataDir}`);
});
