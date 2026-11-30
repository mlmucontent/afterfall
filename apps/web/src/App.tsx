import type { Settlement } from "@afterfall/engine";
import { useCallback, useEffect, useState } from "react";
import { ApiError, type PublicUser, api, getToken, setToken } from "./api.ts";
import { AuthScreen } from "./ui/AuthScreen.tsx";
import { FactionScreen } from "./ui/FactionScreen.tsx";
import { Game } from "./ui/Game.tsx";

type State =
  | { kind: "loading" }
  | { kind: "offline"; message: string }
  | { kind: "auth" }
  | { kind: "faction"; user: PublicUser }
  | { kind: "game"; user: PublicUser; settlement: Settlement; serverNow: number };

export function App() {
  const [st, setSt] = useState<State>({ kind: getToken() ? "loading" : "auth" });

  const load = useCallback(async () => {
    if (!getToken()) return setSt({ kind: "auth" });
    setSt({ kind: "loading" });
    try {
      const me = await api.me();
      setSt(me.settlement ? { kind: "game", user: me.user, settlement: me.settlement, serverNow: me.serverNow } : { kind: "faction", user: me.user });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) {
        setToken(null);
        setSt({ kind: "auth" });
      } else setSt({ kind: "offline", message: e instanceof ApiError ? e.error.message : "Server nie je dostupný." });
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const logout = useCallback(() => {
    api.logout().catch(() => {});
    setToken(null);
    setSt({ kind: "auth" });
  }, []);

  switch (st.kind) {
    case "loading":
      return <div className="screen-center"><p className="muted">Načítavam osadu…</p></div>;
    case "offline":
      return (
        <div className="screen-center">
          <div className="auth-card">
            <h2>Bez spojenia</h2>
            <p className="error">{st.message}</p>
            <button className="btn primary" onClick={load}>Skúsiť znova</button>
          </div>
        </div>
      );
    case "auth":
      return <AuthScreen onAuthed={() => void load()} />;
    case "faction":
      return <FactionScreen onLogout={logout} onChosen={(s, now) => setSt({ kind: "game", user: st.user, settlement: s, serverNow: now })} />;
    case "game":
      return <Game user={st.user} initial={st.settlement} serverNow0={st.serverNow} onLogout={logout} />;
  }
}
