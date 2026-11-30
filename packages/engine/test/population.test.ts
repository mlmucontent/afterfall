import { describe, expect, it } from "vitest";
import { CATALOG, SCALE, applyCommand, growthBlocker, growthInterval, parcelCost, settle, storageCapacity, type Command, type Settlement } from "../src/index.ts";
import { DAY, T0, addActive, newSettlement } from "./helpers.ts";

const H = 3600;
function ok(s: Settlement, cmd: Command, now = T0): Settlement {
  const r = applyCommand(CATALOG, s, cmd, now);
  if (!r.ok) throw new Error(`${cmd.type}: ${r.error.message}`);
  return r.settlement;
}

describe("rast populácie (D-14)", () => {
  it("osada rastie do kapacity bývania, keď má zásoby", () => {
    const s = newSettlement(CATALOG);
    expect(growthInterval(CATALOG, s)).toBe(4 * H); // 32 h / 8
    settle(CATALOG, s, T0 + 4 * H);
    expect(s.population).toBe(9);
    settle(CATALOG, s, T0 + 2 * DAY);
    expect(s.population).toBe(10); // dom L1 = 10 miest
    expect(growthBlocker(CATALOG, s)).toContain("bývanie");
  });

  it("väčší level domu = viac obyvateľov", () => {
    let s = newSettlement(CATALOG);
    s = ok(s, { type: "upgrade", buildingId: "b2" });
    settle(CATALOG, s, T0 + 3 * DAY);
    expect(s.population).toBe(20);
  });

  it("nerastie, ak zásoby nevydržia 3 dni aj pre nového obyvateľa", () => {
    const s = newSettlement(CATALOG);
    s.stock.food = 20 * SCALE; // < 9 × 3
    settle(CATALOG, s, T0 + DAY);
    expect(s.population).toBe(8);
    expect(growthBlocker(CATALOG, s)).toContain("jedla");
  });
});

describe("hlad a smäd – postupné úmrtia (D-15)", () => {
  it("bez jedla umierajú postupne, nie naraz, a zakladatelia prežijú", () => {
    const s = newSettlement(CATALOG);
    s.stock.food = 0;
    // 8 obyvateľov × 1 jedlo/deň, prah 3 človekodni → prvá smrť po 9 h
    settle(CATALOG, s, T0 + 9 * H - 60);
    expect(s.population).toBe(8);
    settle(CATALOG, s, T0 + 9 * H);
    expect(s.population).toBe(7);
    settle(CATALOG, s, T0 + 9 * H + 10.5 * H); // 3 / 7 dňa ≈ 10,3 h
    expect(s.population).toBe(6);
    settle(CATALOG, s, T0 + 60 * DAY);
    expect(s.population).toBe(CATALOG.rules.population.minPopulation);
    expect(s.deaths).toBe(6);
    expect(s.events.some((e) => e.kind === "death")).toBe(true);
  });

  it("čiastočný nedostatok zabíja pomalšie (podľa veľkosti deficitu)", () => {
    const s = newSettlement(CATALOG);
    s.stock.food = 0;
    addActive(s, "food_farm", 1, 30, 30); // 12 jedla > 8 spotreby → žiadny deficit
    settle(CATALOG, s, T0 + 5 * DAY);
    expect(s.deaths).toBe(0);
  });

  it("mutanti vydržia hlad o 2 dni dlhšie", () => {
    const a = newSettlement(CATALOG, "humans");
    const m = newSettlement(CATALOG, "mutants");
    a.stock.food = 0;
    m.stock.food = 0;
    settle(CATALOG, a, T0 + 14 * H);
    settle(CATALOG, m, T0 + 14 * H);
    expect(a.population).toBe(7);
    expect(m.population).toBe(8); // prah 5 človekodní → až po 15 h
  });

  it("dlh hladu sa po obnovení zásob vynuluje", () => {
    const s = newSettlement(CATALOG);
    s.stock.food = 0;
    settle(CATALOG, s, T0 + 6 * H);
    expect(s.hunger.food).toBeGreaterThan(0);
    s.stock.food = 100 * SCALE;
    settle(CATALOG, s, T0 + 7 * H);
    expect(s.hunger.food).toBe(0);
  });
});

describe("parcely (D-18)", () => {
  it("odomkne susednú parcelu za rastúcu cenu", () => {
    let s = newSettlement(CATALOG);
    expect(parcelCost(CATALOG, s)).toEqual({ wood: 150, stone: 100, iron: 0, coins: 20 });
    s = ok(s, { type: "unlockParcel", px: 6, py: 4 });
    expect(s.unlockedParcels).toContain("6,4");
    expect(s.coins / SCALE).toBe(40);
    expect(parcelCost(CATALOG, s).coins).toBe(40);
    const r = applyCommand(CATALOG, s, { type: "unlockParcel", px: 8, py: 4 }, T0);
    expect(r.ok || r.error.code).toBe("not_adjacent");
  });
});

describe("frakcie (D-17)", () => {
  it("ľudia stavajú rýchlejšie, roboti majú väčší sklad", () => {
    let h = newSettlement(CATALOG, "humans");
    h = ok(h, { type: "place", buildingType: "food_farm", x: 30, y: 30, rotated: false });
    expect(h.jobs[0].durationSec).toBe(Math.ceil((7200 * 0.9) / 60) * 60);
    const r = newSettlement(CATALOG, "robots");
    expect(storageCapacity(CATALOG, r)).toBe(2300);
  });
});
