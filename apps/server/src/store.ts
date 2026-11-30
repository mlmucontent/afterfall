import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Settlement } from "@afterfall/engine";

export interface User {
  id: string;
  username: string;
  passHash: string;
  salt: string;
  createdAt: number;
  isAdmin: boolean;
}

export interface Session {
  userId: string;
  expiresAt: number;
}

export interface ProcessedCommand {
  id: string;
  at: number;
  status: number;
  body: unknown;
}

export interface DB {
  schema: 1;
  users: Record<string, User>;
  usernames: Record<string, string>;
  sessions: Record<string, Session>;
  settlements: Record<string, Settlement>;
  settlementByUser: Record<string, string>;
  processed: Record<string, ProcessedCommand[]>;
  counter: number;
}

export function emptyDB(): DB {
  return { schema: 1, users: {}, usernames: {}, sessions: {}, settlements: {}, settlementByUser: {}, processed: {}, counter: 0 };
}

/** Úložisko. Prototyp: JSON súbor s atomickým zápisom (temp + rename). */
export interface Store {
  db: DB;
  save(): void;
  audit(entry: Record<string, unknown>): void;
}

export class MemoryStore implements Store {
  db = emptyDB();
  auditLog: Record<string, unknown>[] = [];
  save() {}
  audit(entry: Record<string, unknown>) {
    this.auditLog.push(entry);
  }
}

export class FileStore implements Store {
  db: DB;
  private file: string;
  private auditFile: string;
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, "world.json");
    this.auditFile = join(dir, "audit.log");
    this.db = existsSync(this.file) ? (JSON.parse(readFileSync(this.file, "utf8")) as DB) : emptyDB();
  }
  save() {
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + ".tmp";
    writeFileSync(tmp, JSON.stringify(this.db));
    renameSync(tmp, this.file);
  }
  audit(entry: Record<string, unknown>) {
    appendFileSync(this.auditFile, JSON.stringify(entry) + "\n");
  }
}
