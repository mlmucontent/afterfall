import { describe, expect, it } from "vitest";
import { CATALOG, type Catalog, applyCommand, settle, validateCatalog } from "../src/index.ts";
import { BASE, DAY, T0, addActive, newSettlement } from "./helpers.ts";

const withSpeed = (c: Catalog, k: number): Catalog => ({ ...c, rules: { ...c.rules, worldSpeed: k } });

describe("rýchlosť sveta (D-21)", () => {
  it("predvolená rýchlosť je baseline 1×", () => {
    expect(CATALOG.rules.worldSpeed).toBe(1);
  });

  it("3× rýchlosť za 1 deň = 1× rýchlosť za 3 dni (výroba, spotreba, rast, hlad)", () => {
    for (const base of [BASE, CATALOG]) {
      const fast = withSpeed(base, 3);
      expect(validateCatalog(fast)).toEqual([]);
      const a = newSettlement(base), b = newSettlement(fast);
      for (const s of [a, b]) {
        addActive(s, "food_farm", 1, 30, 30);
        addActive(s, "well", 1, 35, 30);
        addActive(s, "filtration", 1, 38, 30);
      }
      settle(base, a, T0 + 3 * DAY);
      settle(fast, b, T0 + DAY);
      expect(b.population).toBe(a.population);
      expect(b.unmet).toEqual(a.unmet);
      if (base === BASE) expect(b.stock).toEqual(a.stock); // presne
      else {
        // s rastom populácie: príchod obyvateľa sa vyhodnocuje po krokoch 60 reálnych s,
        // pri 3× je krok 180 herných s → rozdiel spotreby najviac zlomok jednotky
        for (const r of Object.keys(a.stock) as (keyof typeof a.stock)[]) expect(Math.abs(b.stock[r] - a.stock[r]) / 86400).toBeLessThan(0.05);
      }
    }
  });

  it("hlad pri 3× zabíja 3× skôr, stále postupne", () => {
    const fast = withSpeed(CATALOG, 3);
    const s = newSettlement(fast);
    s.stock.food = 0;
    settle(fast, s, T0 + 3 * 3600 - 60);
    expect(s.population).toBe(8);
    settle(fast, s, T0 + 3 * 3600);
    expect(s.population).toBe(7);
  });

  it("stavba trvá 1/k času", () => {
    const fast = withSpeed(BASE, 4);
    const r = applyCommand(fast, newSettlement(fast), { type: "place", buildingType: "food_farm", x: 30, y: 30, rotated: false }, T0);
    expect(r.ok && r.settlement.jobs[0].durationSec).toBe(1800);
  });

  it("neplatná rýchlosť neprejde validátorom", () => {
    expect(validateCatalog(withSpeed(BASE, 1.5)).length).toBeGreaterThan(0);
    expect(validateCatalog(withSpeed(BASE, 0)).length).toBeGreaterThan(0);
  });
});
