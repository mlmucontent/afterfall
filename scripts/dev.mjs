// Spustí server (port 3000) aj Vite klienta (port 5173) naraz. Funguje na Windows aj Linuxe.
import { spawn } from "node:child_process";

const procs = [
  ["server", "npm run dev -w @afterfall/server"],
  ["web", "npm run dev -w @afterfall/web"],
].map(([name, cmd]) => {
  const p = spawn(cmd, { shell: true, stdio: ["ignore", "pipe", "pipe"] });
  const tag = (d) => d.toString().split(/\r?\n/).filter(Boolean).forEach((l) => console.log(`[${name}] ${l}`));
  p.stdout.on("data", tag);
  p.stderr.on("data", tag);
  p.on("exit", (code) => { console.log(`[${name}] skončil (${code})`); procs.forEach((x) => x.kill()); process.exit(code ?? 0); });
  return p;
});
process.on("SIGINT", () => { procs.forEach((p) => p.kill()); process.exit(0); });
console.log("Otvor http://localhost:5173");
