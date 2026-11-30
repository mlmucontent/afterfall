import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname, join, normalize, resolve } from "node:path";
import {
  CATALOG,
  type Catalog,
  type Command,
  FACTIONS,
  applyCommand,
  clone,
  createSettlement,
  pickStartTerritory,
  settle,
  stockUnits,
} from "@afterfall/engine";
import type { Store, User } from "./store.ts";

export interface AppOptions {
  store: Store;
  catalog?: Catalog;
  now?: () => number;
  staticDir?: string;
  adminUsers?: string[];
  worldSeed?: number;
}

class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
  }
}

const SESSION_DAYS = 30;
const MAX_BODY = 16 * 1024;
const COMMAND_TYPES = new Set(["place", "cancel", "upgrade", "move", "setWorkers", "setPriority", "setPaused", "unlockParcel"]);

function hashPassword(password: string, salt: string) {
  return scryptSync(password, salt, 32).toString("hex");
}
function sha256(s: string) {
  return createHash("sha256").update(s).digest("hex");
}

/** Jednoduchý rate limit podľa IP a kľúča (prihlásenie / registrácia). */
class RateLimiter {
  private hits = new Map<string, number[]>();
  constructor(private limit: number, private windowMs: number) {}
  check(key: string, nowMs: number) {
    const arr = (this.hits.get(key) ?? []).filter((t) => nowMs - t < this.windowMs);
    if (arr.length >= this.limit) return false;
    arr.push(nowMs);
    this.hits.set(key, arr);
    return true;
  }
}

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".webmanifest": "application/manifest+json",
  ".woff2": "font/woff2",
};

export function createApp(opts: AppOptions) {
  const store = opts.store;
  const cat = opts.catalog ?? CATALOG;
  const now = opts.now ?? (() => Math.floor(Date.now() / 1000));
  const admins = new Set((opts.adminUsers ?? []).map((u) => u.toLowerCase()));
  const seed = opts.worldSeed ?? 1337;
  const authLimiter = new RateLimiter(20, 60_000);
  const db = () => store.db;

  function send(res: ServerResponse, status: number, body: unknown) {
    const data = JSON.stringify(body);
    res.writeHead(status, {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    });
    res.end(data);
  }

  async function readBody(req: IncomingMessage): Promise<any> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req) {
      size += (c as Buffer).length;
      if (size > MAX_BODY) throw new HttpError(413, "too_large", "Požiadavka je príliš veľká.");
      chunks.push(c as Buffer);
    }
    if (!chunks.length) return {};
    try {
      return JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new HttpError(400, "bad_json", "Neplatný JSON.");
    }
  }

  function publicUser(u: User) {
    return { id: u.id, username: u.username, isAdmin: u.isAdmin };
  }

  function issueSession(u: User) {
    const token = randomBytes(32).toString("hex");
    db().sessions[sha256(token)] = { userId: u.id, expiresAt: now() + SESSION_DAYS * 86400 };
    return token;
  }

  function auth(req: IncomingMessage): User {
    const h = req.headers.authorization ?? "";
    const token = h.startsWith("Bearer ") ? h.slice(7) : "";
    const sess = token ? db().sessions[sha256(token)] : undefined;
    if (!sess || sess.expiresAt < now()) throw new HttpError(401, "unauthorized", "Prihlás sa znova.");
    const u = db().users[sess.userId];
    if (!u) throw new HttpError(401, "unauthorized", "Prihlás sa znova.");
    return u;
  }

  function settlementOf(u: User) {
    const id = db().settlementByUser[u.id];
    return id ? db().settlements[id] : undefined;
  }

  /** Prepočíta osadu na aktuálny čas (deterministicky, idempotentne). */
  function currentSettlement(u: User) {
    const s = settlementOf(u);
    if (!s) return undefined;
    settle(cat, s, now());
    return s;
  }

  function ip(req: IncomingMessage) {
    return req.socket.remoteAddress ?? "?";
  }

  const routes: Record<string, (req: IncomingMessage, body: any) => [number, unknown]> = {
    "GET /api/health": () => [200, { ok: true, serverNow: now() }],

    "GET /api/catalog": () => [200, { catalog: cat, factions: FACTIONS }],

    "POST /api/auth/register": (req, body) => {
      if (!authLimiter.check("reg:" + ip(req), now() * 1000)) throw new HttpError(429, "rate_limited", "Príliš veľa pokusov. Skús o minútu.");
      const username = String(body.username ?? "").trim();
      const password = String(body.password ?? "");
      if (!/^[A-Za-z0-9_.-]{3,20}$/.test(username))
        throw new HttpError(400, "bad_username", "Meno musí mať 3–20 znakov (písmená, čísla, _ . -).");
      if (password.length < 8) throw new HttpError(400, "weak_password", "Heslo musí mať aspoň 8 znakov.");
      if (body.acceptTerms !== true) throw new HttpError(400, "terms", "Treba súhlasiť s podmienkami a zásadami ochrany súkromia.");
      const key = username.toLowerCase();
      if (db().usernames[key]) throw new HttpError(409, "username_taken", "Toto meno je obsadené.");
      const salt = randomBytes(16).toString("hex");
      db().counter++;
      const u: User = {
        id: `u${db().counter}`,
        username,
        salt,
        passHash: hashPassword(password, salt),
        createdAt: now(),
        isAdmin: admins.has(key),
      };
      db().users[u.id] = u;
      db().usernames[key] = u.id;
      const token = issueSession(u);
      store.save();
      store.audit({ at: now(), userId: u.id, action: "register" });
      return [200, { token, user: publicUser(u) }];
    },

    "POST /api/auth/login": (req, body) => {
      if (!authLimiter.check("login:" + ip(req), now() * 1000)) throw new HttpError(429, "rate_limited", "Príliš veľa pokusov. Skús o minútu.");
      const key = String(body.username ?? "").trim().toLowerCase();
      const id = db().usernames[key];
      const u = id ? db().users[id] : undefined;
      const given = Buffer.from(hashPassword(String(body.password ?? ""), u?.salt ?? "x"), "hex");
      const ok = u && timingSafeEqual(given, Buffer.from(u.passHash, "hex"));
      if (!ok) throw new HttpError(401, "bad_credentials", "Nesprávne meno alebo heslo.");
      u.isAdmin = admins.has(key);
      const token = issueSession(u);
      store.save();
      return [200, { token, user: publicUser(u) }];
    },

    "POST /api/auth/logout": (req) => {
      const h = req.headers.authorization ?? "";
      if (h.startsWith("Bearer ")) delete db().sessions[sha256(h.slice(7))];
      store.save();
      return [200, { ok: true }];
    },

    "GET /api/me": (req) => {
      const u = auth(req);
      return [200, { user: publicUser(u), settlement: currentSettlement(u) ?? null, serverNow: now() }];
    },

    "POST /api/faction": (req, body) => {
      const u = auth(req);
      if (settlementOf(u)) throw new HttpError(409, "faction_locked", "Frakcia je pre tento cyklus uzamknutá.");
      const faction = FACTIONS.find((f) => f.id === body.faction);
      if (!faction) throw new HttpError(400, "bad_faction", "Neznáma frakcia.");
      const taken = Object.values(db().settlements).map((s) => s.territory);
      const territory = pickStartTerritory(cat, taken);
      db().counter++;
      const s = createSettlement(cat, {
        id: `s${db().counter}`,
        ownerId: u.id,
        name: `Osada ${u.username}`,
        faction: faction.id,
        territory,
        now: now(),
      });
      db().settlements[s.id] = s;
      db().settlementByUser[u.id] = s.id;
      store.save();
      store.audit({ at: now(), userId: u.id, action: "create_settlement", faction: faction.id, territory });
      return [200, { settlement: s, serverNow: now() }];
    },

    "POST /api/command": (req, body) => {
      const u = auth(req);
      const commandId = String(body.commandId ?? "");
      if (!/^[A-Za-z0-9-]{8,64}$/.test(commandId)) throw new HttpError(400, "bad_command_id", "Chýba identifikátor príkazu.");
      const processed = (db().processed[u.id] ??= []);
      const prev = processed.find((p) => p.id === commandId);
      if (prev) return [prev.status, prev.body]; // idempotencia: opakovaný príkaz vráti pôvodný výsledok
      const cmd = body.command as Command;
      if (!cmd || !COMMAND_TYPES.has(cmd.type)) throw new HttpError(400, "unknown_command", "Neznámy príkaz.");
      const s = settlementOf(u);
      if (!s) throw new HttpError(409, "no_settlement", "Najprv si vyber frakciu.");
      const t = now();
      const before = stockUnits(settle(cat, s, t));
      const r = applyCommand(cat, s, cmd, t);
      let status: number, out: unknown;
      if (r.ok) {
        db().settlements[s.id] = r.settlement;
        status = 200;
        out = { ok: true, settlement: r.settlement, serverNow: t };
        const after = stockUnits(r.settlement);
        const delta = Object.fromEntries(
          Object.keys(after)
            .map((k) => [k, +(after[k as keyof typeof after] - before[k as keyof typeof before]).toFixed(4)])
            .filter(([, v]) => v !== 0),
        );
        store.audit({ at: t, userId: u.id, settlementId: s.id, commandId, command: cmd, ok: true, delta });
      } else {
        status = 409;
        out = { ok: false, error: r.error, serverNow: t };
        store.audit({ at: t, userId: u.id, settlementId: s.id, commandId, command: cmd, ok: false, error: r.error.code });
      }
      processed.push({ id: commandId, at: t, status, body: out });
      if (processed.length > 200) processed.splice(0, processed.length - 200);
      store.save();
      return [status, out];
    },

    "GET /api/world": (req) => {
      const u = auth(req);
      const mine = settlementOf(u);
      const radius = cat.rules.visibilityRadius;
      const center = mine?.territory ?? { x: Math.floor(cat.rules.worldSize / 2), y: Math.floor(cat.rules.worldSize / 2) };
      // Hráč vidí iba okolie svojej osady (gdd-v1 §4.3).
      const territories = Object.values(db().settlements)
        .filter((s) => Math.abs(s.territory.x - center.x) <= radius && Math.abs(s.territory.y - center.y) <= radius)
        .map((s) => ({
          x: s.territory.x,
          y: s.territory.y,
          owner: db().users[s.ownerId]?.username ?? "?",
          faction: s.faction,
          settlementName: s.name,
          mine: s.ownerId === u.id,
        }));
      return [200, { seed, worldSize: cat.rules.worldSize, center, radius, territories, serverNow: now() }];
    },

    "GET /api/admin/stats": (req) => {
      const u = auth(req);
      if (!u.isAdmin) throw new HttpError(403, "forbidden", "Vyžaduje serverovú admin rolu.");
      const t = now();
      const settlements = Object.values(db().settlements).map((s) => {
        const c = settle(cat, clone(s), t);
        return { id: s.id, owner: db().users[s.ownerId]?.username, population: c.population, stock: stockUnits(c), buildings: c.buildings.length, jobs: c.jobs.length };
      });
      return [200, { players: Object.keys(db().users).length, settlements, serverNow: t }];
    },
  };

  function serveStatic(req: IncomingMessage, res: ServerResponse): boolean {
    if (!opts.staticDir || req.method !== "GET") return false;
    const root = resolve(opts.staticDir);
    const url = new URL(req.url ?? "/", "http://x");
    let file = normalize(join(root, decodeURIComponent(url.pathname)));
    if (!file.startsWith(root)) return false;
    if (!existsSync(file) || statSync(file).isDirectory()) file = join(root, "index.html");
    if (!existsSync(file)) return false;
    const type = MIME[extname(file)] ?? "application/octet-stream";
    const immutable = file.includes(`${join(root, "assets")}`);
    res.writeHead(200, { "content-type": type, "cache-control": immutable ? "public, max-age=31536000, immutable" : "no-cache" });
    res.end(readFileSync(file));
    return true;
  }

  return async function handler(req: IncomingMessage, res: ServerResponse) {
    const url = new URL(req.url ?? "/", "http://x");
    const key = `${req.method} ${url.pathname}`;
    const route = routes[key];
    if (!route) {
      if (url.pathname.startsWith("/api/")) return send(res, 404, { error: { code: "not_found", message: "Neznáma adresa." } });
      if (serveStatic(req, res)) return;
      return send(res, 404, { error: { code: "not_found", message: "Webový klient nie je zostavený. Spusti npm run build." } });
    }
    try {
      const body = req.method === "POST" ? await readBody(req) : {};
      const [status, out] = route(req, body);
      send(res, status, out);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, { error: { code: e.code, message: e.message, details: e.details } });
      console.error(e);
      send(res, 500, { error: { code: "internal", message: "Chyba servera. Skús znova." } });
    }
  };
}
