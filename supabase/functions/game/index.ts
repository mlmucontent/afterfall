// AFTERFALL – herné API ako Supabase Edge Function.
// Autoritatívny server: všetky zmeny zásob, časovačov a vlastníctva idú cez tento kód.
// Engine je pripnutý na konkrétny commit repozitára (nemenný).
import { createClient } from "npm:@supabase/supabase-js@2.49.4";
import {
  CATALOG,
  type Command,
  FACTIONS,
  type Settlement,
  applyCommand,
  createSettlement,
  pickStartTerritory,
  settle,
  stockUnits,
} from "https://cdn.jsdelivr.net/gh/mlmucontent/afterfall@1b33a4beb00f0ff69b25909444ce14c487e570e6/packages/engine/src/index.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const cat = CATALOG;
const WORLD_SEED = 1337;
const COMMAND_TYPES = new Set(["place", "cancel", "upgrade", "move", "setWorkers", "setPriority", "setPaused", "unlockParcel"]);

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "GET, POST, OPTIONS",
};

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

const now = () => Math.floor(Date.now() / 1000);

function json(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

const hits = new Map<string, number[]>();
function rateLimit(key: string, limit: number, windowMs = 60_000) {
  const t = Date.now();
  const arr = (hits.get(key) ?? []).filter((x) => t - x < windowMs);
  if (arr.length >= limit) throw new HttpError(429, "rate_limited", "Príliš veľa pokusov. Skús o minútu.");
  arr.push(t);
  hits.set(key, arr);
}

async function authUser(req: Request) {
  const h = req.headers.get("authorization") ?? "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : "";
  if (!token) throw new HttpError(401, "unauthorized", "Prihlás sa znova.");
  const { data, error } = await db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, "unauthorized", "Prihlás sa znova.");
  const { data: profile } = await db.from("profiles").select("username, is_admin").eq("id", data.user.id).maybeSingle();
  if (!profile) throw new HttpError(401, "unauthorized", "Profil neexistuje. Zaregistruj sa znova.");
  return { id: data.user.id, username: profile.username as string, isAdmin: !!profile.is_admin };
}

async function loadSettlement(userId: string): Promise<{ s: Settlement; version: number } | null> {
  const { data, error } = await db.from("settlements").select("state, version").eq("owner_id", userId).maybeSingle();
  if (error) throw error;
  return data ? { s: data.state as Settlement, version: data.version as number } : null;
}

async function audit(userId: string, settlementId: string | null, entry: Record<string, unknown>) {
  await db.from("audit_log").insert({ user_id: userId, settlement_id: settlementId, entry });
}

type Handler = (req: Request, body: any) => Promise<[number, unknown]>;

const routes: Record<string, Handler> = {
  "GET /health": async () => [200, { ok: true, serverNow: now() }],

  "POST /register": async (req, body) => {
    rateLimit("reg:" + (req.headers.get("x-forwarded-for") ?? "?"), 10);
    const username = String(body.username ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    if (!/^[A-Za-z0-9_.-]{3,20}$/.test(username)) throw new HttpError(400, "bad_username", "Meno musí mať 3–20 znakov (písmená, čísla, _ . -).");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "bad_email", "Zadaj platný e-mail.");
    if (password.length < 8) throw new HttpError(400, "weak_password", "Heslo musí mať aspoň 8 znakov.");
    if (body.acceptTerms !== true) throw new HttpError(400, "terms", "Treba súhlasiť s podmienkami a zásadami ochrany súkromia.");
    const { data: taken } = await db.from("profiles").select("id").ilike("username", username.replace(/[%_\\]/g, "\\$&")).maybeSingle();
    if (taken) throw new HttpError(409, "username_taken", "Toto meno je obsadené.");
    const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { username } });
    if (error || !data.user) {
      const exists = /already|registered|exists/i.test(error?.message ?? "");
      throw new HttpError(exists ? 409 : 400, exists ? "email_taken" : "register_failed", exists ? "Tento e-mail je už zaregistrovaný. Prihlás sa." : "Registrácia zlyhala. Skús iné údaje.");
    }
    const { error: pe } = await db.from("profiles").insert({ id: data.user.id, username });
    if (pe) {
      await db.auth.admin.deleteUser(data.user.id);
      throw new HttpError(409, "username_taken", "Toto meno je obsadené.");
    }
    await audit(data.user.id, null, { action: "register" });
    return [200, { ok: true }];
  },

  "GET /me": async (req) => {
    const u = await authUser(req);
    const row = await loadSettlement(u.id);
    const t = now();
    if (row) settle(cat, row.s, t);
    return [200, { user: u, settlement: row?.s ?? null, serverNow: t }];
  },

  "POST /faction": async (req, body) => {
    const u = await authUser(req);
    if (await loadSettlement(u.id)) throw new HttpError(409, "faction_locked", "Frakcia je pre tento cyklus uzamknutá.");
    const faction = FACTIONS.find((f) => f.id === body.faction);
    if (!faction) throw new HttpError(400, "bad_faction", "Neznáma frakcia.");
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: rows, error } = await db.from("settlements").select("territory_x, territory_y");
      if (error) throw error;
      const territory = pickStartTerritory(cat, (rows ?? []).map((r) => ({ x: r.territory_x, y: r.territory_y })));
      const t = now();
      const s = createSettlement(cat, { id: crypto.randomUUID(), ownerId: u.id, name: `Osada ${u.username}`, faction: faction.id, territory, now: t });
      const { error: ie } = await db.from("settlements").insert({ id: s.id, owner_id: u.id, territory_x: territory.x, territory_y: territory.y, faction: faction.id, state: s, version: 1 });
      if (!ie) {
        await audit(u.id, s.id, { action: "create_settlement", faction: faction.id, territory });
        return [200, { settlement: s, serverNow: t }];
      }
      if (!/duplicate|unique/i.test(ie.message)) throw ie;
      if (await loadSettlement(u.id)) throw new HttpError(409, "faction_locked", "Frakcia je pre tento cyklus uzamknutá.");
    }
    throw new HttpError(503, "busy", "Server je zaneprázdnený. Skús znova.");
  },

  "POST /command": async (req, body) => {
    const u = await authUser(req);
    const commandId = String(body.commandId ?? "");
    if (!/^[A-Za-z0-9-]{8,64}$/.test(commandId)) throw new HttpError(400, "bad_command_id", "Chýba identifikátor príkazu.");
    const cmd = body.command as Command;
    if (!cmd || !COMMAND_TYPES.has(cmd.type)) throw new HttpError(400, "unknown_command", "Neznámy príkaz.");
    rateLimit("cmd:" + u.id, 120);
    for (let attempt = 0; attempt < 4; attempt++) {
      const { data: prev } = await db.from("processed_commands").select("status, body").eq("user_id", u.id).eq("command_id", commandId).maybeSingle();
      if (prev) return [prev.status as number, prev.body];
      const row = await loadSettlement(u.id);
      if (!row) throw new HttpError(409, "no_settlement", "Najprv si vyber frakciu.");
      const t = now();
      const before = stockUnits(settle(cat, structuredClone(row.s), t));
      const r = applyCommand(cat, row.s, cmd, t);
      let status: number, out: unknown;
      if (r.ok) {
        const { data: upd, error } = await db
          .from("settlements")
          .update({ state: r.settlement, version: row.version + 1, updated_at: new Date().toISOString() })
          .eq("owner_id", u.id)
          .eq("version", row.version)
          .select("id");
        if (error) throw error;
        if (!upd?.length) continue; // súbežná zmena – skús znova nad novým stavom
        status = 200;
        out = { ok: true, settlement: r.settlement, serverNow: t };
        const after = stockUnits(r.settlement);
        const delta = Object.fromEntries(
          Object.keys(after)
            .map((k) => [k, +((after as any)[k] - (before as any)[k]).toFixed(4)])
            .filter(([, v]) => v !== 0),
        );
        await audit(u.id, r.settlement.id, { commandId, command: cmd, ok: true, delta });
      } else {
        status = 409;
        out = { ok: false, error: r.error, serverNow: t };
        await audit(u.id, row.s.id, { commandId, command: cmd, ok: false, error: r.error.code });
      }
      await db.from("processed_commands").upsert({ user_id: u.id, command_id: commandId, status, body: out }, { onConflict: "user_id,command_id", ignoreDuplicates: true });
      return [status, out];
    }
    throw new HttpError(409, "conflict", "Stav osady sa práve zmenil. Skús znova.");
  },

  "GET /world": async (req) => {
    const u = await authUser(req);
    const mine = await loadSettlement(u.id);
    const radius = cat.rules.visibilityRadius;
    const c = mine?.s.territory ?? { x: Math.floor(cat.rules.worldSize / 2), y: Math.floor(cat.rules.worldSize / 2) };
    const { data: rows, error } = await db
      .from("settlements")
      .select("owner_id, territory_x, territory_y, faction")
      .gte("territory_x", c.x - radius).lte("territory_x", c.x + radius)
      .gte("territory_y", c.y - radius).lte("territory_y", c.y + radius);
    if (error) throw error;
    const ids = (rows ?? []).map((r) => r.owner_id);
    const { data: profs } = ids.length ? await db.from("profiles").select("id, username").in("id", ids) : { data: [] };
    const name = new Map((profs ?? []).map((p) => [p.id, p.username]));
    const territories = (rows ?? []).map((r) => ({
      x: r.territory_x, y: r.territory_y, faction: r.faction,
      owner: name.get(r.owner_id) ?? "?", settlementName: `Osada ${name.get(r.owner_id) ?? "?"}`, mine: r.owner_id === u.id,
    }));
    return [200, { seed: WORLD_SEED, worldSize: cat.rules.worldSize, center: c, radius, territories, serverNow: now() }];
  },

  "GET /admin/stats": async (req) => {
    const u = await authUser(req);
    if (!u.isAdmin) throw new HttpError(403, "forbidden", "Vyžaduje serverovú admin rolu.");
    const { data } = await db.from("settlements").select("id, owner_id, state");
    const t = now();
    const settlements = (data ?? []).map((r) => {
      const s = settle(cat, structuredClone(r.state as Settlement), t);
      return { id: r.id, population: s.population, stock: stockUnits(s), buildings: s.buildings.length, deaths: s.deaths, births: s.births };
    });
    return [200, { players: settlements.length, settlements, serverNow: t }];
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  const url = new URL(req.url);
  const path = url.pathname.replace(/^.*\/game/, "") || "/";
  const route = routes[`${req.method} ${path}`];
  if (!route) return json(404, { error: { code: "not_found", message: "Neznáma adresa." } });
  try {
    let body: any = {};
    if (req.method === "POST") {
      const text = await req.text();
      if (text.length > 16384) throw new HttpError(413, "too_large", "Požiadavka je príliš veľká.");
      try { body = text ? JSON.parse(text) : {}; } catch { throw new HttpError(400, "bad_json", "Neplatný JSON."); }
    }
    const [status, out] = await route(req, body);
    return json(status, out);
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: { code: e.code, message: e.message, details: e.details } });
    console.error(e);
    return json(500, { error: { code: "internal", message: "Chyba servera. Skús znova." } });
  }
});
