/**
 * Admin nástroj: deterministická simulácia osady a export dennej bilancie do CSV.
 *
 *   npm run sim -- --scenario A --days 100 --out sim-A.csv
 *   scenáre: A (pasívny casual), B (20 obyvateľov), C (zanedbaná osada)
 */
import { writeFileSync } from "node:fs";
import { CATALOG, RESOURCES, SCALE, applyCommand, createSettlement, occupancy, settle, storageCapacity, type Command, type Settlement } from "../src/index.ts";

const args = Object.fromEntries(
  process.argv.slice(2).reduce<[string, string][]>((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1] ?? ""]] : acc), []),
);
const scenario = (args.scenario ?? "A").toUpperCase();
const days = Number(args.days ?? 100);
const T0 = 1_800_000_000;

let s: Settlement = createSettlement(CATALOG, { id: "sim", ownerId: "sim", name: "Simulácia", faction: "humans", territory: { x: 0, y: 0 }, now: T0 });
const cmds: Command[] = [];
if (scenario === "A" || scenario === "B") {
  cmds.push({ type: "place", buildingType: "food_farm", x: 30, y: 30, rotated: false });
  cmds.push({ type: "place", buildingType: "well", x: 35, y: 30, rotated: false });
  cmds.push({ type: "place", buildingType: "filtration", x: 38, y: 30, rotated: false });
}
if (scenario === "B") {
  s.population = 20;
  cmds.push({ type: "place", buildingType: "well", x: 35, y: 33, rotated: false });
  cmds.push({ type: "place", buildingType: "filtration", x: 30, y: 35, rotated: false });
}
for (const c of cmds) {
  const r = applyCommand(CATALOG, s, c, T0);
  if (!r.ok) throw new Error(r.error.message);
  s = r.settlement;
}
if (scenario === "A") {
  const r = applyCommand(CATALOG, s, { type: "setWorkers", buildingId: s.buildings[3].id, workers: 1 }, T0);
  if (r.ok) s = r.settlement;
}

const head = ["den", "populacia", ...RESOURCES, "mince", "sklad_obsadenie", "sklad_kapacita", "nesplnene_jedlo", "nesplnena_voda"];
const rows = [head.join(";")];
const f = (n: number) => (n / SCALE).toFixed(4).replace(".", ",");
for (let d = 1; d <= days; d++) {
  settle(CATALOG, s, T0 + d * 86400);
  rows.push([d, s.population, ...RESOURCES.map((r) => f(s.stock[r])), f(s.coins), f(occupancy(s)), storageCapacity(CATALOG, s), f(s.unmet.food ?? 0), f(s.unmet.clean_water ?? 0)].join(";"));
}
const out = args.out ?? `sim-${scenario}.csv`;
writeFileSync(out, rows.join("\n") + "\n");
console.log(rows[0]);
for (const d of [1, 7, 14, 30, 60, 100].filter((x) => x <= days)) console.log(rows[d]);
console.log(`\nUložené: ${out}`);
