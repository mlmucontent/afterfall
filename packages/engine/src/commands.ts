import { type Catalog, type Cost, type Priority, PRIORITIES, RESOURCES, type ResourceId, factionMods, levelDef } from "./catalog.ts";
import { clone, footprint, occupancy, queueSlots, settle, startPendingJobs, storageCapacity, curLevel } from "./sim.ts";
import { type Building, type Job, SCALE, type Settlement } from "./state.ts";

export type Command =
  | { type: "place"; buildingType: string; x: number; y: number; rotated: boolean }
  | { type: "cancel"; jobId: string }
  | { type: "upgrade"; buildingId: string }
  | { type: "move"; buildingId: string; x: number; y: number; rotated: boolean }
  | { type: "setWorkers"; buildingId: string; workers: number }
  | { type: "setPriority"; buildingId: string; priority: Priority }
  | { type: "setPaused"; buildingId: string; paused: boolean }
  | { type: "unlockParcel"; px: number; py: number };

export interface GameError {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export type CommandResult = { ok: true; settlement: Settlement } | { ok: false; error: GameError };

const err = (code: string, message: string, details?: Record<string, unknown>): { ok: false; error: GameError } => ({
  ok: false,
  error: { code, message, details },
});

export const COST_KEYS = ["wood", "stone", "iron", "coins"] as const;

/** Chýbajúce suroviny pre danú cenu (v celých jednotkách). Prázdny objekt = dosť. */
export function missingFor(s: Settlement, c: Cost): Partial<Cost> {
  const miss: Partial<Cost> = {};
  for (const k of COST_KEYS) {
    const have = k === "coins" ? s.coins : s.stock[k];
    const need = c[k] * SCALE;
    if (have < need) miss[k] = Math.ceil((need - have) / SCALE);
  }
  return miss;
}

function pay(s: Settlement, c: Cost) {
  for (const k of COST_KEYS) {
    if (k === "coins") s.coins -= c.coins * SCALE;
    else s.stock[k] -= c[k] * SCALE;
  }
}

export function refundFor(cat: Catalog, j: Job): Cost {
  if (j.startedAt === null) return { ...j.reservedCost };
  const r = cat.rules;
  return {
    wood: Math.floor(j.reservedCost.wood * r.cancelRefundStartedMaterials),
    stone: Math.floor(j.reservedCost.stone * r.cancelRefundStartedMaterials),
    iron: Math.floor(j.reservedCost.iron * r.cancelRefundStartedMaterials),
    coins: Math.floor(j.reservedCost.coins * r.cancelRefundStartedCoins),
  };
}

/** Čas stavby novej budovy s bonusom frakcie. */
export function constructSeconds(cat: Catalog, s: Settlement, type: string): number {
  const l1 = cat.buildings[type].levels[0];
  return Math.ceil((l1.buildSeconds * factionMods(s.faction).constructTimeMult) / cat.rules.worldSpeed / 60) * 60;
}

/** Čas upgradu na daný level (s rýchlosťou sveta). */
export function upgradeSeconds(cat: Catalog, type: string, level: number): number {
  return Math.ceil(levelDef(cat, type, level)!.buildSeconds / cat.rules.worldSpeed / 60) * 60;
}

/** Cena upgradu na daný level s bonusom/malusom frakcie. */
export function upgradeCost(cat: Catalog, s: Settlement, type: string, level: number): Cost {
  const c = levelDef(cat, type, level)!.cost;
  const m = factionMods(s.faction).upgradeCostMult;
  return { wood: Math.ceil(c.wood * m), stone: Math.ceil(c.stone * m), iron: Math.ceil(c.iron * m), coins: Math.ceil(c.coins * m) };
}

/** Cena odomknutia ďalšej parcely (D-18): k-tá parcela navyše = k × základ. */
export function parcelCost(cat: Catalog, s: Settlement): Cost {
  const r = cat.rules;
  const start = (r.startUnlockedParcels.to - r.startUnlockedParcels.from + 1) ** 2;
  const k = Math.max(1, s.unlockedParcels.length - start + 1);
  const b = r.parcelUnlockCost;
  return { wood: b.wood * k, stone: b.stone * k, iron: b.iron * k, coins: b.coins * k };
}

export function canUnlockParcel(cat: Catalog, s: Settlement, px: number, py: number): GameError | null {
  const n = cat.rules.territoryModules / cat.rules.parcelModules;
  if (!Number.isInteger(px) || !Number.isInteger(py) || px < 0 || py < 0 || px >= n || py >= n)
    return { code: "out_of_bounds", message: "Parcela je mimo územia." };
  const set = new Set(s.unlockedParcels);
  if (set.has(`${px},${py}`)) return { code: "already", message: "Parcela je už odomknutá." };
  if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => set.has(`${px + dx},${py + dy}`)))
    return { code: "not_adjacent", message: "Parcela musí susediť s odomknutou parcelou." };
  const miss = missingFor(s, parcelCost(cat, s));
  if (Object.keys(miss).length) return { code: "insufficient", message: costMessage(miss), details: { missing: miss } };
  return null;
}

export interface Rect { x: number; y: number; w: number; h: number }

export function buildingRect(cat: Catalog, b: Building): Rect {
  const f = footprint(cat, b.type, b.level, b.rotated);
  return { x: b.x, y: b.y, w: f.w, h: f.h };
}

function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export interface PlacementCheck {
  ok: boolean;
  code?: "out_of_bounds" | "parcel_locked" | "collision" | "bad_position";
  message?: string;
  blockingBuildingId?: string;
  lockedParcel?: string;
}

/** Overí pôdorys: hranice územia, odomknuté parcely a kolízie (vrátane cieľov presunu). */
export function checkPlacement(cat: Catalog, s: Settlement, rect: Rect, ignoreBuildingId?: string): PlacementCheck {
  const r = cat.rules;
  if (![rect.x, rect.y].every(Number.isInteger)) return { ok: false, code: "bad_position", message: "Neplatná pozícia." };
  if (rect.x < 0 || rect.y < 0 || rect.x + rect.w > r.territoryModules || rect.y + rect.h > r.territoryModules)
    return { ok: false, code: "out_of_bounds", message: "Mimo hraníc územia." };
  const unlocked = new Set(s.unlockedParcels);
  for (let px = Math.floor(rect.x / r.parcelModules); px <= Math.floor((rect.x + rect.w - 1) / r.parcelModules); px++)
    for (let py = Math.floor(rect.y / r.parcelModules); py <= Math.floor((rect.y + rect.h - 1) / r.parcelModules); py++)
      if (!unlocked.has(`${px},${py}`))
        return { ok: false, code: "parcel_locked", message: `Parcela ${px},${py} je zamknutá.`, lockedParcel: `${px},${py}` };
  for (const b of s.buildings) {
    if (b.id === ignoreBuildingId) continue;
    const rects = [buildingRect(cat, b)];
    const mv = s.jobs.find((j) => j.kind === "move" && j.buildingId === b.id);
    if (mv?.moveTo) {
      const f = footprint(cat, b.type, b.level, mv.moveTo.rotated);
      rects.push({ x: mv.moveTo.x, y: mv.moveTo.y, w: f.w, h: f.h });
    }
    const up = s.jobs.find((j) => j.kind === "upgrade" && j.buildingId === b.id);
    if (up) {
      const f = footprint(cat, b.type, up.targetLevel, b.rotated);
      rects.push({ x: b.x, y: b.y, w: f.w, h: f.h });
    }
    if (rects.some((br) => overlaps(br, rect))) {
      const name = cat.buildings[b.type].name;
      return { ok: false, code: "collision", message: `Kolízia s budovou ${name}.`, blockingBuildingId: b.id };
    }
  }
  return { ok: true };
}

export function hasJob(s: Settlement, buildingId: string) {
  return s.jobs.some((j) => j.buildingId === buildingId);
}

function queueCheck(cat: Catalog, s: Settlement): GameError | null {
  if (s.jobs.length >= cat.rules.maxQueueLength)
    return { code: "queue_full", message: `Fronta je plná (max. ${cat.rules.maxQueueLength} položiek).` };
  return null;
}

function costMessage(miss: Partial<Cost>) {
  const names: Record<string, string> = { wood: "drevo", stone: "kameň", iron: "železo", coins: "mince" };
  return "Chýba: " + Object.entries(miss).map(([k, v]) => `${v} ${names[k]}`).join(", ");
}

/** Dostupnosť stavby budovy (pre UI aj server). */
export function canPlaceType(cat: Catalog, s: Settlement, type: string): GameError | null {
  const def = cat.buildings[type];
  if (!def) return { code: "unknown_building", message: "Neznáma budova." };
  if (!def.buildable) return { code: "locked", message: def.lockedReason ?? "Budova nie je dostupná." };
  if (def.maxPerSettlement && s.buildings.filter((b) => b.type === type).length >= def.maxPerSettlement)
    return { code: "limit", message: `Maximálne ${def.maxPerSettlement} na osadu.` };
  const q = queueCheck(cat, s);
  if (q) return q;
  const miss = missingFor(s, def.levels[0].cost);
  if (Object.keys(miss).length) return { code: "insufficient", message: costMessage(miss), details: { missing: miss } };
  return null;
}

export function canUpgrade(cat: Catalog, s: Settlement, b: Building): GameError | null {
  const def = cat.buildings[b.type];
  if (b.status !== "active") return { code: "busy", message: "Budova práve nie je v prevádzke." };
  if (hasJob(s, b.id)) return { code: "busy", message: "Budova už má naplánovanú úlohu." };
  const next = levelDef(cat, b.type, b.level + 1);
  if (!next) {
    if (b.level >= def.levels.length && !def.upgradeLockedReason) return { code: "max_level", message: "Maximálny level." };
    return { code: "locked", message: def.upgradeLockedReason ?? "Maximálny level." };
  }
  const q = queueCheck(cat, s);
  if (q) return q;
  const f = footprint(cat, b.type, b.level + 1, b.rotated);
  const pc = checkPlacement(cat, s, { x: b.x, y: b.y, w: f.w, h: f.h }, b.id);
  if (!pc.ok)
    return { code: pc.code!, message: `Nový pôdorys ${f.w}×${f.h}: ${pc.message}`, details: { blockingBuildingId: pc.blockingBuildingId } };
  const miss = missingFor(s, upgradeCost(cat, s, b.type, b.level + 1));
  if (Object.keys(miss).length) return { code: "insufficient", message: costMessage(miss), details: { missing: miss } };
  return null;
}

export function moveDuration(cat: Catalog, b: Building): number {
  return Math.ceil((curLevel(cat, b).buildSeconds * cat.rules.moveDurationFactor) / cat.rules.worldSpeed);
}

export function canMoveBuilding(cat: Catalog, s: Settlement, b: Building): GameError | null {
  if (b.type === "admin_center") return { code: "locked", message: "Administratívne centrum sa v MVP nepresúva (D-06)." };
  if (b.status !== "active") return { code: "busy", message: "Budova práve nie je v prevádzke." };
  if (hasJob(s, b.id)) return { code: "busy", message: "Budova už má naplánovanú úlohu." };
  const lvl = curLevel(cat, b);
  if (lvl.storage) {
    const capWithout = (storageCapacity(cat, s) - lvl.storage) * SCALE;
    if (occupancy(s) > capWithout)
      return { code: "storage_not_empty", message: "Sklad treba pred presunom vyprázdniť – ostatné sklady zásoby nepojmú." };
  }
  if (lvl.housing) {
    let other = 0;
    for (const x of s.buildings) if (x.id !== b.id && (x.status === "active" || x.status === "upgrading")) other += curLevel(cat, x).housing ?? 0;
    if (s.population > other) return { code: "housing", message: "Obyvatelia by počas presunu nemali kde bývať." };
  }
  const q = queueCheck(cat, s);
  if (q) return q;
  return null;
}

export function canCancel(cat: Catalog, s: Settlement, j: Job): GameError | null {
  const refund = refundFor(cat, j);
  const add = refund.wood + refund.stone + refund.iron;
  // Rušenie upgradu skladu: kapacita ostáva na starom leveli, takže netreba riešiť.
  const cap = storageCapacity(cat, s) * SCALE;
  if (occupancy(s) + add * SCALE > cap)
    return { code: "storage_full", message: "Refund by sa nezmestil do skladu. Najprv uvoľni miesto." };
  return null;
}

function nextId(s: Settlement, prefix: string) {
  s.seq++;
  return `${prefix}${s.seq}`;
}

/**
 * Aplikuje príkaz hráča. Najprv prepočíta stav do `now`, potom validuje a mení kópiu.
 * Pri chybe sa pôvodný stav nemení (atomicita).
 */
export function applyCommand(cat: Catalog, input: Settlement, cmd: Command, now: number): CommandResult {
  const s = settle(cat, clone(input), now);
  const res = applyInner(cat, s, cmd);
  if (!res.ok) return res;
  startPendingJobs(cat, s, s.lastTick);
  s.version++;
  return { ok: true, settlement: s };
}

function findBuilding(s: Settlement, id: string) {
  return s.buildings.find((b) => b.id === id);
}

function applyInner(cat: Catalog, s: Settlement, cmd: Command): CommandResult {
  switch (cmd.type) {
    case "place": {
      const blocked = canPlaceType(cat, s, cmd.buildingType);
      if (blocked) return { ok: false, error: blocked };
      const f = footprint(cat, cmd.buildingType, 1, !!cmd.rotated);
      const pc = checkPlacement(cat, s, { x: cmd.x, y: cmd.y, w: f.w, h: f.h });
      if (!pc.ok) return err(pc.code!, pc.message!, { blockingBuildingId: pc.blockingBuildingId });
      const def = cat.buildings[cmd.buildingType];
      const l1 = def.levels[0];
      pay(s, l1.cost);
      const id = nextId(s, "b");
      s.buildings.push({
        id,
        type: def.id,
        level: 1,
        x: cmd.x,
        y: cmd.y,
        rotated: !!cmd.rotated,
        status: "queued",
        workersTarget: l1.workplaces,
        priority: def.defaultPriority,
        paused: false,
        seq: s.seq,
      });
      s.jobs.push({
        id: nextId(s, "j"),
        kind: "construct",
        buildingId: id,
        targetLevel: 1,
        reservedCost: { ...l1.cost },
        durationSec: constructSeconds(cat, s, def.id),
        startedAt: null,
        completesAt: null,
      });
      return { ok: true, settlement: s };
    }
    case "upgrade": {
      const b = findBuilding(s, cmd.buildingId);
      if (!b) return err("not_found", "Budova neexistuje.");
      const blocked = canUpgrade(cat, s, b);
      if (blocked) return { ok: false, error: blocked };
      const next = levelDef(cat, b.type, b.level + 1)!;
      const c = upgradeCost(cat, s, b.type, b.level + 1);
      pay(s, c);
      s.jobs.push({
        id: nextId(s, "j"),
        kind: "upgrade",
        buildingId: b.id,
        targetLevel: b.level + 1,
        reservedCost: c,
        durationSec: upgradeSeconds(cat, b.type, b.level + 1),
        startedAt: null,
        completesAt: null,
      });
      return { ok: true, settlement: s };
    }
    case "move": {
      const b = findBuilding(s, cmd.buildingId);
      if (!b) return err("not_found", "Budova neexistuje.");
      const blocked = canMoveBuilding(cat, s, b);
      if (blocked) return { ok: false, error: blocked };
      const f = footprint(cat, b.type, b.level, !!cmd.rotated);
      const pc = checkPlacement(cat, s, { x: cmd.x, y: cmd.y, w: f.w, h: f.h }, b.id);
      if (!pc.ok) return err(pc.code!, pc.message!, { blockingBuildingId: pc.blockingBuildingId });
      s.jobs.push({
        id: nextId(s, "j"),
        kind: "move",
        buildingId: b.id,
        targetLevel: b.level,
        reservedCost: { wood: 0, stone: 0, iron: 0, coins: 0 },
        durationSec: moveDuration(cat, b),
        startedAt: null,
        completesAt: null,
        moveTo: { x: cmd.x, y: cmd.y, rotated: !!cmd.rotated },
      });
      return { ok: true, settlement: s };
    }
    case "cancel": {
      const j = s.jobs.find((x) => x.id === cmd.jobId);
      if (!j) return err("not_found", "Úloha neexistuje alebo je už dokončená.");
      const blocked = canCancel(cat, s, j);
      if (blocked) return { ok: false, error: blocked };
      const refund = refundFor(cat, j);
      for (const k of COST_KEYS) {
        if (k === "coins") s.coins += refund.coins * SCALE;
        else s.stock[k] += refund[k] * SCALE;
      }
      const b = findBuilding(s, j.buildingId)!;
      if (j.kind === "construct") s.buildings = s.buildings.filter((x) => x.id !== b.id);
      else b.status = "active";
      s.jobs = s.jobs.filter((x) => x.id !== j.id);
      return { ok: true, settlement: s };
    }
    case "setWorkers": {
      const b = findBuilding(s, cmd.buildingId);
      if (!b) return err("not_found", "Budova neexistuje.");
      const lvl = curLevel(cat, b);
      if (!lvl.workplaces) return err("no_workplaces", "Budova nemá pracovné miesta.");
      const n = Math.floor(cmd.workers);
      if (!Number.isFinite(n) || n < 0 || n > lvl.workplaces)
        return err("bad_value", `Počet pracovníkov musí byť 0 až ${lvl.workplaces}.`);
      b.workersTarget = n;
      return { ok: true, settlement: s };
    }
    case "setPriority": {
      const b = findBuilding(s, cmd.buildingId);
      if (!b) return err("not_found", "Budova neexistuje.");
      if (!PRIORITIES.includes(cmd.priority)) return err("bad_value", "Neplatná priorita.");
      b.priority = cmd.priority;
      return { ok: true, settlement: s };
    }
    case "setPaused": {
      const b = findBuilding(s, cmd.buildingId);
      if (!b) return err("not_found", "Budova neexistuje.");
      if (!curLevel(cat, b).recipe) return err("no_recipe", "Budova nemá výrobu.");
      b.paused = !!cmd.paused;
      return { ok: true, settlement: s };
    }
    case "unlockParcel": {
      const blocked = canUnlockParcel(cat, s, cmd.px, cmd.py);
      if (blocked) return { ok: false, error: blocked };
      pay(s, parcelCost(cat, s));
      s.unlockedParcels.push(`${cmd.px},${cmd.py}`);
      s.events.push({ at: s.lastTick, kind: "parcel_unlocked", text: `Odomknutá parcela ${cmd.px},${cmd.py}.` });
      return { ok: true, settlement: s };
    }
    default:
      return err("unknown_command", "Neznámy príkaz.");
  }
}

export function stockUnits(s: Settlement): Record<ResourceId | "coins", number> {
  const out = {} as Record<ResourceId | "coins", number>;
  for (const r of RESOURCES) out[r] = s.stock[r] / SCALE;
  out.coins = s.coins / SCALE;
  return out;
}

export { queueSlots };
