import type { Command, GameError, Settlement } from "@afterfall/engine";

const TOKEN_KEY = "afterfall.token";

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return memToken;
  }
}
let memToken: string | null = null;
export function setToken(t: string | null) {
  memToken = t;
  try {
    if (t) localStorage.setItem(TOKEN_KEY, t);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* súkromné okno – token ostane len v pamäti */
  }
}

export class ApiError extends Error {
  constructor(public status: number, public error: GameError) {
    super(error.message);
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { code: "network", message: "Server nie je dostupný. Skontroluj pripojenie a skús znova." });
  }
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
  register: (username: string, password: string, acceptTerms: boolean) =>
    request<{ token: string; user: PublicUser }>("POST", "/api/auth/register", { username, password, acceptTerms }),
  login: (username: string, password: string) => request<{ token: string; user: PublicUser }>("POST", "/api/auth/login", { username, password }),
  logout: () => request<{ ok: true }>("POST", "/api/auth/logout"),
  me: () => request<{ user: PublicUser; settlement: Settlement | null; serverNow: number }>("GET", "/api/me"),
  chooseFaction: (faction: string) => request<{ settlement: Settlement; serverNow: number }>("POST", "/api/faction", { faction }),
  command: (command: Command, commandId = newId()) =>
    request<{ ok: true; settlement: Settlement; serverNow: number }>("POST", "/api/command", { commandId, command }),
  world: () => request<WorldResponse>("GET", "/api/world"),
  health: () => request<{ ok: true; serverNow: number }>("GET", "/api/health"),
};
