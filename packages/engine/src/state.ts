import type { Cost, FactionId, Priority, ResourceId } from "./catalog.ts";

/**
 * Všetky množstvá sa vedú v škálovaných celých číslach: 1 jednotka = SCALE.
 * Keďže všetky schválené výkony sú celé jednotky za deň, výroba za 1 sekundu
 * je presne celé číslo v škálovaných jednotkách – žiadne opakované zaokrúhľovanie.
 * Presnosť 1/86400 > požadované 4 desatinné miesta (econ-v1 §1).
 */
export const SCALE = 86400;

export type BuildingStatus = "queued" | "constructing" | "active" | "upgrading" | "moving";

export interface Building {
  id: string;
  type: string;
  level: number;
  x: number;
  y: number;
  /** true = otočené o 90° (výmena šírky a výšky). */
  rotated: boolean;
  status: BuildingStatus;
  /** Požadovaný počet pracovníkov (0..pracovné miesta). */
  workersTarget: number;
  priority: Priority;
  paused: boolean;
  seq: number;
}

export type JobKind = "construct" | "upgrade" | "move";

export interface Job {
  id: string;
  kind: JobKind;
  buildingId: string;
  targetLevel: number;
  reservedCost: Cost;
  durationSec: number;
  startedAt: number | null;
  completesAt: number | null;
  moveTo?: { x: number; y: number; rotated: boolean };
}

export interface GameEvent {
  at: number;
  kind: "job_completed" | "deficit_started" | "storage_full" | "birth" | "death" | "parcel_unlocked";
  text: string;
  buildingId?: string;
}

export interface Settlement {
  id: string;
  ownerId: string;
  name: string;
  faction: FactionId;
  territory: { x: number; y: number };
  createdAt: number;
  /** Čas posledného prepočtu (UNIX sekundy, UTC). */
  lastTick: number;
  population: number;
  stock: Record<ResourceId, number>;
  coins: number;
  unlockedParcels: string[];
  buildings: Building[];
  jobs: Job[];
  /** Kumulatívny neuspokojený dopyt (škálovaný). */
  unmet: Partial<Record<ResourceId, number>>;
  /** Aktuálny dlh hladu/smädu (škálovaný); pri prekročení prahu zomrie 1 obyvateľ. */
  hunger: Partial<Record<ResourceId, number>>;
  /** Odpracovaný čas k príchodu ďalšieho obyvateľa (sekundy). */
  growthProgress: number;
  /** Štatistika populácie. */
  births: number;
  deaths: number;
  events: GameEvent[];
  seq: number;
  version: number;
}
