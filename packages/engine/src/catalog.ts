/**
 * Centrálny dátový katalóg AFTERFALL (MVP P0 + P1).
 *
 * Zdroj hodnôt je uvedený pri každej položke:
 *  - "econ-v1"  = AFTERFALL_Finalny_Ekonomicky_Baseline_a_Odovzdanie_Claude_v1_0 (nadradený)
 *  - "gdd-v1"   = AFTERFALL Master GDD v1.0
 *  - "v0.9"     = levelové tabuľky z Prílohy A (staging, nie potvrdené ekonomické hodnoty)
 *  - "navrh"    = doplnené pravidlo na uzavretie implementačnej medzery (pozri docs/decisions.md)
 *
 * Všetky čísla sú serverové konfiguračné dáta. Nesmú byť roztrúsené v UI ani logike.
 */

export const RESOURCES = ["wood", "stone", "iron", "gold_ore", "raw_water", "clean_water", "food"] as const;
export type ResourceId = (typeof RESOURCES)[number];
/** Mince sú v peňaženke, nie v sklade. */
export type CostKey = "wood" | "stone" | "iron" | "coins";

export type Priority = "critical" | "important" | "optional";
export const PRIORITIES: Priority[] = ["critical", "important", "optional"];

export type Source = "econ-v1" | "gdd-v1" | "v0.9" | "navrh";

export type BuildingCategory = "admin" | "housing" | "storage" | "extraction" | "processing" | "trade";

export interface Cost {
  wood: number;
  stone: number;
  iron: number;
  coins: number;
}

export interface Recipe {
  /** Vstupy na 1 obsadené pracovné miesto za 1 deň (celé jednotky). */
  inputs: Partial<Record<ResourceId, number>>;
  /** Výstupy na 1 obsadené pracovné miesto za 1 deň. "coins" ide do peňaženky. */
  outputs: Partial<Record<ResourceId | "coins", number>>;
}

export interface LevelDef {
  level: number;
  cost: Cost;
  buildSeconds: number;
  footprint: { w: number; h: number };
  workplaces: number;
  recipe?: Recipe;
  housing?: number;
  storage?: number;
  buildQueues?: number;
  territories?: number;
  source: Source;
}

export interface BuildingDef {
  id: string;
  name: string;
  category: BuildingCategory;
  description: string;
  defaultPriority: Priority;
  /** Poradie v reťazci výroby (ťažba pred spracovaním). */
  chainOrder: number;
  /** Hráč si ju môže postaviť v MVP. */
  buildable: boolean;
  /** Dôvod, prečo sa nedá postaviť (zobrazí sa v UI). */
  lockedReason?: string;
  maxPerSettlement?: number;
  /** Ak chýba dátovo podložený ďalší level, upgrade je disabled s týmto dôvodom. */
  upgradeLockedReason?: string;
  levels: LevelDef[];
}

const h = (hours: number, minutes = 0) => hours * 3600 + minutes * 60;
const cost = (wood: number, stone: number, iron: number, coins: number): Cost => ({ wood, stone, iron, coins });

const OPEN_UPGRADE =
  "Výkon a pracovné miesta pre L2+ nie sú v ekonomickom baseline v1.0 schválené (OTVORENÉ, Q-07).";

export const BUILDINGS: BuildingDef[] = [
  {
    id: "admin_center",
    name: "Administratívne centrum",
    category: "admin",
    description: "Srdce osady. Spravuje územia; L2 odomkne druhú stavebnú frontu.",
    defaultPriority: "critical",
    chainOrder: 0,
    buildable: false,
    lockedReason: "Každá osada má práve jedno administratívne centrum od štartu.",
    maxPerSettlement: 1,
    levels: [
      { level: 1, cost: cost(600, 500, 180, 80), buildSeconds: h(12), footprint: { w: 5, h: 5 }, workplaces: 0, buildQueues: 1, territories: 1, source: "v0.9" },
      { level: 2, cost: cost(930, 775, 279, 124), buildSeconds: h(17, 24), footprint: { w: 5, h: 5 }, workplaces: 0, buildQueues: 2, territories: 2, source: "v0.9" },
      { level: 3, cost: cost(1350, 1125, 405, 180), buildSeconds: h(24), footprint: { w: 6, h: 5 }, workplaces: 0, buildQueues: 2, territories: 3, source: "v0.9" },
      { level: 4, cost: cost(1860, 1550, 558, 248), buildSeconds: h(32, 24), footprint: { w: 6, h: 6 }, workplaces: 0, buildQueues: 2, territories: 4, source: "v0.9" },
      { level: 5, cost: cost(2460, 2050, 738, 328), buildSeconds: h(42), footprint: { w: 6, h: 6 }, workplaces: 0, buildQueues: 2, territories: 5, source: "v0.9" },
    ],
  },
  {
    id: "house",
    name: "Obytný dom",
    category: "housing",
    description: "Kapacita bývania. Neprivádza obyvateľov automaticky.",
    defaultPriority: "important",
    chainOrder: 0,
    buildable: true,
    levels: [
      { level: 1, cost: cost(180, 80, 25, 10), buildSeconds: h(3), footprint: { w: 3, h: 3 }, workplaces: 0, housing: 10, source: "v0.9" },
      { level: 2, cost: cost(279, 124, 39, 16), buildSeconds: h(4, 21), footprint: { w: 3, h: 3 }, workplaces: 0, housing: 20, source: "v0.9" },
      { level: 3, cost: cost(405, 180, 57, 23), buildSeconds: h(6), footprint: { w: 4, h: 3 }, workplaces: 0, housing: 35, source: "v0.9" },
      { level: 4, cost: cost(558, 248, 78, 31), buildSeconds: h(8, 6), footprint: { w: 4, h: 4 }, workplaces: 0, housing: 55, source: "v0.9" },
      { level: 5, cost: cost(738, 328, 103, 41), buildSeconds: h(10, 30), footprint: { w: 4, h: 4 }, workplaces: 0, housing: 80, source: "v0.9" },
    ],
  },
  {
    id: "warehouse",
    name: "Univerzálny sklad",
    category: "storage",
    description: "Spoločná kapacita pre všetky suroviny. Mince sú mimo skladu.",
    defaultPriority: "important",
    chainOrder: 0,
    buildable: true,
    levels: [
      { level: 1, cost: cost(100, 40, 10, 5), buildSeconds: h(1, 30), footprint: { w: 2, h: 2 }, workplaces: 0, storage: 2000, source: "econ-v1" },
      { level: 2, cost: cost(155, 62, 16, 8), buildSeconds: h(2, 10), footprint: { w: 2, h: 3 }, workplaces: 0, storage: 3000, source: "v0.9" },
      { level: 3, cost: cost(225, 90, 23, 12), buildSeconds: h(3), footprint: { w: 3, h: 3 }, workplaces: 0, storage: 4500, source: "v0.9" },
      { level: 4, cost: cost(310, 124, 31, 16), buildSeconds: h(4, 3), footprint: { w: 3, h: 4 }, workplaces: 0, storage: 6500, source: "v0.9" },
      { level: 5, cost: cost(410, 164, 41, 21), buildSeconds: h(5, 15), footprint: { w: 4, h: 4 }, workplaces: 0, storage: 9000, source: "v0.9" },
    ],
  },
  {
    id: "food_farm",
    name: "Potravinová farma",
    category: "extraction",
    description: "Univerzálna výroba jedla. Pre 8 obyvateľov stačí 1 pracovník.",
    defaultPriority: "critical",
    chainOrder: 1,
    buildable: true,
    upgradeLockedReason: OPEN_UPGRADE,
    levels: [
      { level: 1, cost: cost(100, 40, 10, 3), buildSeconds: h(2), footprint: { w: 4, h: 4 }, workplaces: 2, recipe: { inputs: {}, outputs: { food: 12 } }, source: "econ-v1" },
    ],
  },
  {
    id: "well",
    name: "Studňa",
    category: "extraction",
    description: "Čerpá surovú vodu. Spolu s filtráciou tvorí vodnú linku (2 pracovníci).",
    defaultPriority: "critical",
    chainOrder: 1,
    buildable: true,
    upgradeLockedReason: OPEN_UPGRADE,
    levels: [
      { level: 1, cost: cost(80, 30, 15, 5), buildSeconds: h(1, 30), footprint: { w: 2, h: 2 }, workplaces: 1, recipe: { inputs: {}, outputs: { raw_water: 15 } }, source: "econ-v1" },
    ],
  },
  {
    id: "filtration",
    name: "Filtračná stanica",
    category: "processing",
    description: "Mení 15 surovej vody na 13 čistej vody za pracovníka a deň.",
    defaultPriority: "critical",
    chainOrder: 2,
    buildable: true,
    upgradeLockedReason: OPEN_UPGRADE,
    levels: [
      { level: 1, cost: cost(100, 60, 20, 5), buildSeconds: h(2), footprint: { w: 4, h: 4 }, workplaces: 1, recipe: { inputs: { raw_water: 15 }, outputs: { clean_water: 13 } }, source: "econ-v1" },
    ],
  },
  {
    id: "lumber_camp",
    name: "Drevorubačský tábor",
    category: "extraction",
    description: "Ťažba dreva.",
    defaultPriority: "important",
    chainOrder: 1,
    buildable: true,
    upgradeLockedReason: OPEN_UPGRADE,
    levels: [
      { level: 1, cost: cost(100, 20, 0, 2), buildSeconds: h(1), footprint: { w: 3, h: 3 }, workplaces: 2, recipe: { inputs: {}, outputs: { wood: 10 } }, source: "econ-v1" },
    ],
  },
  {
    id: "quarry",
    name: "Kameňolom",
    category: "extraction",
    description: "Ťažba kameňa.",
    defaultPriority: "important",
    chainOrder: 1,
    buildable: true,
    upgradeLockedReason: OPEN_UPGRADE,
    levels: [
      { level: 1, cost: cost(80, 60, 10, 3), buildSeconds: h(2), footprint: { w: 4, h: 4 }, workplaces: 2, recipe: { inputs: {}, outputs: { stone: 8 } }, source: "econ-v1" },
    ],
  },
  {
    id: "iron_mine",
    name: "Železná baňa",
    category: "extraction",
    description: "Ťažba železa.",
    defaultPriority: "important",
    chainOrder: 1,
    buildable: true,
    upgradeLockedReason: OPEN_UPGRADE,
    levels: [
      { level: 1, cost: cost(120, 60, 40, 5), buildSeconds: h(4), footprint: { w: 4, h: 4 }, workplaces: 2, recipe: { inputs: {}, outputs: { iron: 4 } }, source: "econ-v1" },
    ],
  },
  {
    id: "gold_mine",
    name: "Baňa na zlato",
    category: "extraction",
    description: "2 zlaté rudy na pracovníka a deň (L1 = 5 pracovníkov, 10 rudy/deň).",
    defaultPriority: "important",
    chainOrder: 1,
    buildable: false,
    lockedReason: "Cena a čas stavby bane na zlato nie sú v ekonomickom baseline v1.0 schválené (OTVORENÉ, Q-08).",
    upgradeLockedReason: OPEN_UPGRADE,
    levels: [
      { level: 1, cost: cost(0, 0, 0, 0), buildSeconds: h(10), footprint: { w: 5, h: 5 }, workplaces: 5, recipe: { inputs: {}, outputs: { gold_ore: 2 } }, source: "econ-v1" },
    ],
  },
  {
    id: "mint",
    name: "Mincovňa",
    category: "processing",
    description: "10 zlatej rudy = 1 minca. Bez rudy nevyrába nič.",
    defaultPriority: "important",
    chainOrder: 2,
    buildable: false,
    lockedReason: "Cena, čas a pracovné miesta mincovne nie sú v ekonomickom baseline v1.0 schválené (OTVORENÉ, Q-08).",
    upgradeLockedReason: OPEN_UPGRADE,
    levels: [
      { level: 1, cost: cost(0, 0, 0, 0), buildSeconds: h(4), footprint: { w: 3, h: 3 }, workplaces: 1, recipe: { inputs: { gold_ore: 10 }, outputs: { coins: 1 } }, source: "navrh" },
    ],
  },
  {
    id: "marketplace",
    name: "Trhovisko",
    category: "trade",
    description: "Obchodné rozhranie; nevytvára zdroje ani menu.",
    defaultPriority: "optional",
    chainOrder: 3,
    buildable: false,
    lockedReason: "Trh patrí do fázy P2. Bez funkčného trhu by bola budova len atrapa.",
    upgradeLockedReason: OPEN_UPGRADE,
    levels: [
      { level: 1, cost: cost(150, 100, 20, 10), buildSeconds: h(3), footprint: { w: 4, h: 4 }, workplaces: 1, source: "econ-v1" },
    ],
  },
];

export const BUILDING_BY_ID: Record<string, BuildingDef> = Object.fromEntries(BUILDINGS.map((b) => [b.id, b]));

export const RESOURCE_INFO: Record<ResourceId | "coins", { name: string; short: string }> = {
  wood: { name: "Drevo", short: "Drevo" },
  stone: { name: "Kameň", short: "Kameň" },
  iron: { name: "Železo", short: "Železo" },
  gold_ore: { name: "Zlatá ruda", short: "Ruda" },
  raw_water: { name: "Surová voda", short: "Sur. voda" },
  clean_water: { name: "Čistá voda", short: "Voda" },
  food: { name: "Jedlo", short: "Jedlo" },
  coins: { name: "Zlaté mince", short: "Mince" },
};

export const FACTIONS = [
  {
    id: "humans",
    name: "Ľudia",
    advantage: "Flexibilita, diplomacia, improvizácia.",
    weakness: "Nižšia špecializácia.",
    visual: "Drevo, betón, plech, opravená technika.",
  },
  {
    id: "robots",
    name: "Roboti",
    advantage: "Presnosť, efektivita, odolnosť.",
    weakness: "Servisná a technologická závislosť.",
    visual: "Modulárny kov, panely, senzory, čisté geometrie.",
  },
  {
    id: "cyborgs",
    name: "Cyborgovia",
    advantage: "Kombinácia ľudských a strojových schopností.",
    weakness: "Vyššie náklady na špecializáciu.",
    visual: "Asymetrické mechanicko-organické stavby.",
  },
  {
    id: "mutants",
    name: "Mutanti",
    advantage: "Prežitie v nehostinných oblastiach.",
    weakness: "Nižšia technologická efektivita.",
    visual: "Organické materiály, prerastené ruiny.",
  },
] as const;
export type FactionId = (typeof FACTIONS)[number]["id"];

export const TERRAINS = ["plains", "forest", "hills", "ruins", "wasteland"] as const;
export type Terrain = (typeof TERRAINS)[number];
export const TERRAIN_INFO: Record<Terrain, string> = {
  plains: "Pláne",
  forest: "Les",
  hills: "Kopce",
  ruins: "Ruiny mesta",
  wasteland: "Pustatina",
};

/** Pravidlá a BASELINE čísla. Všetko konfigurovateľné na jednom mieste. */
export const RULES = {
  /** Ekonomický tick v sekundách (econ-v1 §1). Kroky sú zarovnané na násobky tejto hodnoty. */
  tickSeconds: 60,
  /** Spotreba na obyvateľa za deň (econ-v1 §1). */
  consumptionPerPersonPerDay: { food: 1, clean_water: 1 } as Partial<Record<ResourceId, number>>,
  /** Varovanie skladu (econ-v1 §8). */
  storageWarnRatio: 0.9,
  /** Pozastavenie Voliteľnej výroby (econ-v1 §8). */
  storageOptionalPauseRatio: 0.95,
  /** Refund po začatí stavby (econ-v1 §9). */
  cancelRefundStartedMaterials: 0.75,
  cancelRefundStartedCoins: 0,
  /** Násobitele pre budovy bez explicitnej tabuľky (econ-v1 §9). */
  levelCostMultiplier: 1.35,
  levelTimeMultiplier: 1.25,
  /** NÁVRH D-04: max. počet položiek vo fronte (vrátane bežiacich). */
  maxQueueLength: 5,
  /** NÁVRH D-06: presun trvá 50 % času stavby aktuálneho levelu a je zadarmo. */
  moveDurationFactor: 0.5,
  /** Geometria (gdd-v1 §4.1). */
  territoryModules: 100,
  parcelModules: 10,
  /** NÁVRH D-02: na štarte je odomknutých 3×3 parciel v strede územia. */
  startUnlockedParcels: { from: 3, to: 5 },
  /** NÁVRH D-03: veľkosť sveta v územiach a rozostup štartových území. */
  worldSize: 64,
  startSpacing: 3,
  visibilityRadius: 3,
  /** OTVORENÉ Q-01/Q-02: migrácia a spokojnosť sú vypnuté, kým vlastník neschváli vzorec. */
  migrationEnabled: false,
  happinessEnabled: false,
  start: {
    population: 8,
    stock: { food: 240, clean_water: 240, raw_water: 120, wood: 500, stone: 300, iron: 120, gold_ore: 0 } as Record<ResourceId, number>,
    coins: 60,
    buildings: [
      { type: "admin_center", x: 41, y: 41 },
      { type: "house", x: 47, y: 41 },
      { type: "warehouse", x: 47, y: 45 },
    ],
  },
};

export type Rules = typeof RULES;

export interface Catalog {
  buildings: Record<string, BuildingDef>;
  rules: Rules;
}

export const CATALOG: Catalog = { buildings: BUILDING_BY_ID, rules: RULES };

export function levelDef(cat: Catalog, type: string, level: number): LevelDef | undefined {
  return cat.buildings[type]?.levels.find((l) => l.level === level);
}
