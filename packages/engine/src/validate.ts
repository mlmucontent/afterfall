import { type Catalog, PRIORITIES, RESOURCES } from "./catalog.ts";

/** Validátor schémy katalógu. Vráti zoznam chýb (prázdny = OK). */
export function validateCatalog(cat: Catalog): string[] {
  const e: string[] = [];
  const resSet = new Set<string>([...RESOURCES, "coins"]);
  const isNonNegInt = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0;
  for (const [id, b] of Object.entries(cat.buildings)) {
    if (b.id !== id) e.push(`${id}: id nesúhlasí`);
    if (!PRIORITIES.includes(b.defaultPriority)) e.push(`${id}: neplatná priorita`);
    if (!b.levels.length) e.push(`${id}: žiadne levely`);
    if (!b.buildable && !b.lockedReason) e.push(`${id}: zamknutá budova bez dôvodu`);
    b.levels.forEach((l, i) => {
      const p = `${id} L${l.level}`;
      if (l.level !== i + 1) e.push(`${p}: levely musia ísť po sebe od 1`);
      for (const k of ["wood", "stone", "iron", "coins"] as const) if (!isNonNegInt(l.cost[k])) e.push(`${p}: cena ${k}`);
      if (!isNonNegInt(l.buildSeconds) || l.buildSeconds <= 0) e.push(`${p}: čas stavby`);
      if (!isNonNegInt(l.footprint.w) || !isNonNegInt(l.footprint.h) || l.footprint.w < 1 || l.footprint.h < 1) e.push(`${p}: pôdorys`);
      if (l.footprint.w > cat.rules.territoryModules || l.footprint.h > cat.rules.territoryModules) e.push(`${p}: pôdorys väčší než územie`);
      if (!isNonNegInt(l.workplaces)) e.push(`${p}: pracovné miesta`);
      if (l.recipe) {
        if (!l.workplaces) e.push(`${p}: recept bez pracovných miest`);
        for (const [r, v] of [...Object.entries(l.recipe.inputs), ...Object.entries(l.recipe.outputs)]) {
          if (!resSet.has(r)) e.push(`${p}: neznámy zdroj ${r}`);
          if (!isNonNegInt(v) || v === 0) e.push(`${p}: výkon ${r} musí byť kladné celé číslo/deň`);
        }
        if ("coins" in l.recipe.inputs) e.push(`${p}: mince nemôžu byť vstupom receptu`);
      }
      if (b.buildable && l.level === 1 && l.cost.wood + l.cost.stone + l.cost.iron + l.cost.coins === 0) e.push(`${p}: stavateľná budova bez ceny`);
    });
  }
  const r = cat.rules;
  if (r.parcelModules <= 0 || r.territoryModules % r.parcelModules !== 0) e.push("rules: územie musí byť deliteľné parcelou");
  if (!(r.storageWarnRatio < r.storageOptionalPauseRatio && r.storageOptionalPauseRatio <= 1)) e.push("rules: prahy skladu");
  if (86400 % r.tickSeconds !== 0) e.push("rules: tick musí deliť deň");
  if (!Number.isInteger(r.worldSpeed) || r.worldSpeed < 1 || r.worldSpeed > 60) e.push("rules: rýchlosť sveta musí byť celé číslo 1–60");
  for (const sb of r.start.buildings) if (!cat.buildings[sb.type]) e.push(`start: neznáma budova ${sb.type}`);
  return e;
}
