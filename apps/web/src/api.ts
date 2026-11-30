import type { Command, GameError, Settlement } from "@afterfall/engine";

const TOKEN_KEY = "afterfall.token";
const REFRESH_KEY = "afterfall.refresh";
const EXP_KEY = "afterfall.exp";

/** Online režim: Supabase (Edge Function "game" + Supabase Auth). Inak lokálny Node server na /api. */
const SB_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "");
const SB_KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
export const ONLINE = !!(SB_URL && SB_KEY);

const mem = new Map<string, string>();
function store(k: string, v: string | null) {
  if (v === null) mem.delete(k);
  else mem.set(k, v);
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* súkromné okno – ostane len v pamäti */
  }
}
function load(k: string): string | null {
  try {
    return localStorage.getItem(k) ?? mem.get(k) ?? null;
  } catch {
    return mem.get(k) ?? null;
  }
}

export function getToken(): string | null {
  return load(TOKEN_KEY);
}
export function setToken(t: string | null, refresh?: string | null, expiresAt?: number | null) {
  store(TOKEN_KEY, t);
  if (refresh !== undefined) store(REFRESH_KEY, refresh);
  if (expiresAt !== undefined) store(EXP_KEY, expiresAt ? String(expiresAt) : null);
  if (t === null) {
    store(REFRESH_KEY, null);
    store(EXP_KEY, null);
  }
}

async function authToken(grant: "password" | "refresh_token", body: unknown) {
  const res = await fetch(`${SB_URL}/auth/v1/token?grant_type=${grant}`, {
    method: "POST",
    headers: { apikey: SB_KEY!, "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!res) throw new ApiError(0, { code: "network", message: "Server nie je dostupný. Skontroluj pripojenie." });
  const d = await res.json().catch(() => ({}));
  if (!res.ok || !d.access_token) throw new ApiError(401, { code: "bad_credentials", message: "Nesprávny e-mail alebo heslo." });
  setToken(d.access_token, d.refresh_token, d.expires_at ?? null);
  return d.access_token as string;
}

let refreshing: Promise<string | null> | null = null;
async function refreshSession(): Promise<string | null> {
  const rt = load(REFRESH_KEY);
  if (!ONLINE || !rt) return null;
  refreshing ??= authToken("refresh_token", { refresh_token: rt }).catch(() => null).finally(() => (refreshing = null));
  return refreshing;
}

export class ApiError extends Error {
  constructor(public status: number, public error: GameError) {
    super(error.message);
  }
}

async function request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
  let token = getToken();
  if (ONLINE && token && Number(load(EXP_KEY) ?? 0) - 60 < Date.now() / 1000) token = (await refreshSession()) ?? token;
  const url = ONLINE ? `${SB_URL}/functions/v1/game${path.replace(/^\/api/, "").replace(/^\/auth/, "")}` : path;
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: {
        "content-type": "application/json",
        ...(ONLINE ? { apikey: SB_KEY! } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { code: "network", message: "Server nie je dostupný. Skontroluj pripojenie a skús znova." });
  }
  if (res.status === 401 && ONLINE && !retried && (await refreshSession())) return request<T>(method, path, body, true);
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* prázdna odpoveď */
  }
  if (!res.ok || data?.ok === false) {
    throw new ApiError(res.status, data?.error ?? { code: "http_" + res.status, message: `Chyba servera (${res.status}).` });
  }
  return data as T;
}

/** UUID aj mimo zabezpečeného kontextu (http v lokálnej sieti). */
export function newId(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export interface PublicUser {
  id: string;
  username: string;
  isAdmin: boolean;
}

export interface WorldResponse {
  seed: number;
  worldSize: number;
  center: { x: number; y: number };
  radius: number;
  territories: { x: number; y: number; owner: string; faction: string; settlementName: string; mine: boolean }[];
  serverNow: number;
}

export const api = {
  /** Registrácia + prihlásenie. Online: meno, e-mail, heslo. Lokálne: meno, heslo. */
  register: async (username: string, password: string, acceptTerms: boolean, email = "") => {
    if (ONLINE) {
      await request<{ ok: true }>("POST", "/api/register", { username, email, password, acceptTerms });
      await authToken("password", { email, password });
      return;
    }
    const r = await request<{ token: string; user: PublicUser }>("POST", "/api/auth/register", { username, password, acceptTerms });
    setToken(r.token);
  },
  /** Online sa prihlasuje e-mailom, lokálne menom. */
  login: async (login: string, password: string) => {
    if (ONLINE) {
      await authToken("password", { email: login.trim().toLowerCase(), password });
      return;
    }
    const r = await request<{ token: string; user: PublicUser }>("POST", "/api/auth/login", { username: login, password });
    setToken(r.token);
  },
  logout: async () => {
    if (ONLINE) {
      const t = getToken();
      if (t) await fetch(`${SB_URL}/auth/v1/logout`, { method: "POST", headers: { apikey: SB_KEY!, authorization: `Bearer ${t}` } }).catch(() => {});
      return;
    }
    await request<{ ok: true }>("POST", "/api/auth/logout");
  },
  me: () => request<{ user: PublicUser; settlement: Settlement | null; serverNow: number }>("GET", "/api/me"),
  chooseFaction: (faction: string) => request<{ settlement: Settlement; serverNow: number }>("POST", "/api/faction", { faction }),
  command: (command: Command, commandId = newId()) =>
    request<{ ok: true; settlement: Settlement; serverNow: number }>("POST", "/api/command", { commandId, command }),
  world: () => request<WorldResponse>("GET", "/api/world"),
  health: () => request<{ ok: true; serverNow: number }>("GET", "/api/health"),
};
