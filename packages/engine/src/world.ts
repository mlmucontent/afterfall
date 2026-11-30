import { type Catalog, TERRAINS, type Terrain } from "./catalog.ts";

/** Deterministický hash súradníc → terén (rovnaký na serveri aj v klientovi). */
export function hash2(seed: number, x: number, y: number): number {
  let h = (seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

export function terrainAt(seed: number, x: number, y: number): Terrain {
  return TERRAINS[hash2(seed, x, y) % TERRAINS.length];
}

/** Rizikovosť 1–5 (iba informačná v MVP). */
export function riskAt(seed: number, x: number, y: number): number {
  return (hash2(seed + 7, x, y) % 5) + 1;
}

/**
 * Pridelí štartovacie územie: špirála od stredu sveta, s rozostupom,
 * aby mali hráči susedné voľné územia na budúcu expanziu (D-03).
 */
export function pickStartTerritory(cat: Catalog, taken: { x: number; y: number }[]): { x: number; y: number } {
  const size = cat.rules.worldSize;
  const sp = cat.rules.startSpacing;
  const c = Math.floor(size / 2);
  const occupied = (x: number, y: number) => taken.some((t) => Math.abs(t.x - x) < sp && Math.abs(t.y - y) < sp);
  for (let r = 0; r < size; r += sp) {
    for (let dx = -r; dx <= r; dx += sp)
      for (let dy = -r; dy <= r; dy += sp) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = c + dx, y = c + dy;
        if (x < 1 || y < 1 || x >= size - 1 || y >= size - 1) continue;
        if (!occupied(x, y)) return { x, y };
      }
  }
  throw new Error("Svet je plný");
}
