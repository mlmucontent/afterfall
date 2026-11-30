import { FACTIONS, RESOURCES, RESOURCE_INFO, type Settlement, TERRAIN_INFO, riskAt, terrainAt } from "@afterfall/engine";
import { useEffect, useState } from "react";
import { ApiError, type PublicUser, type WorldResponse, api } from "../api.ts";
import { REASON_TEXT, REASON_TONE, type View, cat, fmt, fmtDuration, fmtInt, fmtSigned } from "../view.ts";
import { Icon } from "./icons.tsx";
import { TYPE_STYLE } from "./SettlementMap.tsx";

export function EconomyPage({ s, view, onOpenBuilding }: { s: Settlement; view: View; onOpenBuilding: (id: string) => void }) {
  const producers = s.buildings.filter((b) => cat.buildings[b.type].levels[b.level - 1]?.recipe);
  return (
    <div className="page">
      <h2>Ekonomika</h2>
      <section className="card">
        <div className="row between"><h3>Sklad</h3><span>{fmtInt(view.occ)} / {fmtInt(view.cap)}</span></div>
        <div className={"bar big" + (view.occRatio >= 0.95 ? " bad" : view.occRatio >= 0.9 ? " warn" : "")}><div style={{ width: `${Math.min(100, view.occRatio * 100)}%` }} /></div>
        <p className="small muted">Kapacita je spoločná pre všetky suroviny; mince sú v peňaženke. Pri 90 % varovanie, pri 95 % sa zastaví Voliteľná výroba, pri 100 % výroba stojí – nič sa nestratí.</p>
      </section>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Zdroj</th><th>Zásoba</th><th className="col-detail">Výroba/deň</th><th className="col-detail">Spotreba/deň</th><th>Bilancia/deň</th></tr></thead>
          <tbody>
            {[...RESOURCES, "coins" as const].map((r) => {
              if (r === "gold_ore" && view.stock.gold_ore === 0 && !(view.produced.gold_ore ?? 0)) return null;
              const prod = (view.produced[r] ?? 0) / 86400, cons = (view.consumed[r] ?? 0) / 86400;
              return (
                <tr key={r}>
                  <td><Icon name={r} size={15} /> {RESOURCE_INFO[r].name}</td>
                  <td>{fmtInt(view.stock[r])}</td>
                  <td className="col-detail">{fmt(prod, 1)}</td>
                  <td className="col-detail">{fmt(cons, 1)}</td>
                  <td className={view.net[r] < -1e-9 ? "bad" : view.net[r] > 1e-9 ? "ok" : ""}>{fmtSigned(view.net[r])}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <section className="card">
        <h3>Pracovná sila</h3>
        <p>Obyvatelia {view.population} / bývanie {view.housing} · pracuje {view.workersUsed} · voľní {view.workersFree}</p>
        <p className="small">{view.nextDeathSec !== null ? <span className="bad">Hladomor: ďalší obyvateľ zomrie o {fmtDuration(view.nextDeathSec)}.</span> : view.growthBlock ? <span className="muted">Rast stojí: {view.growthBlock}</span> : <span className="ok">Ďalší obyvateľ príde o {fmtDuration(view.nextArrivalSec ?? 0)}.</span>}</p>
        <p className="small muted">Prišlo {s.births ?? 0} · zomrelo {s.deaths ?? 0}. Obyvatelia prichádzajú, kým je voľné bývanie a zásoby jedla aj vody aspoň na 3 dni. Bez jedla či vody umierajú postupne; zakladatelia (2) prežijú vždy. Prideľovanie práce je automatické: Kritická → Dôležitá → Voliteľná.</p>
        {producers.length === 0 && <p className="muted">Zatiaľ nemáš žiadnu výrobnú budovu. Začni farmou, studňou a filtráciou.</p>}
        <ul className="list">
          {producers.map((b) => {
            const rs = view.reason[b.id] ?? "not_active";
            return (
              <li key={b.id}>
                <button className="list-btn" onClick={() => onOpenBuilding(b.id)}>
                  <span className="swatch" style={{ background: TYPE_STYLE[b.type]?.color }} />
                  <span className="grow">{cat.buildings[b.type].name}<span className="sub">{b.status === "active" ? REASON_TEXT[rs] : "Mimo prevádzky"}</span></span>
                  <span className={"dot tone-" + (b.status === "active" ? REASON_TONE[rs] : "idle")} />
                  <span>{view.alloc[b.id] ?? 0}/{b.workersTarget}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

export function EventsPage({ s, view, onOpenBuilding, onBuild }: { s: Settlement; view: View; onOpenBuilding: (id: string) => void; onBuild: () => void }) {
  const [filter, setFilter] = useState<"all" | "critical" | "important" | "info">("all");
  const alerts = view.alerts.filter((a) => filter === "all" || a.level === filter);
  return (
    <div className="page">
      <h2>Udalosti</h2>
      <div className="seg">
        {(["all", "critical", "important", "info"] as const).map((f) => (
          <button key={f} className={filter === f ? "on" : ""} onClick={() => setFilter(f)}>{{ all: "Všetko", critical: "Kritické", important: "Dôležité", info: "Info" }[f]}</button>
        ))}
      </div>
      <h3>Aktuálne upozornenia</h3>
      {alerts.length === 0 && <p className="muted">Žiadne upozornenia v tejto kategórii.</p>}
      <ul className="list">
        {alerts.map((a, i) => (
          <li key={i}>
            <button className={"list-btn alert-" + a.level} onClick={() => (a.buildingId ? onOpenBuilding(a.buildingId) : a.action === "build" ? onBuild() : undefined)}>
              <span className={"dot lvl-" + a.level} />
              <span className="grow">{a.text}</span>
            </button>
          </li>
        ))}
      </ul>
      <h3>História</h3>
      {s.events.length === 0 && <p className="muted">Zatiaľ sa nič nestalo. Dokončené stavby a zmeny zásob sa zobrazia tu.</p>}
      <ul className="list">
        {[...s.events].reverse().map((e, i) => (
          <li key={i} className="event"><span className="muted small">{new Date(e.at * 1000).toLocaleString("sk-SK")}</span> {e.text}</li>
        ))}
      </ul>
    </div>
  );
}

export function WorldPage({ s }: { s: Settlement }) {
  const [world, setWorld] = useState<WorldResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sel, setSel] = useState<{ x: number; y: number } | null>(s.territory);
  const [center, setCenter] = useState(s.territory);
  const [qx, setQx] = useState(String(s.territory.x));
  const [qy, setQy] = useState(String(s.territory.y));

  const load = () => {
    setError(null);
    api.world().then(setWorld).catch((e) => setError(e instanceof ApiError ? e.error.message : "Chyba."));
  };
  useEffect(load, []);

  if (error) return <div className="page"><div className="error">{error}</div><button className="btn" onClick={load}>Skúsiť znova</button></div>;
  if (!world) return <div className="page"><p className="muted">Načítavam mapu sveta…</p></div>;

  const span = 7;
  const known = (x: number, y: number) => Math.abs(x - s.territory.x) <= world.radius && Math.abs(y - s.territory.y) <= world.radius;
  const owner = (x: number, y: number) => world.territories.find((t) => t.x === x && t.y === y);
  const cells = [];
  for (let y = center.y - span; y <= center.y + span; y++)
    for (let x = center.x - span; x <= center.x + span; x++) {
      if (x < 0 || y < 0 || x >= world.worldSize || y >= world.worldSize) { cells.push(<div key={`${x},${y}`} className="cell void" />); continue; }
      const k = known(x, y), o = owner(x, y);
      cells.push(
        <button key={`${x},${y}`} className={`cell t-${k ? terrainAt(world.seed, x, y) : "unknown"}${o ? (o.mine ? " mine" : " other") : ""}${sel?.x === x && sel?.y === y ? " sel" : ""}`}
          onClick={() => setSel({ x, y })} aria-label={`Územie ${x}, ${y}`}>
          {o && <span className="cell-mark">{o.mine ? "★" : "●"}</span>}
        </button>,
      );
    }
  const selKnown = sel && known(sel.x, sel.y);
  const selOwner = sel && owner(sel.x, sel.y);
  const go = () => {
    const x = Math.round(Number(qx)), y = Math.round(Number(qy));
    if (Number.isFinite(x) && Number.isFinite(y)) setCenter({ x: Math.max(0, Math.min(world.worldSize - 1, x)), y: Math.max(0, Math.min(world.worldSize - 1, y)) });
  };

  return (
    <div className="page">
      <h2>Mapa sveta</h2>
      <div className="row gap wrap">
        <label className="inline">X <input inputMode="numeric" value={qx} onChange={(e) => setQx(e.target.value)} /></label>
        <label className="inline">Y <input inputMode="numeric" value={qy} onChange={(e) => setQy(e.target.value)} /></label>
        <button className="btn" onClick={go}>Prejsť</button>
        <button className="btn ghost" onClick={() => { setCenter(s.territory); setSel(s.territory); }}>Moja osada</button>
      </div>
      <div className="world-grid" style={{ gridTemplateColumns: `repeat(${span * 2 + 1}, 1fr)` }}>{cells}</div>
      <p className="small muted">Vidíš okruh {world.radius} území okolo svojej osady. Neznáme územie neodhaľuje zdroje ani hrozby – na to budú expedície (P2).</p>
      {sel && (
        <section className="card">
          <h3>Územie [{sel.x}, {sel.y}]</h3>
          {selKnown ? (
            <dl className="kv">
              <dt>Terén</dt><dd>{TERRAIN_INFO[terrainAt(world.seed, sel.x, sel.y)]}</dd>
              <dt>Riziko</dt><dd>{"▲".repeat(riskAt(world.seed, sel.x, sel.y))}<span className="muted">{"▲".repeat(5 - riskAt(world.seed, sel.x, sel.y))}</span> <span className="small muted">(informačné)</span></dd>
              <dt>Vlastník</dt><dd>{selOwner ? `${selOwner.owner} – ${FACTIONS.find((f) => f.id === selOwner.faction)?.name ?? ""}${selOwner.mine ? " (ty)" : ""}` : "Nikto"}</dd>
              <dt>Stav prieskumu</dt><dd>Okolie osady</dd>
            </dl>
          ) : (
            <p className="muted">Neznáme územie. Vlastník, zdroje ani riziko nie sú známe.</p>
          )}
          <div className="actions">
            {["Preskúmať", "Rokovať", "Kolonizovať", "Poslať armádu"].map((a) => (
              <div key={a}><button className="btn" disabled>{a}</button></div>
            ))}
            <div className="reason">Expedície, diplomacia a kolonizácia patria do fáz P2–P3. Tlačidlá sa sprístupnia s ich pravidlami.</div>
          </div>
        </section>
      )}
    </div>
  );
}

export function ProfilePage({ user, s, onLogout }: { user: PublicUser; s: Settlement; onLogout: () => void }) {
  const f = FACTIONS.find((x) => x.id === s.faction);
  return (
    <div className="page">
      <h2>Profil</h2>
      <section className="card">
        <dl className="kv">
          <dt>Hráč</dt><dd>{user.username}{user.isAdmin ? " (admin)" : ""}</dd>
          <dt>Frakcia</dt><dd>{f?.name}</dd>
          <dt>Osada</dt><dd>{s.name} · územie [{s.territory.x}, {s.territory.y}]</dd>
          <dt>Založená</dt><dd>{new Date(s.createdAt * 1000).toLocaleString("sk-SK")}</dd>
        </dl>
      </section>
      <section className="card">
        <h3>Nastavenia</h3>
        <div className="row between"><span>Jazyk</span><div className="seg"><button className="on">Slovenčina</button><button disabled title="Pripravuje sa">English</button></div></div>
        <p className="small muted">Anglický preklad pribudne neskôr. Zvuk a grafické nastavenia prídu s 2.5D grafikou.</p>
      </section>
      <section className="card">
        <h3>Ďalšie časti hry</h3>
        <ul className="list">
          {[["Trh", "P2 – trh, ponuky, escrow"], ["Armáda", "P3 – jednotky, pohyb, boj"], ["Diplomacia", "P2 – spolky a dohody"]].map(([n, r]) => (
            <li key={n}><button className="list-btn" disabled><span className="grow">{n}<span className="sub">{r}</span></span></button></li>
          ))}
        </ul>
      </section>
      <button className="btn danger" onClick={onLogout}>Odhlásiť sa</button>
    </div>
  );
}
