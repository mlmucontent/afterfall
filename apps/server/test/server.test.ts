import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { SCALE } from "@afterfall/engine";
import { createApp } from "../src/app.ts";
import { MemoryStore } from "../src/store.ts";

let server: Server;
let base = "";
let clock = 1_800_000_000;
const store = new MemoryStore();

beforeAll(async () => {
  const h = createApp({ store, now: () => clock, adminUsers: ["boss"] });
  server = createServer((q, r) => void h(q, r));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server.close());

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(base + path, {
    method,
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: (await res.json()) as any };
}

describe("API", () => {
  let token = "";
  it("registrácia overí vstupy a vytvorí účet", async () => {
    expect((await call("POST", "/api/auth/register", { username: "a", password: "x" })).body.error.code).toBe("bad_username");
    expect((await call("POST", "/api/auth/register", { username: "hrac1", password: "heslo1234" })).body.error.code).toBe("terms");
    const r = await call("POST", "/api/auth/register", { username: "hrac1", password: "heslo1234", acceptTerms: true });
    expect(r.status).toBe(200);
    token = r.body.token;
    expect((await call("POST", "/api/auth/register", { username: "HRAC1", password: "heslo1234", acceptTerms: true })).status).toBe(409);
  });

  it("prihlásenie neprezradí, či účet existuje", async () => {
    const a = await call("POST", "/api/auth/login", { username: "hrac1", password: "zle-heslo" });
    const b = await call("POST", "/api/auth/login", { username: "nikto", password: "zle-heslo" });
    expect(a.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
    expect((await call("POST", "/api/auth/login", { username: "hrac1", password: "heslo1234" })).status).toBe(200);
  });

  it("bez prihlásenia sa nedá hrať", async () => {
    expect((await call("GET", "/api/me")).status).toBe(401);
    expect((await call("POST", "/api/command", { commandId: "12345678", command: { type: "cancel", jobId: "x" } })).status).toBe(401);
  });

  it("výber frakcie vytvorí osadu a uzamkne sa", async () => {
    const r = await call("POST", "/api/faction", { faction: "robots" }, token);
    expect(r.status).toBe(200);
    expect(r.body.settlement.population).toBe(8);
    expect((await call("POST", "/api/faction", { faction: "humans" }, token)).body.error.code).toBe("faction_locked");
  });

  it("príkaz je idempotentný: rovnaké commandId sa nezaúčtuje dvakrát", async () => {
    const cmd = { commandId: "cmd-0001-abcd", command: { type: "place", buildingType: "well", x: 30, y: 30, rotated: false } };
    const a = await call("POST", "/api/command", cmd, token);
    const b = await call("POST", "/api/command", cmd, token);
    expect(a.status).toBe(200);
    expect(b.body).toEqual(a.body);
    const me = await call("GET", "/api/me", undefined, token);
    expect(me.body.settlement.buildings.length).toBe(4);
    expect(me.body.settlement.stock.wood / SCALE).toBe(420);
    expect(store.auditLog.some((e) => e.commandId === "cmd-0001-abcd" && e.ok)).toBe(true);
  });

  it("chybný príkaz vráti konkrétny dôvod", async () => {
    const r = await call("POST", "/api/command", { commandId: "cmd-0002-abcd", command: { type: "place", buildingType: "well", x: 30, y: 30, rotated: false } }, token);
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("collision");
  });

  it("čas beží aj offline: po 2 hodinách je studňa hotová", async () => {
    clock += 2 * 3600;
    const me = await call("GET", "/api/me", undefined, token);
    expect(me.body.settlement.buildings[3].status).toBe("active");
  });

  it("mapa sveta ukazuje iba okolie a vlastné územie", async () => {
    const w = await call("GET", "/api/world", undefined, token);
    expect(w.body.territories.filter((t: any) => t.mine).length).toBe(1);
  });

  it("admin štatistiky vyžadujú admin rolu", async () => {
    expect((await call("GET", "/api/admin/stats", undefined, token)).status).toBe(403);
  });
});
