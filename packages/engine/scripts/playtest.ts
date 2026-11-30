/**
 * Balančný playtest: jednoduchý bot hrá N dní a ukazuje, či je hra hrateľná.
 *
 *   npm run playtest -w @afterfall/engine -- --days 30 --style active --faction humans --speed 1
 *
 * Štýly: active (kontroluje každú hodinu), casual (2× denne), passive (nič nerobí).
 * Bot nemá žiadne výhody – posiela tie isté príkazy ako hráč a dodržiava všetky pravidlá.
 */
import {
  CATALOG,
  type Command,
  type Settlement,
  SCALE,
  applyCommand,
  canUnlockParcel,
  checkPlacement,
  createSettlement,
  dailyAnalysis,
  footprint,
  housingCapacity,
  occupancy,
  settle,
  storageCapacity,
} from "../src/index.ts";

const args = Object.fromEntries(
  process.argv.slice(2).reduce<[string, string][]>((acc, a, i, arr) => (a.startsWith("--") ? [...acc, [a.slice(2), arr[i + 1] ?? ""]] : acc), []),
);
const days = Number(args.days ?? 30);
const style = (args.style ?? "active") as "active" | "casual" | "passive";
const faction = (args.faction ?? "humans") as any;
const speed = Number(args.speed ?? 1);
const cat = { ...CATALOG, rules: { ...CATALOG.rules, worldSpeed: speed } };
const T0 = 1_800_000_000;
const step = style === "active" ? 3600 : 12 * 3600;

let s: Settlement = createSettlement(cat, { id: "pt", ownerId: "bot", name: "Bot", faction, territory: { x: 0, y: 0 }, now: T0 });
let t = T0;
let commands = 0, rejected = 0;

function tryCmd(c: Command): boolean {
  const r = applyCommand(cat, s, c, t);
  if (r.ok) { s = r.settlement; commands++; return true; }
  rejected++;
  return false;
}

function freeSpot(type: string): { x: number; y: number } | null {
  const f = footprint(cat, type, 1, false);
  for (let y = 0; y <= 100 - f.h; y++)
    for (let x = 0; x <= 100 - f.w; x++)
      if (checkPlacement(cat, s, { x, y, w: f.w, h: f.h }).ok) return { x, y };
  return null;
}

function place(type: string): boolean {
  let spot = freeSpot(type);
  if (!spot) {
    // odomkni susednú parcelu
    for (let px = 0; px < 10 && !spot; px++)
      for (let py = 0; py < 10 && !spot; py++)
        if (!canUnlockParcel(cat, s, px, py) && tryCmd({ type: "unlockParcel", px, py })) spot = freeSpot(type);
    if (!spot) return false;
  }
  return tryCmd({ type: "place", buildingType: type, x: spot.x, y: spot.y, rotated: false });
}

const count = (type: string) => s.buildings.filter((b) => b.type === type).length;
const perDay = (r: "food" | "clean_water" | "wood" | "stone" | "iron") => {
  const a = dailyAnalysis(cat, s);
  return ((a.produced[r] ?? 0) - (a.consumed[r] ?? 0)) / SCALE;
};
/** Plánovaná produkcia vrátane rozostavaných budov (aby bot nestaval duplicitne). */
const planned = (type: string) => s.jobs.filter((j) => s.buildings.find((b) => b.id === j.buildingId)?.type === type).length;

function upgradeFirst(type: string): boolean {
  const b = s.buildings.filter((x) => x.type === type && x.status === "active").sort((a, b) => a.level - b.level)[0];
  return !!b && tryCmd({ type: "upgrade", buildingId: b.id });
}

function think() {
  if (style === "passive") return;
  if (s.jobs.length >= 2) return;
  const growthHeadroom = 2;
  // 1) kritická výroba s rezervou na rast
  if (perDay("food") < growthHeadroom && planned("food_farm") === 0) { if (!upgradeFirst("food_farm")) place("food_farm"); return; }
  if (perDay("clean_water") < growthHeadroom && planned("filtration") + planned("well") === 0) {
    const wells = count("well"), filters = count("filtration");
    if (wells <= filters) { if (!upgradeFirst("well")) place("well"); } else place("filtration");
    if (count("well") > 0 && count("filtration") > 0 && wells === filters && filters > 0) upgradeFirst("filtration");
    return;
  }
  // 2) suroviny
  if (count("lumber_camp") === 0) { place("lumber_camp"); return; }
  if (count("quarry") === 0) { place("quarry"); return; }
  if (count("iron_mine") === 0) { place("iron_mine"); return; }
  // 3) sklad
  if (occupancy(s) / SCALE > 0.85 * storageCapacity(cat, s)) { if (!upgradeFirst("warehouse")) place("warehouse"); return; }
  // 4) bývanie, keď je výroba v pluse
  if (housingCapacity(cat, s) - s.population < 2 && perDay("food") >= growthHeadroom && perDay("clean_water") >= growthHeadroom) {
    if (!upgradeFirst("house")) place("house");
    return;
  }
  // 5) ekonomika surovín podľa najslabšej
  const weakest = (["wood", "stone", "iron"] as const).map((r) => [r, s.stock[r] / SCALE] as const).sort((a, b) => a[1] - b[1])[0][0];
  const map = { wood: "lumber_camp", stone: "quarry", iron: "iron_mine" } as const;
  if (!upgradeFirst(map[weakest])) place(map[weakest]);
  // 6) mince
  if (s.population >= 20 && count("gold_mine") === 0) place("gold_mine");
  if (count("gold_mine") > 0 && count("mint") === 0) place("mint");
}

console.log(`Playtest: štýl=${style}, frakcia=${faction}, reálnych dní=${days}, rýchlosť=${speed}×`);
console.log("deň | pop/byt | prišlo/zomrelo | jedlo  voda  | drevo kameň železo | mince | budovy | sklad");
for (let d = 1; d <= days; d++) {
  const end = T0 + d * 86400;
  while (t < end) {
    t = Math.min(end, t + step);
    settle(cat, s, t);
    think();
  }
  if (d <= 3 || d % 3 === 0 || d === days) {
    const u = (r: keyof Settlement["stock"]) => Math.floor(s.stock[r] / SCALE).toString().padStart(5);
    console.log(
      `${String(d).padStart(3)} | ${String(s.population).padStart(3)}/${String(housingCapacity(cat, s)).padEnd(3)} | ${String(s.births).padStart(3)}/${String(s.deaths).padEnd(3)}      | ${u("food")} ${u("clean_water")} | ${u("wood")} ${u("stone")} ${u("iron")}  | ${String(Math.floor(s.coins / SCALE)).padStart(5)} | ${String(s.buildings.length).padStart(6)} | ${Math.round((occupancy(s) / SCALE / storageCapacity(cat, s)) * 100)} %`,
    );
  }
}
const lv = s.buildings.reduce<Record<string, string>>((m, b) => ((m[b.type] = (m[b.type] ? m[b.type] + "," : "") + b.level), m), {});
console.log("\nBudovy (levely):", JSON.stringify(lv));
console.log(`Parcely: ${s.unlockedParcels.length}, príkazy: ${commands} OK / ${rejected} odmietnuté`);
