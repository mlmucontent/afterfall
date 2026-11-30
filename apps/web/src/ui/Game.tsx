import { type Settlement, canPlaceType, checkPlacement, footprint, RESOURCE_INFO } from "@afterfall/engine";
import { useCallback, useState } from "react";
import type { PublicUser } from "../api.ts";
import { useGame } from "../useGame.ts";
import { cat, computeView, fmt, fmtDuration, fmtInt, fmtSigned, nextStep } from "../view.ts";
import { Icon } from "./icons.tsx";
import { Modal } from "./Modal.tsx";
import { BuildMenu, BuildingPanel, ConfirmBuild, ParcelPanel, PlacementBar, QueueStrip } from "./panels.tsx";
import { EconomyPage, EventsPage, ProfilePage, WorldPage } from "./pages.tsx";
import { SettlementMap } from "./SettlementMap.tsx";

type Tab = "settlement" | "economy" | "map" | "events" | "profile";
interface Placement { mode: "build" | "move"; type: string; buildingId?: string; level: number; x: number; y: number; rotated: boolean }

function firstFreeSpot(s: Settlement, type: string, level: number, rotated: boolean, ignore?: string) {
  const f = footprint(cat, type, level, rotated);
  const { from, to } = cat.rules.startUnlockedParcels;
  const p = cat.rules.parcelModules;
  for (let y = from * p; y <= (to + 1) * p - f.h; y++)
    for (let x = from * p; x <= (to + 1) * p - f.w; x++)
      if (checkPlacement(cat, s, { x, y, w: f.w, h: f.h }, ignore).ok) return { x, y };
  return { x: from * p, y: from * p };
}

export function Game({ user, initial, serverNow0, onLogout }: { user: PublicUser; initial: Settlement; serverNow0: number; onLogout: () => void }) {
  const g = useGame(initial, serverNow0, onLogout);
  const s = g.settlement;
  const now = g.serverNow();
  const view = computeView(s);
  const [tab, setTab] = useState<Tab>("settlement");
  const [sheet, setSheet] = useState<null | "build" | { building: string } | { parcel: [number, number] }>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);
  const [confirmBuild, setConfirmBuild] = useState(false);
  const [about, setAbout] = useState(false);

  const openBuilding = useCallback((id: string) => { setTab("settlement"); setPlacement(null); setSheet({ building: id }); }, []);
  const openBuild = useCallback(() => { setTab("settlement"); setPlacement(null); setSheet("build"); }, []);

  const pf = placement ? footprint(cat, placement.type, placement.level, placement.rotated) : null;
  const pCheck = placement && pf ? checkPlacement(cat, s, { x: placement.x, y: placement.y, w: pf.w, h: pf.h }, placement.buildingId) : null;
  const typeBlock = placement?.mode === "build" ? canPlaceType(cat, s, placement.type) : null;
  const placeReason = typeBlock?.message ?? (pCheck && !pCheck.ok ? pCheck.message! : null);

  async function confirmPlacement() {
    if (!placement) return;
    if (placement.mode === "build") return setConfirmBuild(true);
    const ok = await g.send({ type: "move", buildingId: placement.buildingId!, x: placement.x, y: placement.y, rotated: placement.rotated }, "Presun zaradený do fronty");
    if (ok) { setSheet({ building: placement.buildingId! }); setPlacement(null); }
  }

  async function doBuild() {
    if (!placement) return;
    const ok = await g.send({ type: "place", buildingType: placement.type, x: placement.x, y: placement.y, rotated: placement.rotated }, `${cat.buildings[placement.type].name}: stavba zaradená`);
    setConfirmBuild(false);
    if (ok) setPlacement(null);
  }

  const step = nextStep(s);
  const topRes = ["coins", "wood", "stone", "iron", "raw_water", "clean_water", "food"] as const;
  const critical = view.alerts.filter((a) => a.level === "critical").length;

  return (
    <div className="game">
      <header className="topbar">
        <button className="logo" onClick={() => setAbout(true)} aria-label="Prehľad sveta">▲ <span>AFTERFALL</span></button>
        <div className="res-bar">
          {topRes.map((r) => (
            <div key={r} className="res" title={`${RESOURCE_INFO[r].name}: ${fmtSigned(view.net[r])} / deň`}>
              <Icon name={r} size={15} />
              <span className="res-val">{fmtInt(view.stock[r])}</span>
              {Math.abs(view.net[r]) > 1e-9 && <span className={"res-net " + (view.net[r] > 0 ? "ok" : "bad")}>{fmtSigned(view.net[r], 0)}</span>}
            </div>
          ))}
          <div className={"res storage" + (view.occRatio >= 0.95 ? " bad" : view.occRatio >= 0.9 ? " warn" : "")} title="Obsadenie skladu">
            <Icon name="storage" size={15} />
            <span className="res-val">{Math.round(view.occRatio * 100)} %</span>
          </div>
        </div>
      </header>

      <main className="main">
        {tab === "settlement" && (
          <div className="settlement">
            <div className="needs">
              <div className={"need" + (view.nextDeathSec !== null ? " bad" : "")} title={view.growthBlock ?? "Populácia rastie"}><Icon name="people" /><div><strong>{view.population}/{view.housing}</strong><span>{view.nextDeathSec !== null ? "umierajú" : view.nextArrivalSec !== null ? `+1 o ${fmtDuration(view.nextArrivalSec)}` : "ľudia"}</span></div></div>
              <div className="need"><Icon name="worker" /><div><strong>{view.workersFree}</strong><span>voľní</span></div></div>
              <div className={"need" + (view.net.food < 0 && view.foodDays < 7 ? " bad" : "")}><Icon name="food" /><div><strong>{view.net.food >= 0 && view.produced.food ? "∞" : fmt(view.foodDays, 0)} d</strong><span>jedlo {fmtSigned(view.net.food, 0)}/d</span></div></div>
              <div className={"need" + (view.net.clean_water < 0 && view.waterDays < 7 ? " bad" : "")}><Icon name="clean_water" /><div><strong>{view.net.clean_water >= 0 && view.produced.clean_water ? "∞" : fmt(view.waterDays, 0)} d</strong><span>voda {fmtSigned(view.net.clean_water, 0)}/d</span></div></div>
            </div>
            {!placement && (step || critical > 0) && (
              <button className={"hint-bar" + (critical ? " bad" : "")} onClick={() => (critical ? setTab("events") : openBuild())}>
                {critical ? `⚠ ${view.alerts.find((a) => a.level === "critical")!.text}` : `Ďalší krok: ${step}`}
              </button>
            )}
            <SettlementMap
              s={s}
              view={view}
              now={now}
              selectedId={sheet && typeof sheet === "object" && "building" in sheet ? sheet.building : null}
              ghost={placement ? { type: placement.type, level: placement.level, x: placement.x, y: placement.y, rotated: placement.rotated, valid: !placeReason } : null}
              onSelect={(id) => setSheet(id ? { building: id } : null)}
              onGhostMove={(x, y) => setPlacement((p) => (p ? { ...p, x, y } : p))}
              onParcel={(px, py) => setSheet({ parcel: [px, py] })}
            />
            <QueueStrip s={s} now={now} view={view} onOpen={openBuilding} />
            {!placement && !sheet && (
              <button className="fab" onClick={openBuild}><Icon name="hammer" /> Stavať</button>
            )}
            {placement && (
              <PlacementBar
                name={placement.mode === "build" ? cat.buildings[placement.type].name : `Presun: ${cat.buildings[placement.type].name}`}
                cost={placement.mode === "build" ? cat.buildings[placement.type].levels[0].cost : undefined}
                reason={placeReason}
                busy={g.busy}
                onRotate={() => setPlacement((p) => (p ? { ...p, rotated: !p.rotated } : p))}
                onCancel={() => { if (placement.mode === "move") setSheet({ building: placement.buildingId! }); setPlacement(null); }}
                onConfirm={confirmPlacement}
                confirmLabel={placement.mode === "build" ? "Potvrdiť" : "Presunúť sem"}
              />
            )}
            {sheet === "build" && !placement && (
              <BuildMenu s={s} onClose={() => setSheet(null)} onPick={(type) => {
                const spot = firstFreeSpot(s, type, 1, false);
                setPlacement({ mode: "build", type, level: 1, rotated: false, ...spot });
                setSheet(null);
              }} />
            )}
            {sheet && typeof sheet === "object" && "parcel" in sheet && !placement && (
              <ParcelPanel s={s} px={sheet.parcel[0]} py={sheet.parcel[1]} busy={g.busy} send={g.send} onClose={() => setSheet(null)} />
            )}
            {sheet && typeof sheet === "object" && "building" in sheet && !placement && (
              <BuildingPanel s={s} view={view} id={sheet.building} now={now} busy={g.busy} send={g.send}
                onClose={() => setSheet(null)}
                onStartMove={(id) => {
                  const b = s.buildings.find((x) => x.id === id)!;
                  const spot = firstFreeSpot(s, b.type, b.level, b.rotated, b.id);
                  setPlacement({ mode: "move", type: b.type, buildingId: b.id, level: b.level, rotated: b.rotated, ...spot });
                }} />
            )}
          </div>
        )}
        {tab === "economy" && <EconomyPage s={s} view={view} onOpenBuilding={openBuilding} />}
        {tab === "map" && <WorldPage s={s} />}
        {tab === "events" && <EventsPage s={s} view={view} onOpenBuilding={openBuilding} onBuild={openBuild} />}
        {tab === "profile" && <ProfilePage user={user} s={s} onLogout={onLogout} />}
      </main>

      <nav className="bottom-nav">
        {([
          ["settlement", "Osada", "settlement"],
          ["economy", "Ekonomika", "economy"],
          ["map", "Mapa", "map"],
          ["events", "Udalosti", "bell"],
          ["profile", "Profil", "user"],
        ] as const).map(([t, label, icon]) => (
          <button key={t} className={tab === t ? "on" : ""} onClick={() => { setTab(t); setPlacement(null); }} aria-current={tab === t}>
            <Icon name={icon} size={20} />
            <span>{label}</span>
            {t === "events" && critical > 0 && <span className="pill">{critical}</span>}
          </button>
        ))}
      </nav>

      {confirmBuild && placement && <ConfirmBuild s={s} type={placement.type} busy={g.busy} onClose={() => setConfirmBuild(false)} onConfirm={doBuild} />}
      {about && (
        <Modal title="AFTERFALL – cyklus 1" onClose={() => setAbout(false)}>
          <p>Server čas (UTC): {new Date(now * 1000).toISOString().replace("T", " ").slice(0, 19)}</p>
          <p>Prvý cyklus sveta. Svet beží nepretržite – výroba, spotreba aj stavby pokračujú, aj keď si offline.</p>
          <p className="small muted">Verzia prototypu P0+P1: osada, budovy, populácia, voda, jedlo, sklad a offline prepočet.</p>
        </Modal>
      )}
      <div className="toasts" aria-live="polite">
        {g.toasts.map((t) => <div key={t.id} className={"toast " + t.tone}>{t.text}</div>)}
      </div>
    </div>
  );
}
