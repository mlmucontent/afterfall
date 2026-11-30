import { useState } from "react";
import { ApiError, ONLINE, api } from "../api.ts";

export function AuthScreen({ onAuthed }: { onAuthed: () => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [terms, setTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validUser = /^[A-Za-z0-9_.-]{3,20}$/.test(username.trim());
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  const needEmail = ONLINE;
  const needName = !ONLINE || mode === "register";
  const validPass = password.length >= 8;
  const disabledReason =
    needName && !username ? "Zadaj meno." :
    needName && mode === "register" && !validUser ? "Meno: 3–20 znakov (písmená, čísla, _ . -)." :
    needEmail && !validEmail ? "Zadaj platný e-mail." :
    !password ? "Zadaj heslo." :
    mode === "register" && !validPass ? "Heslo musí mať aspoň 8 znakov." :
    mode === "register" && !terms ? "Potvrď súhlas s podmienkami." : null;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (disabledReason || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") await api.login(ONLINE ? email : username.trim(), password);
      else await api.register(username.trim(), password, terms, email.trim().toLowerCase());
      onAuthed();
    } catch (err) {
      setError(err instanceof ApiError ? err.error.message : "Neznáma chyba.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen-center">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">▲</span>
          <h1>AFTERFALL</h1>
          <p className="muted">Svet po protokole ECLIPSE. Postav osadu, ktorá prežije.</p>
        </div>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={mode === "login"} className={mode === "login" ? "on" : ""} onClick={() => { setMode("login"); setError(null); }}>Prihlásiť sa</button>
          <button role="tab" aria-selected={mode === "register"} className={mode === "register" ? "on" : ""} onClick={() => { setMode("register"); setError(null); }}>Vytvoriť účet</button>
        </div>
        <form onSubmit={submit} className="form">
          {needName && (
            <label>
              <span>{ONLINE ? "Herné meno" : "Používateľské meno"}</span>
              <input autoComplete={ONLINE ? "nickname" : "username"} value={username} onChange={(e) => setUsername(e.target.value)} maxLength={20} />
            </label>
          )}
          {needEmail && (
            <label>
              <span>E-mail</span>
              <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
          )}
          <label>
            <span>Heslo</span>
            <input type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          {mode === "register" && (
            <label className="check">
              <input type="checkbox" checked={terms} onChange={(e) => setTerms(e.target.checked)} />
              <span>Súhlasím s podmienkami hry a zásadami ochrany súkromia (ukladáme len herné meno, e-mail a heslo v zašifrovanej podobe; nič neposielame tretím stranám).</span>
            </label>
          )}
          {error && <div className="error" role="alert">{error}</div>}
          <button className="btn primary big" type="submit" disabled={!!disabledReason || busy}>
            {busy ? "Prebieha…" : mode === "login" ? "Prihlásiť" : "Vytvoriť účet"}
          </button>
          {disabledReason && <div className="hint">{disabledReason}</div>}
          {mode === "login" && <div className="hint">{ONLINE ? "Zabudnuté heslo: obnova e-mailom príde v ďalšej verzii." : "Lokálny server – prihlásenie menom."}</div>}
        </form>
      </div>
    </div>
  );
}
