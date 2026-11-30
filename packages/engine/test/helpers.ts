import { CATALOG, type Catalog, clone, createSettlement, type Settlement, SCALE, type ResourceId } from "../src/index.ts";

export const T0 = 1_800_000_000; // pevný čas zarovnaný na minútu
export const DAY = 86400;

/** Katalóg pre porovnanie s Excelom: bez rastu a úmrtí populácie (Excel ich nemodeluje). */
export const BASE: Catalog = { ...CATALOG, rules: { ...CATALOG.rules, population: { ...CATALOG.rules.population, enabled: false } } };

/** Frakcia "none" nemá žiadne bonusy – izoluje ekonomický baseline. */
export function newSettlement(cat: Catalog = BASE, faction: string = "none"): Settlement {
  return createSettlement(cat, { id: "s1", ownerId: "u1", name: "Test", faction: faction as any, territory: { x: 32, y: 32 }, now: T0 });
}

/** Vloží hotovú budovu (bez stavby) – na izolované ekonomické testy. */
export function addActive(s: Settlement, type: string, workers: number, x = 0, y = 0) {
  s.seq++;
  s.buildings.push({ id: `b${s.seq}`, type, level: 1, x, y, rotated: false, status: "active", workersTarget: workers, priority: CATALOG.buildings[type]?.defaultPriority ?? "important", paused: false, seq: s.seq });
  return s.buildings[s.buildings.length - 1];
}

export function units(s: Settlement, r: ResourceId) {
  return s.stock[r] / SCALE;
}

export function testCatalog(): Catalog {
  const c = clone(BASE);
  // Pre testy mincovne/bane: dáme im testovaciu cenu, aby sa dali postaviť.
  for (const id of ["gold_mine", "mint"]) {
    c.buildings[id].buildable = true;
    c.buildings[id].levels[0].cost = { wood: 1, stone: 1, iron: 1, coins: 0 };
  }
  return c;
}
