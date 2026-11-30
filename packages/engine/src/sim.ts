import { type Catalog, type FactionId, type LevelDef, PRIORITIES, RESOURCES, type ResourceId, factionMods, levelDef } from "./catalog.ts";
import { type Building, type GameEvent, type Job, SCALE, type Settlement } from "./state.ts";

const PRIORITY_RANK = Object.fromEntries(PRIORITIES.map((p, i) => [p, i])) as Record<string, number>;

export function clone<T>(v: T): T {
  return structuredClone(v);
}

export function curLevel(cat: Catalog, b: Building): LevelDef {
  const l = levelDef(cat, b.type, b.level);
  if (!l) throw new Error(`Chýba level ${b.level} pre ${b.type}`);
  return l;
}

export function footprint(cat: Catalog, type: string, level: number, rotated: boolean): { w: number; h: number } {
  const l = levelDef(cat, type, level);
  if (!l) throw new Error(`Chýba level ${level} pre ${type}`);
  return rotated ? { w: l.footprint.h, h: l.footprint.w } : { ...l.footprint };
}

/** Budova "funguje" (dáva kapacitu/bývanie/frontu) pri stave active; počas upgradu drží starý level. */
function providesEffects(b: Building): boolean {
  return b.status === "active" || b.status === "upgrading";
}

export function storageCapacity(cat: Catalog, s: Settlement): number {
  let cap = 0;
  for (const b of s.buildings) if (providesEffects(b)) cap += curLevel(cat, b).storage ?? 0;
  return Math.floor(cap * factionMods(s.faction).storageMult);
}

/** Doplní polia, ktoré staršie uložené stavy nemajú. */
export function normalize(s: Settlement): Settlement {
  s.hunger ??= {};
  s.growthProgress ??= 0;
  s.births ??= 0;
  s.deaths ??= 0;
  s.unmet ??= {};
  s.events ??= [];
  return s;
}

/** Interval príchodu ďalšieho obyvateľa v sekundách (D-14). */
export function growthInterval(cat: Catalog, s: Settlement): number {
  const p = cat.rules.population;
  const hours = Math.min(p.growthMaxHours, Math.max(p.growthMinHours, p.growthBaseHours / Math.max(1, s.population)));
  return Math.round(hours * 3600 * factionMods(s.faction).growthIntervalMult);
}

/** Dôvod, prečo populácia práve nerastie (null = rastie). */
export function growthBlocker(cat: Catalog, s: Settlement): string | null {
  const p = cat.rules.population;
  if (!p.enabled) return "Rast populácie je vypnutý.";
  if (s.population >= housingCapacity(cat, s)) return "Chýba voľné bývanie – postav alebo vylepši obytný dom.";
  for (const [r, perDay] of Object.entries(cat.rules.consumptionPerPersonPerDay) as [ResourceId, number][]) {
    const need = (s.population + 1) * perDay * p.growthReserveDays * SCALE;
    if (s.stock[r] < need) return r === "food" ? `Málo jedla – treba zásobu aspoň na ${p.growthReserveDays} dni.` : `Málo čistej vody – treba zásobu aspoň na ${p.growthReserveDays} dni.`;
  }
  return null;
}

export function starvationThreshold(cat: Catalog, s: Settlement, r: ResourceId): number {
  const d = cat.rules.population.starvationDays[r];
  return d === undefined ? Infinity : (d + factionMods(s.faction).starvationExtraDays) * SCALE;
}

export function housingCapacity(cat: Catalog, s: Settlement): number {
  let cap = 0;
  for (const b of s.buildings) if (providesEffects(b)) cap += curLevel(cat, b).housing ?? 0;
  return cap;
}

export function queueSlots(cat: Catalog, s: Settlement): number {
  let slots = 0;
  for (const b of s.buildings) if (providesEffects(b)) slots = Math.max(slots, curLevel(cat, b).buildQueues ?? 0);
  return Math.max(1, slots);
}

export function occupancy(s: Settlement): number {
  let o = 0;
  for (const r of RESOURCES) o += s.stock[r];
  return o;
}

/** Budova môže vyrábať: je dokončená, nepozastavená a má recept. */
export function canProduce(cat: Catalog, b: Building): boolean {
  return b.status === "active" && !b.paused && !!curLevel(cat, b).recipe && curLevel(cat, b).workplaces > 0;
}

/**
 * Automatické prideľovanie pracovníkov podľa priority (econ-v1 §1):
 * Kritická → Dôležitá → Voliteľná, v rámci priority podľa poradia stavby.
 * Počet pracovníkov nikdy neprekročí populáciu; jedna osoba = jedno miesto.
 */
export function allocateWorkers(cat: Catalog, s: Settlement): Record<string, number> {
  const out: Record<string, number> = {};
  let free = s.population;
  const eligible = s.buildings
    .filter((b) => canProduce(cat, b))
    .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.seq - b.seq);
  for (const b of eligible) {
    const want = Math.min(b.workersTarget, curLevel(cat, b).workplaces);
    const n = Math.max(0, Math.min(want, free));
    out[b.id] = n;
    free -= n;
  }
  return out;
}

export type ProductionReason =
  | "producing"
  | "limited_input"
  | "limited_storage"
  | "no_input"
  | "storage_full"
  | "optional_paused_storage"
  | "no_workers"
  | "paused"
  | "not_active"
  | "no_recipe";

export interface StepInfo {
  /** Odpracované pracovník-sekundy v kroku. */
  work: Record<string, number>;
  /** Maximálne možné pracovník-sekundy (podľa pridelených pracovníkov). */
  workMax: Record<string, number>;
  reason: Record<string, ProductionReason>;
  produced: Partial<Record<ResourceId | "coins", number>>;
  consumed: Partial<Record<ResourceId, number>>;
  unmet: Partial<Record<ResourceId, number>>;
  births?: number;
  deaths?: number;
}

function emptyInfo(): StepInfo {
  return { work: {}, workMax: {}, reason: {}, produced: {}, consumed: {}, unmet: {} };
}

function add<K extends string>(m: Partial<Record<K, number>>, k: K, v: number) {
  m[k] = (m[k] ?? 0) + v;
}

/**
 * Jeden ekonomický krok dĺžky dt sekúnd. Mutuje stav.
 * 1) spotreba obyvateľov, 2) výroba podľa priority a reťazca.
 * Výroba overí pracovníkov, vstupy a voľnú kapacitu PRED zápisom (econ-v1 §11).
 */
export function step(cat: Catalog, s: Settlement, dt: number, info: StepInfo = emptyInfo()): StepInfo {
  if (dt <= 0) return info;
  const rules = cat.rules;
  // Herný čas kroku (rýchlosť sveta je celé číslo → výpočty ostávajú v celých číslach).
  const gdt = dt * rules.worldSpeed;

  // 1) Spotreba
  let starving = false;
  for (const [r, perDay] of Object.entries(rules.consumptionPerPersonPerDay) as [ResourceId, number][]) {
    const need = s.population * perDay * gdt;
    const take = Math.min(s.stock[r], need);
    s.stock[r] -= take;
    add(info.consumed, r, take);
    if (need > take) {
      add(info.unmet, r, need - take);
      s.unmet[r] = (s.unmet[r] ?? 0) + (need - take);
      starving = true;
      if (rules.population.enabled) s.hunger[r] = (s.hunger[r] ?? 0) + (need - take);
    } else s.hunger[r] = 0;
  }
  // 1b) Postupné úmrtia pri hlade/smäde (D-15): 1 obyvateľ za každý prah neuspokojenej spotreby.
  if (rules.population.enabled) {
    for (const r of Object.keys(s.hunger) as ResourceId[]) {
      const th = starvationThreshold(cat, s, r);
      while ((s.hunger[r] ?? 0) >= th && s.population > rules.population.minPopulation) {
        s.hunger[r]! -= th;
        s.population--;
        s.deaths++;
        info.deaths = (info.deaths ?? 0) + 1;
      }
      if (s.population <= rules.population.minPopulation) s.hunger[r] = Math.min(s.hunger[r] ?? 0, th - 1);
    }
    // 1c) Rast populácie (D-14)
    if (!starving && growthBlocker(cat, s) === null) {
      s.growthProgress += gdt;
      const iv = growthInterval(cat, s);
      if (s.growthProgress >= iv) {
        s.growthProgress -= iv;
        s.population++;
        s.births++;
        info.births = (info.births ?? 0) + 1;
      }
    } else if (starving) s.growthProgress = 0;
  }

  // 2) Výroba
  const cap = storageCapacity(cat, s) * SCALE;
  let occ = occupancy(s);
  const occStart = occ;
  const alloc = allocateWorkers(cat, s);
  const producers = s.buildings
    .filter((b) => b.status === "active" || b.status === "upgrading" || b.status === "moving")
    .filter((b) => !!curLevel(cat, b).recipe)
    .sort((a, b) => {
      const da = cat.buildings[a.type], db = cat.buildings[b.type];
      return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || da.chainOrder - db.chainOrder || a.seq - b.seq;
    });

  for (const b of producers) {
    const lvl = curLevel(cat, b);
    const recipe = lvl.recipe!;
    if (b.status !== "active") { info.reason[b.id] = "not_active"; continue; }
    if (b.paused) { info.reason[b.id] = "paused"; continue; }
    const workers = alloc[b.id] ?? 0;
    if (workers <= 0) { info.reason[b.id] = "no_workers"; continue; }
    const full = workers * gdt;
    info.workMax[b.id] = (info.workMax[b.id] ?? 0) + full;

    if (b.priority === "optional" && occStart >= rules.storageOptionalPauseRatio * cap) {
      info.reason[b.id] = "optional_paused_storage";
      continue;
    }

    let w = full;
    let reason: ProductionReason = "producing";
    for (const [r, rate] of Object.entries(recipe.inputs) as [ResourceId, number][]) {
      const maxW = Math.floor(s.stock[r] / rate);
      if (maxW < w) { w = maxW; reason = maxW === 0 ? "no_input" : "limited_input"; }
    }
    let netSpace = 0;
    for (const [r, rate] of Object.entries(recipe.outputs) as [string, number][]) if (r !== "coins") netSpace += rate;
    for (const rate of Object.values(recipe.inputs) as number[]) netSpace -= rate;
    if (netSpace > 0) {
      const maxW = Math.max(0, Math.floor((cap - occ) / netSpace));
      if (maxW < w) { w = maxW; reason = maxW === 0 ? "storage_full" : "limited_storage"; }
    }

    if (w > 0) {
      for (const [r, rate] of Object.entries(recipe.inputs) as [ResourceId, number][]) {
        s.stock[r] -= w * rate;
        occ -= w * rate;
        add(info.consumed, r, w * rate);
      }
      for (const [r, rate] of Object.entries(recipe.outputs) as [ResourceId | "coins", number][]) {
        if (r === "coins") s.coins += w * rate;
        else { s.stock[r] += w * rate; occ += w * rate; }
        add(info.produced, r, w * rate);
      }
    }
    info.work[b.id] = (info.work[b.id] ?? 0) + w;
    // Najhorší dôvod v rámci viacerých krokov vyhráva (okrem "producing").
    if (!info.reason[b.id] || info.reason[b.id] === "producing") info.reason[b.id] = reason;
  }
  return info;
}

function pushEvent(s: Settlement, e: GameEvent) {
  s.events.push(e);
  if (s.events.length > 50) s.events.splice(0, s.events.length - 50);
}

/** Spustí čakajúce úlohy, ak je voľná stavebná fronta. */
export function startPendingJobs(cat: Catalog, s: Settlement, t: number) {
  const slots = queueSlots(cat, s);
  let running = s.jobs.filter((j) => j.startedAt !== null).length;
  for (const j of s.jobs) {
    if (running >= slots) break;
    if (j.startedAt !== null) continue;
    j.startedAt = t;
    j.completesAt = t + j.durationSec;
    const b = s.buildings.find((x) => x.id === j.buildingId)!;
    if (j.kind === "construct") b.status = "constructing";
    else if (j.kind === "upgrade") b.status = "upgrading";
    else b.status = "moving";
    running++;
  }
}

function completeJob(cat: Catalog, s: Settlement, j: Job, t: number) {
  const b = s.buildings.find((x) => x.id === j.buildingId)!;
  const def = cat.buildings[b.type];
  if (j.kind === "construct") {
    b.status = "active";
    pushEvent(s, { at: t, kind: "job_completed", text: `Dokončená stavba: ${def.name}`, buildingId: b.id });
  } else if (j.kind === "upgrade") {
    b.level = j.targetLevel;
    b.status = "active";
    b.workersTarget = Math.min(Math.max(b.workersTarget, 0), curLevel(cat, b).workplaces);
    pushEvent(s, { at: t, kind: "job_completed", text: `${def.name} vylepšená na L${b.level}`, buildingId: b.id });
  } else {
    b.x = j.moveTo!.x;
    b.y = j.moveTo!.y;
    b.rotated = j.moveTo!.rotated;
    b.status = "active";
    pushEvent(s, { at: t, kind: "job_completed", text: `${def.name} presunutá`, buildingId: b.id });
  }
  s.jobs = s.jobs.filter((x) => x.id !== j.id);
}

/**
 * Presný prepočet do času `now` (offline aj online). Idempotentný: opakované volanie
 * s rovnakým alebo starším časom nič nezmení. Kroky sú zarovnané na absolútne
 * násobky ticku a delia sa na hranách udalostí (dokončenie stavby), takže výsledok
 * nezávisí od toho, ako často sa prepočet volá, kým nie je aktívne žiadne obmedzenie.
 */
export function settle(cat: Catalog, s: Settlement, now: number, info?: StepInfo): Settlement {
  now = Math.floor(now);
  normalize(s);
  if (now <= s.lastTick) return s;
  const tick = cat.rules.tickSeconds;
  let t = s.lastTick;
  startPendingJobs(cat, s, t);
  while (t < now) {
    let next = Math.min(now, Math.floor(t / tick) * tick + tick);
    for (const j of s.jobs) if (j.completesAt !== null && j.completesAt > t && j.completesAt < next) next = j.completesAt;
    const hadFood = s.stock.food > 0, hadWater = s.stock.clean_water > 0;
    const occBefore = occupancy(s), capBefore = storageCapacity(cat, s) * SCALE;
    const pop0 = s.population;
    step(cat, s, next - t, info);
    t = next;
    if (s.population < pop0) pushEvent(s, { at: t, kind: "death", text: `Obyvateľ zomrel (${s.stock.food === 0 ? "hlad" : "smäd"}). Populácia: ${s.population}.` });
    if (s.population > pop0) pushEvent(s, { at: t, kind: "birth", text: `Do osady prišiel nový obyvateľ. Populácia: ${s.population}.` });
    if (hadFood && s.stock.food === 0) pushEvent(s, { at: t, kind: "deficit_started", text: "Došlo jedlo – obyvatelia hladujú." });
    if (hadWater && s.stock.clean_water === 0) pushEvent(s, { at: t, kind: "deficit_started", text: "Došla čistá voda." });
    if (capBefore > 0 && occBefore < capBefore && occupancy(s) >= capBefore)
      pushEvent(s, { at: t, kind: "storage_full", text: "Sklad je plný – výroba sa pozastavuje." });
    let done = true;
    while (done) {
      done = false;
      const due = s.jobs.find((j) => j.completesAt !== null && j.completesAt <= t);
      if (due) { completeJob(cat, s, due, due.completesAt!); done = true; }
    }
    startPendingJobs(cat, s, t);
  }
  s.lastTick = now;
  return s;
}

function parcelKey(px: number, py: number) {
  return `${px},${py}`;
}

export function createSettlement(
  cat: Catalog,
  opts: { id: string; ownerId: string; name: string; faction: FactionId; territory: { x: number; y: number }; now: number },
): Settlement {
  const r = cat.rules;
  const stock = Object.fromEntries(RESOURCES.map((k) => [k, (r.start.stock[k] ?? 0) * SCALE])) as Record<ResourceId, number>;
  const unlocked: string[] = [];
  for (let px = r.startUnlockedParcels.from; px <= r.startUnlockedParcels.to; px++)
    for (let py = r.startUnlockedParcels.from; py <= r.startUnlockedParcels.to; py++) unlocked.push(parcelKey(px, py));
  const s: Settlement = {
    id: opts.id,
    ownerId: opts.ownerId,
    name: opts.name,
    faction: opts.faction,
    territory: opts.territory,
    createdAt: opts.now,
    lastTick: Math.floor(opts.now),
    population: r.start.population,
    stock,
    coins: r.start.coins * SCALE,
    unlockedParcels: unlocked,
    buildings: [],
    jobs: [],
    unmet: {},
    hunger: {},
    growthProgress: 0,
    births: 0,
    deaths: 0,
    events: [],
    seq: 0,
    version: 1,
  };
  for (const sb of r.start.buildings) {
    s.seq++;
    s.buildings.push({
      id: `b${s.seq}`,
      type: sb.type,
      level: 1,
      x: sb.x,
      y: sb.y,
      rotated: false,
      status: "active",
      workersTarget: 0,
      priority: cat.buildings[sb.type].defaultPriority,
      paused: false,
      seq: s.seq,
    });
  }
  return s;
}

/** Odhad dennej bilancie: suchý beh jedného dňa na kópii stavu (bez dokončovania stavieb). */
export function dailyAnalysis(cat: Catalog, s: Settlement): StepInfo {
  const c = normalize(clone(s));
  c.jobs = [];
  const info = emptyInfo();
  const noPop = { ...cat, rules: { ...cat.rules, population: { ...cat.rules.population, enabled: false } } };
  step(noPop, c, cat.rules.tickSeconds, info);
  const k = 86400 / cat.rules.tickSeconds;
  const scale = (m: Partial<Record<string, number>>) => {
    for (const key of Object.keys(m)) m[key] = (m[key] ?? 0) * k;
  };
  scale(info.produced);
  scale(info.consumed);
  scale(info.unmet);
  scale(info.work);
  scale(info.workMax);
  return info;
}
