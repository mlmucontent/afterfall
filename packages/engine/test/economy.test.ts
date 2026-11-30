import { describe, expect, it } from "vitest";
import {
  CATALOG,
  applyCommand,
  allocateWorkers,
  clone,
  dailyAnalysis,
  occupancy,
  settle,
  storageCapacity,
  validateCatalog,
  SCALE,
  type Settlement,
  type Command,
} from "../src/index.ts";
import { DAY, T0, addActive, newSettlement, testCatalog, units } from "./helpers.ts";

function run(s: Settlement, cmd: Command, now: number, cat = CATALOG): Settlement {
  const r = applyCommand(cat, s, cmd, now);
  if (!r.ok) throw new Error(`${cmd.type}: ${r.error.message}`);
  return r.settlement;
}

/** Excel "100 dní - základ": jedlo/voda podľa deň → hodnota (referenčný dataset). */
const EXCEL_A: Record<number, { food: number; water: number; storage: number }> = {
  1: { food: 243.0833, water: 243.8542, storage: 1071.9375 },
  7: { food: 267.1, water: 273.9, storage: 1125.9 },
  14: { food: 295.1, water: 308.9, storage: 1188.9 },
  30: { food: 359.1, water: 388.9, storage: 1332.9 },
  60: { food: 479.1, water: 538.9, storage: 1602.9 },
  100: { food: 639.1, water: 738.9, storage: 1962.9 },
};

describe("katalóg", () => {
  it("prejde validátorom schémy", () => {
    expect(validateCatalog(CATALOG)).toEqual([]);
  });
});

describe("Scenár A – pasívny casual (econ-v1 §5)", () => {
  function scenarioA() {
    let s = newSettlement();
    s = run(s, { type: "place", buildingType: "food_farm", x: 30, y: 30, rotated: false }, T0);
    s = run(s, { type: "place", buildingType: "well", x: 35, y: 30, rotated: false }, T0);
    s = run(s, { type: "place", buildingType: "filtration", x: 38, y: 30, rotated: false }, T0);
    s = run(s, { type: "setWorkers", buildingId: s.buildings[3].id, workers: 1 }, T0);
    return s;
  }

  it("zostava stojí presne podľa baseline a fronta trvá 5,5 h", () => {
    const s = scenarioA();
    expect([units(s, "wood"), units(s, "stone"), units(s, "iron"), s.coins / SCALE]).toEqual([220, 170, 75, 47]);
    const last = s.jobs[s.jobs.length - 1];
    settle(CATALOG, s, T0 + 5.5 * 3600 - 1);
    expect(s.jobs.length).toBe(1);
    expect(last.completesAt).toBe(T0 + 5.5 * 3600);
    settle(CATALOG, s, T0 + 5.5 * 3600);
    expect(s.jobs.length).toBe(0);
    expect(s.buildings.every((b) => b.status === "active")).toBe(true);
  });

  it("zhoduje sa s Excelom v tolerancii ±2 jednotky a prežije 100 dní", () => {
    const s = scenarioA();
    for (const day of [1, 7, 14, 30, 60, 100]) {
      settle(CATALOG, s, T0 + day * DAY);
      const ref = EXCEL_A[day];
      expect(Math.abs(units(s, "food") - ref.food)).toBeLessThan(2);
      expect(Math.abs(units(s, "clean_water") - ref.water)).toBeLessThan(2);
      expect(Math.abs(occupancy(s) / SCALE - ref.storage)).toBeLessThan(3);
      expect(occupancy(s)).toBeLessThanOrEqual(storageCapacity(CATALOG, s) * SCALE);
    }
    expect(units(s, "raw_water")).toBeCloseTo(121.25, 4);
    expect(s.unmet.food ?? 0).toBe(0);
    expect(s.unmet.clean_water ?? 0).toBe(0);
  });
});

describe("Scenár B – 20 obyvateľov (econ-v1 doplnenie)", () => {
  it("2 farmári + 2 vodné linky sú udržateľné 100 dní", () => {
    let s = newSettlement();
    s.population = 20;
    s = run(s, { type: "place", buildingType: "food_farm", x: 30, y: 30, rotated: false }, T0);
    s = run(s, { type: "place", buildingType: "well", x: 35, y: 30, rotated: false }, T0);
    s = run(s, { type: "place", buildingType: "filtration", x: 38, y: 30, rotated: false }, T0);
    s = run(s, { type: "place", buildingType: "well", x: 35, y: 33, rotated: false }, T0);
    s = run(s, { type: "place", buildingType: "filtration", x: 30, y: 35, rotated: false }, T0);
    expect([units(s, "wood"), units(s, "stone"), units(s, "iron"), s.coins / SCALE]).toEqual([40, 80, 40, 37]);
    settle(CATALOG, s, T0 + 9 * 3600);
    expect(s.jobs.length).toBe(0);
    const a = dailyAnalysis(CATALOG, s);
    expect((a.produced.food! - a.consumed.food!) / SCALE).toBeCloseTo(4, 6);
    expect((a.produced.clean_water! - a.consumed.clean_water!) / SCALE).toBeCloseTo(6, 6);
    settle(CATALOG, s, T0 + 100 * DAY);
    expect(Math.abs(units(s, "food") - 640)).toBeLessThan(3);
    // Presný model počíta spotrebu aj počas 9 h výstavby → o ~7,9 menej než zaokrúhlených ~840 (D-09).
    expect(Math.abs(units(s, "clean_water") - 840)).toBeLessThan(10);
    expect(Math.abs(occupancy(s) / SCALE - 1760)).toBeLessThan(10);
    expect(s.unmet.food ?? 0).toBe(0);
  });
});

describe("Scenár C – zanedbaná osada", () => {
  it("240 jedla a vody vydrží presne 30 dní, potom deficit 8/deň", () => {
    const s = newSettlement();
    settle(CATALOG, s, T0 + 30 * DAY);
    expect(units(s, "food")).toBe(0);
    expect(units(s, "clean_water")).toBe(0);
    expect(s.unmet.food ?? 0).toBe(0);
    settle(CATALOG, s, T0 + 100 * DAY);
    expect((s.unmet.food ?? 0) / SCALE).toBe(560);
    expect((s.unmet.clean_water ?? 0) / SCALE).toBe(560);
    expect(s.population).toBe(8); // odchod obyvateľov nie je definovaný (Q-01)
  });
});

describe("Kapacita populácie 8/20/50/100/250 (econ-v1 §4)", () => {
  const TABLE = [
    [8, 1, 1, 1, 1, 2, 3, 5],
    [20, 2, 1, 2, 2, 4, 6, 14],
    [50, 5, 3, 4, 4, 8, 13, 37],
    [100, 9, 5, 8, 8, 16, 25, 75],
    [250, 21, 11, 20, 20, 40, 61, 189],
  ];
  for (const [pop, farmers, farms, wells, filters, waterW, crit, free] of TABLE) {
    it(`${pop} obyvateľov: vzorce sedia s Excelom a výroba pokryje spotrebu`, () => {
      const f = Math.ceil(pop / 12);
      const fm = Math.ceil(f / 2);
      const lines = Math.ceil(pop / 13);
      expect([f, fm, lines, lines, 2 * lines, f + 2 * lines, pop - f - 2 * lines]).toEqual([farmers, farms, wells, filters, waterW, crit, free]);

      const s = newSettlement();
      s.population = pop;
      let left = f;
      for (let i = 0; i < fm; i++) { const n = Math.min(2, left); addActive(s, "food_farm", n); left -= n; }
      for (let i = 0; i < lines; i++) { addActive(s, "well", 1); addActive(s, "filtration", 1); }
      const alloc = allocateWorkers(CATALOG, s);
      const used = Object.values(alloc).reduce((a, b) => a + b, 0);
      expect(used).toBe(crit);
      expect(pop - used).toBe(free);
      const food0 = s.stock.food, water0 = s.stock.clean_water;
      settle(CATALOG, s, T0 + 7 * DAY);
      expect(s.stock.food).toBeGreaterThanOrEqual(food0);
      expect(s.stock.clean_water).toBeGreaterThanOrEqual(water0);
      expect(s.unmet.food ?? 0).toBe(0);
    });
  }
});

describe("hraničné stavy výroby", () => {
  it("plný sklad: výroba sa zastaví pred prekročením kapacity, nič sa nestratí", () => {
    const s = newSettlement();
    s.population = 2;
    s.stock.food = 0;
    s.stock.clean_water = 0;
    addActive(s, "lumber_camp", 2);
    const cap = storageCapacity(CATALOG, s) * SCALE;
    s.stock.stone += cap - occupancy(s) - 5 * SCALE; // zostáva 5 voľných miest
    const wood0 = s.stock.wood;
    const info = { work: {}, workMax: {}, reason: {}, produced: {}, consumed: {}, unmet: {} } as any;
    settle(CATALOG, s, T0 + 2 * DAY, info);
    expect(occupancy(s)).toBe(cap);
    expect(s.stock.wood - wood0).toBe(5 * SCALE);
    expect(info.produced.wood).toBe(5 * SCALE);
    expect(info.reason[s.buildings[3].id]).toBe("storage_full");
  });

  it("pri ≥95 % sa pozastaví Voliteľná výroba, Kritická beží", () => {
    const s = newSettlement();
    s.population = 3;
    const lumber = addActive(s, "lumber_camp", 2);
    lumber.priority = "optional";
    const farm = addActive(s, "food_farm", 1);
    s.stock.stone += Math.floor(0.96 * storageCapacity(CATALOG, s) * SCALE) - occupancy(s);
    const wood0 = s.stock.wood, food0 = s.stock.food;
    settle(CATALOG, s, T0 + DAY);
    expect(s.stock.wood).toBe(wood0);
    expect(s.stock.food).toBeGreaterThan(food0);
    void farm;
  });

  it("nulové vstupy: filtrácia bez surovej vody nevyrába", () => {
    const s = newSettlement();
    s.stock.raw_water = 0;
    const f = addActive(s, "filtration", 1);
    const info = { work: {}, workMax: {}, reason: {}, produced: {}, consumed: {}, unmet: {} } as any;
    settle(CATALOG, s, T0 + DAY, info);
    expect(info.produced.clean_water ?? 0).toBe(0);
    expect(info.reason[f.id]).toBe("no_input");
  });

  it("filtrácia sa zastaví, keď dôjde surová voda (bez studne)", () => {
    const s = newSettlement();
    addActive(s, "filtration", 1);
    settle(CATALOG, s, T0 + 10 * DAY);
    expect(units(s, "raw_water")).toBe(0);
    // 120 surovej → 104 čistej, ďalej nič
    expect(units(s, "clean_water")).toBeCloseTo(240 + 104 - 80, 6);
  });

  it("nulový počet pracovníkov: žiadna výroba", () => {
    const s = newSettlement();
    const farm = addActive(s, "food_farm", 0);
    const info = { work: {}, workMax: {}, reason: {}, produced: {}, consumed: {}, unmet: {} } as any;
    settle(CATALOG, s, T0 + DAY, info);
    expect(info.produced.food ?? 0).toBe(0);
    expect(info.reason[farm.id]).toBe("no_workers");
  });

  it("pracovníci nikdy neprekročia populáciu; Kritická má prednosť", () => {
    const s = newSettlement();
    s.population = 3;
    const lumber = addActive(s, "lumber_camp", 2);
    const farm = addActive(s, "food_farm", 2);
    const well = addActive(s, "well", 1);
    const a = allocateWorkers(CATALOG, s);
    expect(a[farm.id]).toBe(2);
    expect(a[well.id]).toBe(1);
    expect(a[lumber.id]).toBe(0);
  });

  it("mincovňa bez rudy nevyrobí žiadnu mincu; s baňou 1 minca/deň", () => {
    const cat = testCatalog();
    const s = newSettlement(cat);
    addActive(s, "mint", 1);
    const c0 = s.coins;
    settle(cat, s, T0 + 3 * DAY);
    expect(s.coins).toBe(c0);
    addActive(s, "gold_mine", 5);
    settle(cat, s, T0 + 13 * DAY);
    // ruda 10/deň → presne 1 minca/deň, ruda sa nehromadí
    expect((s.coins - c0) / SCALE).toBeCloseTo(10, 6);
    expect(s.stock.gold_ore).toBe(0);
  });
});

describe("čas, offline a idempotencia", () => {
  it("offline 7 dní naraz = rovnaký výsledok ako prepočet po hodinách", () => {
    let a = newSettlement();
    a = run(a, { type: "place", buildingType: "food_farm", x: 30, y: 30, rotated: false }, T0);
    a = run(a, { type: "place", buildingType: "well", x: 35, y: 30, rotated: false }, T0 + 17);
    a = run(a, { type: "place", buildingType: "filtration", x: 38, y: 30, rotated: false }, T0 + 95);
    const b = clone(a);
    settle(CATALOG, a, T0 + 7 * DAY);
    for (let t = T0 + 3600 + 13; t < T0 + 7 * DAY; t += 3600 + 13) settle(CATALOG, b, t);
    settle(CATALOG, b, T0 + 7 * DAY);
    expect(b.stock).toEqual(a.stock);
    expect(b.buildings).toEqual(a.buildings);
  });

  it("opakovaný tick s rovnakým časom nič nemení", () => {
    const s = newSettlement();
    addActive(s, "food_farm", 1);
    settle(CATALOG, s, T0 + 5 * DAY + 7);
    const snap = clone(s);
    settle(CATALOG, s, T0 + 5 * DAY + 7);
    settle(CATALOG, s, T0 + 2 * DAY); // starší čas
    expect(s).toEqual(snap);
  });

  it("zásoby sú celé čísla iba pri zobrazení; interná presnosť je 1/86400", () => {
    const s = newSettlement();
    addActive(s, "food_farm", 1);
    settle(CATALOG, s, T0 + 1); // 1 sekunda
    expect(Number.isInteger(s.stock.food)).toBe(true);
    expect(s.stock.food).toBe(240 * SCALE + 12 - 8);
  });
});
