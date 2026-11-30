import { describe, expect, it } from "vitest";
import { CATALOG, applyCommand, clone, settle, SCALE, type Command, type Settlement, refundFor, canUpgrade } from "../src/index.ts";
import { T0, newSettlement, units } from "./helpers.ts";
import { BASE } from "./helpers.ts";

function ok(s: Settlement, cmd: Command, now = T0): Settlement {
  const r = applyCommand(BASE, s, cmd, now);
  if (!r.ok) throw new Error(`${cmd.type}: ${r.error.message}`);
  return r.settlement;
}
function fail(s: Settlement, cmd: Command, now = T0) {
  const r = applyCommand(BASE, s, cmd, now);
  if (r.ok) throw new Error("očakávaná chyba");
  return r.error;
}

describe("nový hráč", () => {
  it("dostane osadu so štartovacím baseline", () => {
    const s = newSettlement();
    expect(s.population).toBe(8);
    expect(units(s, "food")).toBe(240);
    expect(units(s, "clean_water")).toBe(240);
    expect(units(s, "raw_water")).toBe(120);
    expect([units(s, "wood"), units(s, "stone"), units(s, "iron")]).toEqual([500, 300, 120]);
    expect(s.coins / SCALE).toBe(60);
    expect(s.buildings.map((b) => `${b.type}:${b.level}`)).toEqual(["admin_center:1", "house:1", "warehouse:1"]);
  });
});

describe("stavba", () => {
  it("cena sa odpočíta raz; po čase vznikne budova; počas stavby neprodukuje", () => {
    let s = newSettlement();
    s = ok(s, { type: "place", buildingType: "lumber_camp", x: 30, y: 30, rotated: false });
    expect(units(s, "wood")).toBe(400);
    expect(s.coins / SCALE).toBe(58);
    const b = s.buildings[3];
    expect(b.status).toBe("constructing");
    settle(BASE, s, T0 + 3599);
    expect(units(s, "wood")).toBe(400);
    settle(BASE, s, T0 + 3600);
    expect(b.status === "active" || s.buildings[3].status === "active").toBe(true);
    settle(BASE, s, T0 + 3600 + 86400);
    expect(units(s, "wood")).toBeCloseTo(420, 6);
  });

  it("neúspešný príkaz nezmení stav (atomicita)", () => {
    const s = newSettlement();
    const snap = clone(s);
    fail(s, { type: "place", buildingType: "lumber_camp", x: 41, y: 41, rotated: false });
    expect(s).toEqual(snap);
  });

  it("odmietne zamknutú parcelu, hranice a kolíziu s konkrétnou budovou", () => {
    const s = newSettlement();
    expect(fail(s, { type: "place", buildingType: "well", x: 10, y: 10, rotated: false }).code).toBe("parcel_locked");
    expect(fail(s, { type: "place", buildingType: "well", x: 99, y: 99, rotated: false }).code).toBe("out_of_bounds");
    const e = fail(s, { type: "place", buildingType: "well", x: 44, y: 44, rotated: false });
    expect(e.code).toBe("collision");
    expect(e.details?.blockingBuildingId).toBe("b1");
  });

  it("odmietne neprístupné budovy s dôvodom (trh = P2, adm. centrum = jedno)", () => {
    const s = newSettlement();
    expect(fail(s, { type: "place", buildingType: "marketplace", x: 30, y: 30, rotated: false }).code).toBe("locked");
    expect(fail(s, { type: "place", buildingType: "admin_center", x: 30, y: 30, rotated: false }).code).toBe("locked");
  });

  it("nedostatok surovín vráti presne chýbajúce množstvo", () => {
    const s = newSettlement();
    s.stock.iron = 5 * SCALE;
    const e = fail(s, { type: "place", buildingType: "iron_mine", x: 30, y: 30, rotated: false });
    expect(e.code).toBe("insufficient");
    expect(e.details?.missing).toEqual({ iron: 35 });
  });

  it("jedna fronta: druhá stavba čaká a štartuje po dokončení prvej", () => {
    let s = newSettlement();
    s = ok(s, { type: "place", buildingType: "lumber_camp", x: 30, y: 30, rotated: false });
    s = ok(s, { type: "place", buildingType: "well", x: 34, y: 30, rotated: false });
    expect(s.jobs[1].startedAt).toBeNull();
    expect(s.buildings[4].status).toBe("queued");
    settle(BASE, s, T0 + 3600);
    expect(s.jobs[0].startedAt).toBe(T0 + 3600);
    expect(s.jobs[0].completesAt).toBe(T0 + 3600 + 5400);
  });

  it("fronta má limit dĺžky", () => {
    let s = newSettlement();
    s.stock.wood = 1500 * SCALE;
    for (let i = 0; i < 5; i++) s = ok(s, { type: "place", buildingType: "well", x: 30 + i * 2, y: 30, rotated: false });
    expect(fail(s, { type: "place", buildingType: "well", x: 30, y: 33, rotated: false }).code).toBe("queue_full");
  });
});

describe("zrušenie a refund (econ-v1 §9)", () => {
  it("pred štartom 100 %, po štarte 75 % materiálov a 0 % mincí", () => {
    let s = newSettlement();
    s = ok(s, { type: "place", buildingType: "iron_mine", x: 30, y: 30, rotated: false }); // 120/60/40/5
    s = ok(s, { type: "place", buildingType: "quarry", x: 35, y: 30, rotated: false }); // 80/60/10/3, čaká
    const started = s.jobs[0], waiting = s.jobs[1];
    expect(refundFor(BASE, waiting)).toEqual({ wood: 80, stone: 60, iron: 10, coins: 3 });
    expect(refundFor(BASE, started)).toEqual({ wood: 90, stone: 45, iron: 30, coins: 0 });
    const w0 = units(s, "wood"), c0 = s.coins;
    s = ok(s, { type: "cancel", jobId: waiting.id }, T0 + 10);
    expect(units(s, "wood")).toBeCloseTo(w0 + 80, 6);
    expect(s.coins - c0).toBe(3 * SCALE);
    s = ok(s, { type: "cancel", jobId: started.id }, T0 + 20);
    expect(s.coins - c0).toBe(3 * SCALE);
    expect(s.buildings.length).toBe(3);
  });
});

describe("upgrade a kolízia", () => {
  it("upgrade obytného domu zvýši bývanie; kolízia nového pôdorysu ukáže prekážku", () => {
    let s = newSettlement();
    s.stock.wood = 1400 * SCALE;
    s.stock.stone = 700 * SCALE;
    s.coins = 200 * SCALE;
    const house = s.buildings[1]; // 3×3 na 47,41; L3 = 4×3
    s = ok(s, { type: "upgrade", buildingId: house.id });
    settle(BASE, s, T0 + 4 * 3600 + 21 * 60);
    expect(s.buildings[1].level).toBe(2);
    s = ok(s, { type: "place", buildingType: "well", x: 50, y: 41, rotated: false }, T0 + 5 * 3600);
    const e = canUpgrade(BASE, s, s.buildings[1]);
    expect(e?.code).toBe("collision");
    expect(e?.details?.blockingBuildingId).toBe(s.buildings[3].id);
  });

  it("výrobná budova L2: +1 pracovné miesto, vyšší výkon, cena ×1,35 a čas ×1,25", () => {
    let s = newSettlement();
    s = ok(s, { type: "place", buildingType: "lumber_camp", x: 30, y: 30, rotated: false });
    settle(BASE, s, T0 + 3600);
    const id = s.buildings[3].id;
    const w0 = s.stock.wood;
    s = ok(s, { type: "upgrade", buildingId: id }, T0 + 3600);
    expect((w0 - s.stock.wood) / SCALE).toBe(135); // 100 × 1,35
    expect(s.jobs[0].durationSec).toBe(4500); // 1 h × 1,25
    settle(BASE, s, T0 + 3600 + 4500);
    const b = s.buildings.find((x) => x.id === id)!;
    expect(b.level).toBe(2);
    expect(BASE.buildings.lumber_camp.levels[1].workplaces).toBe(3);
    expect(BASE.buildings.lumber_camp.levels[1].recipe!.outputs.wood).toBe(11);
  });

  it("administratívne centrum L2 odomkne druhú frontu", () => {
    let s = newSettlement();
    Object.assign(s.stock, { wood: 1500 * SCALE, stone: 1000 * SCALE, iron: 400 * SCALE });
    s.coins = 200 * SCALE;
    s = ok(s, { type: "upgrade", buildingId: "b1" });
    settle(BASE, s, T0 + 17 * 3600 + 24 * 60);
    expect(s.buildings[0].level).toBe(2);
    s = ok(s, { type: "place", buildingType: "well", x: 30, y: 30, rotated: false }, T0 + 18 * 3600);
    s = ok(s, { type: "place", buildingType: "well", x: 33, y: 30, rotated: false }, T0 + 18 * 3600);
    expect(s.jobs.every((j) => j.startedAt !== null)).toBe(true);
  });
});

describe("presun", () => {
  it("level sa zachová; počas presunu budova neprodukuje", () => {
    let s = newSettlement();
    s = ok(s, { type: "place", buildingType: "lumber_camp", x: 30, y: 30, rotated: false });
    settle(BASE, s, T0 + 3600);
    const id = s.buildings[3].id;
    s = ok(s, { type: "move", buildingId: id, x: 30, y: 50, rotated: true }, T0 + 3600);
    const b = s.buildings.find((x) => x.id === id)!;
    expect(b.status).toBe("moving");
    const w0 = s.stock.wood;
    settle(BASE, s, T0 + 3600 + 1800 - 60);
    expect(s.stock.wood).toBe(w0);
    settle(BASE, s, T0 + 3600 + 1800);
    const after = s.buildings.find((x) => x.id === id)!;
    expect([after.x, after.y, after.rotated, after.level, after.status]).toEqual([30, 50, true, 1, "active"]);
  });

  it("sklad sa nedá presunúť, kým by sa zásoby nezmestili inde", () => {
    const s = newSettlement();
    expect(fail(s, { type: "move", buildingId: "b3", x: 30, y: 30, rotated: false }).code).toBe("storage_not_empty");
  });
});

describe("pracovníci a priority", () => {
  it("nastavenie mimo rozsahu sa odmietne", () => {
    let s = newSettlement();
    s = ok(s, { type: "place", buildingType: "well", x: 30, y: 30, rotated: false });
    expect(fail(s, { type: "setWorkers", buildingId: s.buildings[3].id, workers: 2 }).code).toBe("bad_value");
    expect(fail(s, { type: "setWorkers", buildingId: "b2", workers: 1 }).code).toBe("no_workplaces");
  });
});
