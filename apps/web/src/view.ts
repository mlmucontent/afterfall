import {
  CATALOG,
  type ProductionReason,
  RESOURCES,
  type ResourceId,
  SCALE,
  type Settlement,
  allocateWorkers,
  curLevel,
  dailyAnalysis,
  growthBlocker,
  growthInterval,
  starvationThreshold,
  housingCapacity,
  occupancy,
  queueSlots,
  storageCapacity,
} from "@afterfall/engine";

export const cat = CATALOG;

export const REASON_TEXT: Record<ProductionReason, string> = {
  producing: "Vyrába",
  limited_input: "Obmedzené – nedostatok vstupu",
  limited_storage: "Obmedzené – sklad je takmer plný",
  no_input: "Stojí – chýba vstup",
  storage_full: "Stojí – plný sklad",
  optional_paused_storage: "Pozastavené – sklad ≥ 95 % (Voliteľná priorita)",
  no_workers: "Stojí – žiadni voľní pracovníci",
  paused: "Pozastavené hráčom",
  not_active: "Mimo prevádzky",
  no_recipe: "",
};

export type Tone = "ok" | "warn" | "bad" | "idle";
export const REASON_TONE: Record<ProductionReason, Tone> = {
  producing: "ok",
  limited_input: "warn",
  limited_storage: "warn",
  no_input: "bad",
  storage_full: "bad",
  optional_paused_storage: "warn",
  no_workers: "bad",
  paused: "idle",
  not_active: "idle",
  no_recipe: "idle",
};

export interface Alert {
  level: "critical" | "important" | "info";
  text: string;
  buildingId?: string;
  action?: "build" | "economy";
}

export interface View {
  stock: Record<ResourceId | "coins", number>;
  cap: number;
  occ: number;
  occRatio: number;
  housing: number;
  population: number;
  workersUsed: number;
  workersFree: number;
  alloc: Record<string, number>;
  net: Record<ResourceId | "coins", number>;
  produced: Record<string, number>;
  consumed: Record<string, number>;
  reason: Record<string, ProductionReason>;
  rateByBuilding: Record<string, number>;
  slots: number;
  alerts: Alert[];
  foodDays: number;
  waterDays: number;
  growthBlock: string | null;
  nextArrivalSec: number | null;
  /** Odhad, o koľko sekúnd zomrie ďalší obyvateľ (null = nikto nehladuje). */
  nextDeathSec: number | null;
}

export function computeView(s: Settlement): View {
  const a = dailyAnalysis(cat, s);
  const alloc = allocateWorkers(cat, s);
  const stock = {} as Record<ResourceId | "coins", number>;
  const net = {} as Record<ResourceId | "coins", number>;
  for (const r of RESOURCES) {
    stock[r] = s.stock[r] / SCALE;
    net[r] = ((a.produced[r] ?? 0) - (a.consumed[r] ?? 0)) / SCALE;
  }
  stock.coins = s.coins / SCALE;
  net.coins = (a.produced.coins ?? 0) / SCALE;
  const cap = storageCapacity(cat, s);
  const occ = occupancy(s) / SCALE;
  const workersUsed = Object.values(alloc).reduce((x, y) => x + y, 0);
  const speed = cat.rules.worldSpeed;
  /** Spotreba za reálny deň (pri rýchlosti sveta k je k-násobná). */
  const cons = (r: ResourceId) => s.population * (cat.rules.consumptionPerPersonPerDay[r] ?? 0) * speed;
  const rateByBuilding: Record<string, number> = {};
  for (const [id, w] of Object.entries(a.work)) rateByBuilding[id] = a.workMax[id] ? w / a.workMax[id] : 0;

  const alerts: Alert[] = [];
  const occRatio = cap ? occ / cap : 1;
  const foodDays = cons("food") ? stock.food / cons("food") : Infinity;
  const waterDays = cons("clean_water") ? stock.clean_water / cons("clean_water") : Infinity;
  if (stock.food < 1 && cons("food")) alerts.push({ level: "critical", text: "Došlo jedlo – obyvatelia hladujú.", action: "build" });
  else if (net.food < 0 && foodDays < 7) alerts.push({ level: "critical", text: `Jedlo vydrží ${foodDays.toFixed(1)} dňa. Postav farmu.`, action: "build" });
  if (stock.clean_water < 1 && cons("clean_water")) alerts.push({ level: "critical", text: "Došla čistá voda.", action: "build" });
  else if (net.clean_water < 0 && waterDays < 7) alerts.push({ level: "critical", text: `Čistá voda vydrží ${waterDays.toFixed(1)} dňa. Postav studňu a filtráciu.`, action: "build" });
  if (occRatio >= 1) alerts.push({ level: "critical", text: "Sklad je plný – výroba stojí. Rozšír sklad alebo pozastav výrobu.", action: "economy" });
  else if (occRatio >= cat.rules.storageOptionalPauseRatio) alerts.push({ level: "important", text: `Sklad ${Math.round(occRatio * 100)} % – Voliteľná výroba je pozastavená.`, action: "economy" });
  else if (occRatio >= cat.rules.storageWarnRatio) alerts.push({ level: "important", text: `Sklad je zaplnený na ${Math.round(occRatio * 100)} %.`, action: "economy" });
  for (const b of s.buildings) {
    const rs = a.reason[b.id];
    if (!rs || rs === "producing" || rs === "paused" || rs === "not_active") continue;
    const def = cat.buildings[b.type];
    alerts.push({ level: b.priority === "critical" ? "critical" : "important", text: `${def.name}: ${REASON_TEXT[rs]}`, buildingId: b.id });
  }
  let nextDeathSec: number | null = null;
  for (const r of ["food", "clean_water"] as ResourceId[]) {
    const deficitPerDay = cons(r) - (a.produced[r] ?? 0) / SCALE; // za reálny deň
    if (s.stock[r] > 0 || deficitPerDay <= 0) continue;
    const th = starvationThreshold(cat, s, r);
    const left = (th - (s.hunger?.[r] ?? 0)) / SCALE; // človekodni (herné)
    const sec = ((left * speed) / deficitPerDay) * 86400 / speed;
    nextDeathSec = nextDeathSec === null ? sec : Math.min(nextDeathSec, sec);
  }
  if (nextDeathSec !== null && s.population > cat.rules.population.minPopulation)
    alerts.unshift({ level: "critical", text: `Ľudia umierajú! Ďalší obyvateľ zomrie o ${fmtDuration(nextDeathSec)}.`, action: "build" });
  if (s.jobs.length === 0) alerts.push({ level: "info", text: "Stavebná fronta je voľná.", action: "build" });

  return {
    stock,
    cap,
    occ,
    occRatio,
    housing: housingCapacity(cat, s),
    population: s.population,
    workersUsed,
    workersFree: s.population - workersUsed,
    alloc,
    net,
    produced: a.produced as Record<string, number>,
    consumed: a.consumed as Record<string, number>,
    reason: a.reason,
    rateByBuilding,
    slots: queueSlots(cat, s),
    alerts,
    foodDays,
    waterDays,
    growthBlock: growthBlocker(cat, s),
    nextArrivalSec: growthBlocker(cat, s) ? null : (growthInterval(cat, s) - (s.growthProgress ?? 0)) / speed,
    nextDeathSec,
  };
}

/** Odporúčaný ďalší krok (nie povinná kampaň – gdd-v1 §15.4). */
export function nextStep(s: Settlement): string | null {
  const has = (t: string) => s.buildings.some((b) => b.type === t);
  if (!has("food_farm")) return "Postav potravinovú farmu – zásoba jedla vydrží 30 dní.";
  if (!has("well")) return "Postav studňu – je zdrojom surovej vody.";
  if (!has("filtration")) return "Postav filtračnú stanicu – mení surovú vodu na pitnú.";
  if (!has("lumber_camp")) return "Drevorubačský tábor zabezpečí drevo na ďalšie stavby.";
  if (!has("quarry")) return "Kameňolom zabezpečí kameň.";
  if (!has("iron_mine")) return "Železná baňa zabezpečí železo.";
  return null;
}

export function fmt(n: number, digits = 0) {
  if (!Number.isFinite(n)) return "∞";
  return n.toLocaleString("sk-SK", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}
export function fmtInt(n: number) {
  return Math.floor(n + 1e-9).toLocaleString("sk-SK");
}
export function fmtSigned(n: number, digits = 1) {
  const v = Math.abs(n) < 1e-9 ? 0 : n;
  return (v > 0 ? "+" : "") + fmt(v, digits);
}
export function fmtDuration(sec: number) {
  sec = Math.max(0, Math.ceil(sec));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (d) return `${d} d ${h} h`;
  if (h) return `${h} h ${m} min`;
  if (m) return `${m} min ${s} s`;
  return `${s} s`;
}

export function buildingWorkplaces(b: Settlement["buildings"][number]) {
  return curLevel(cat, b).workplaces;
}
