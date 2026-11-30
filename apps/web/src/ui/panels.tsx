import {
  type BuildingCategory,
  type BuildingDef,
  type Cost,
  type Priority,
  type Settlement,
  RESOURCE_INFO,
  canCancel,
  canMoveBuilding,
  canPlaceType,
  canUpgrade,
  canUnlockParcel,
  constructSeconds,
  parcelCost,
  upgradeCost,
  upgradeSeconds,
  curLevel,
  levelDef,
  missingFor,
  moveDuration,
  refundFor,
} from "@afterfall/engine";
import { useState } from "react";
import { REASON_TEXT, REASON_TONE, type View, cat, fmt, fmtDuration, fmtInt } from "../view.ts";
import { Icon } from "./icons.tsx";
import { Modal, Sheet } from "./Modal.tsx";
import { TYPE_STYLE } from "./SettlementMap.tsx";

const CATEGORY: Record<BuildingCategory, string> = {
  extraction: "Ťažba a potraviny",
  processing: "Spracovanie",
  housing: "Bývanie",
  storage: "Sklady",
  admin: "Správa",
  trade: "Obchod",
};
const PRIORITY_TEXT: Record<Priority, string> = { critical: "Kritická", important: "Dôležitá", optional: "Voliteľná" };

export function CostLine({ cost, s, showMissing = true }: { cost: Cost; s?: Settlement; showMissing?: boolean }) {
  const miss = s && showMissing ? missingFor(s, cost) : {};
  const items = (["wood", "stone", "iron", "coins"] as const).filter((k) => cost[k] > 0);
  if (!items.length) return <span className="muted">zadarmo</span>;
  return (
    <span className="cost">
      {items.map((k) => (
        <span key={k} className={"cost-item" + (miss[k] ? " missing" : "")} title={RESOURCE_INFO[k].name}>
          <Icon name={k} size={14} /> {cost[k]}
        </span>
      ))}
    </span>
  );
}

function recipeText(def: BuildingDef, level = 1) {
  const l = levelDef(cat, def.id, level)!;
  const parts: string[] = [];
  if (l.recipe) {
    const k = cat.rules.worldSpeed; // výkon za reálny deň
    const ins = Object.entries(l.recipe.inputs).map(([r, v]) => `${v * k} ${RESOURCE_INFO[r as keyof typeof RESOURCE_INFO].name.toLowerCase()}`);
    const outs = Object.entries(l.recipe.outputs).map(([r, v]) => `${v * k} ${RESOURCE_INFO[r as keyof typeof RESOURCE_INFO].name.toLowerCase()}`);
    parts.push((ins.length ? ins.join(" + ") + " → " : "") + outs.join(" + ") + " / pracovník / deň");
  }
  if (l.housing) parts.push(`Bývanie pre ${l.housing} obyvateľov`);
  if (l.storage) parts.push(`Kapacita skladu ${fmtInt(l.storage)}`);
  if (l.buildQueues) parts.push(`${l.buildQueues} stavebná fronta`);
  return parts.join(" · ");
}

export function BuildMenu({ s, onPick, onClose }: { s: Settlement; onPick: (type: string) => void; onClose: () => void }) {
  const [onlyAffordable, setOnlyAffordable] = useState(false);
  const [detail, setDetail] = useState<string | null>(null);
  const groups = (Object.keys(CATEGORY) as BuildingCategory[])
    .map((c) => ({ c, items: Object.values(cat.buildings).filter((b) => b.category === c) }))
    .filter((g) => g.items.length);
  return (
    <Sheet title="Stavba" onClose={onClose}>
      <label className="check small">
        <input type="checkbox" checked={onlyAffordable} onChange={(e) => setOnlyAffordable(e.target.checked)} />
        <span>Iba čo si môžem dovoliť</span>
      </label>
      {groups.map(({ c, items }) => {
        const shown = items.filter((d) => !onlyAffordable || !canPlaceType(cat, s, d.id));
        if (!shown.length) return null;
        return (
          <section key={c} className="build-group">
            <h3>{CATEGORY[c]}</h3>
            {shown.map((d) => {
              const block = canPlaceType(cat, s, d.id);
              const l1 = d.levels[0];
              const open = detail === d.id;
              return (
                <div key={d.id} className={"build-card" + (block ? " blocked" : "")}>
                  <button className="build-card-main" onClick={() => setDetail(open ? null : d.id)} aria-expanded={open}>
                    <span className="swatch" style={{ background: TYPE_STYLE[d.id]?.color }} />
                    <span className="grow">
                      <strong>{d.name}</strong>
                      <span className="sub">{recipeText(d)}</span>
                    </span>
                  </button>
                  {open && (
                    <dl className="kv">
                      <dt>Popis</dt><dd>{d.description}</dd>
                      <dt>Cena</dt><dd><CostLine cost={l1.cost} s={s} /></dd>
                      <dt>Čas</dt><dd>{fmtDuration(constructSeconds(cat, s, d.id))}</dd>
                      <dt>Pôdorys</dt><dd>{l1.footprint.w}×{l1.footprint.h} modulov</dd>
                      <dt>Pracovné miesta</dt><dd>{l1.workplaces}</dd>
                      <dt>Levely</dt><dd>{d.levels.length}{d.upgradeLockedReason ? " (ďalšie neschválené)" : ""}</dd>
                    </dl>
                  )}
                  <div className="build-card-foot">
                    <CostLine cost={l1.cost} s={s} />
                    <span className="muted small"><Icon name="clock" size={13} /> {fmtDuration(constructSeconds(cat, s, d.id))}</span>
                    <button className="btn primary sm" disabled={!!block} onClick={() => onPick(d.id)}>Umiestniť</button>
                  </div>
                  {block && <div className="reason">{block.message}</div>}
                </div>
              );
            })}
          </section>
        );
      })}
    </Sheet>
  );
}

export function PlacementBar({
  name, cost, reason, busy, onRotate, onCancel, onConfirm, confirmLabel,
}: { name: string; cost?: Cost; reason: string | null; busy: boolean; onRotate: () => void; onCancel: () => void; onConfirm: () => void; confirmLabel: string }) {
  return (
    <div className="placement-bar">
      <div className="placement-info">
        <strong>{name}</strong>
        <span className={reason ? "bad small" : "ok small"}>{reason ?? "Platná pozícia – potvrď stavbu."}</span>
        {!reason && <span className="muted small">Ťukni / klikni na mapu pre zmenu pozície.</span>}
      </div>
      <div className="row gap">
        <button className="btn" onClick={onRotate}><Icon name="rotate" size={16} /> Otočiť</button>
        <button className="btn ghost" onClick={onCancel}>Zrušiť</button>
        <button className="btn primary" disabled={!!reason || busy} onClick={onConfirm}>{confirmLabel}</button>
      </div>
      {cost && <div className="small muted">Cena: <CostLine cost={cost} /></div>}
    </div>
  );
}

export function ConfirmBuild({ s, type, onConfirm, onClose, busy }: { s: Settlement; type: string; onConfirm: () => void; onClose: () => void; busy: boolean }) {
  const d = cat.buildings[type];
  const l1 = d.levels[0];
  const after = (k: "wood" | "stone" | "iron" | "coins") => (k === "coins" ? s.coins : s.stock[k]) / 86400 - l1.cost[k];
  const queued = s.jobs.length;
  return (
    <Modal title={`Postaviť: ${d.name}`} onClose={onClose}>
      <table className="table compact">
        <thead><tr><th>Surovina</th><th>Cena</th><th>Zostane</th></tr></thead>
        <tbody>
          {(["wood", "stone", "iron", "coins"] as const).map((k) => (
            <tr key={k}><td><Icon name={k} size={14} /> {RESOURCE_INFO[k].name}</td><td>{l1.cost[k]}</td><td>{fmtInt(after(k))}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">
        Čas stavby {fmtDuration(constructSeconds(cat, s, type))}. {queued ? `Pred touto stavbou je vo fronte ${queued} úloh.` : "Začne sa hneď."} Suroviny sa rezervujú teraz;
        zrušenie pred začatím vráti 100 %, po začatí 75 % materiálov a 0 % mincí.
      </p>
      <div className="row gap end">
        <button className="btn ghost" onClick={onClose} disabled={busy}>Späť</button>
        <button className="btn primary" onClick={onConfirm} disabled={busy}>{busy ? "Odosielam…" : "Potvrdiť stavbu"}</button>
      </div>
    </Modal>
  );
}

export function BuildingPanel({
  s, view, id, now, busy, send, onClose, onStartMove,
}: {
  s: Settlement; view: View; id: string; now: number; busy: boolean;
  send: (c: any, ok?: string) => Promise<boolean>; onClose: () => void; onStartMove: (id: string) => void;
}) {
  const [confirm, setConfirm] = useState<null | "upgrade" | "cancel">(null);
  const b = s.buildings.find((x) => x.id === id);
  if (!b) return null;
  const def = cat.buildings[b.type];
  const lvl = curLevel(cat, b);
  const job = s.jobs.find((j) => j.buildingId === b.id);
  const reason = view.reason[b.id];
  const assigned = view.alloc[b.id] ?? 0;
  const upBlock = canUpgrade(cat, s, b);
  const next = levelDef(cat, b.type, b.level + 1);
  const moveBlock = canMoveBuilding(cat, s, b);
  const cancelBlock = job ? canCancel(cat, s, job) : null;
  const refund = job ? refundFor(cat, job) : null;
  const statusText =
    b.status === "queued" ? "Čaká vo fronte" :
    b.status === "constructing" ? "Vo výstavbe" :
    b.status === "upgrading" ? `Vylepšuje sa na L${job?.targetLevel}` :
    b.status === "moving" ? "Presúva sa" : lvl.recipe ? (reason ? REASON_TEXT[reason] : "V prevádzke") : "V prevádzke";
  const tone = b.status !== "active" ? "idle" : lvl.recipe ? REASON_TONE[reason ?? "not_active"] : "ok";
  const remaining = job?.completesAt != null ? job.completesAt - now : null;

  return (
    <Sheet title={<><span className="swatch" style={{ background: TYPE_STYLE[b.type]?.color }} /> {def.name} <span className="badge">L{b.level}</span></>} onClose={onClose}>
      <div className={"status tone-" + tone}>{statusText}</div>
      {job && (
        <div className="card">
          <div className="row between">
            <span>{job.kind === "construct" ? "Stavba" : job.kind === "upgrade" ? `Upgrade na L${job.targetLevel}` : "Presun"}</span>
            <strong>{remaining != null ? fmtDuration(remaining) : "čaká na voľnú frontu"}</strong>
          </div>
          {job.startedAt != null && <div className="bar"><div style={{ width: `${Math.min(100, ((now - job.startedAt) / job.durationSec) * 100)}%` }} /></div>}
          <div className="small muted">Rezervované: <CostLine cost={job.reservedCost} /></div>
          <div className="small muted">Refund pri zrušení: {refund && <CostLine cost={refund} />}</div>
          <button className="btn danger sm" disabled={!!cancelBlock || busy} onClick={() => setConfirm("cancel")}>
            Zrušiť {job.kind === "construct" ? "stavbu" : job.kind === "upgrade" ? "upgrade" : "presun"}
          </button>
          {cancelBlock && <div className="reason">{cancelBlock.message}</div>}
        </div>
      )}

      <dl className="kv">
        <dt>Pôdorys</dt><dd>{lvl.footprint.w}×{lvl.footprint.h} na [{b.x}, {b.y}]{b.rotated ? " (otočené)" : ""}</dd>
        {lvl.recipe && <><dt>Výroba</dt><dd>{recipeText(def, b.level)}</dd></>}
        {next?.recipe && <><dt>Na L{next.level}</dt><dd>{recipeText(def, next.level)} · {next.workplaces} miest</dd></>}
        {next?.housing != null && <><dt>Na L{next.level}</dt><dd>bývanie pre {next.housing}</dd></>}
        {next?.storage != null && <><dt>Na L{next.level}</dt><dd>sklad {fmtInt(next.storage)}</dd></>}
        {lvl.recipe && b.status === "active" && (
          <><dt>Aktuálny výkon</dt><dd>{fmt((view.rateByBuilding[b.id] ?? 0) * 100)} % ({assigned} pracovníkov)</dd></>
        )}
        {lvl.housing != null && <><dt>Bývanie</dt><dd>{lvl.housing} miest</dd></>}
        {lvl.storage != null && <><dt>Sklad</dt><dd>{fmtInt(lvl.storage)} jednotiek (spolu {fmtInt(view.occ)} / {fmtInt(view.cap)})</dd></>}
        {lvl.buildQueues != null && <><dt>Stavebné fronty</dt><dd>{lvl.buildQueues}</dd></>}
        <dt>HP</dt><dd>100 % <span className="muted small">(poškodenie prichádza s bojom v P3)</span></dd>
      </dl>

      {lvl.workplaces > 0 && (
        <section className="card">
          <h4>Pracovníci</h4>
          <div className="row between">
            <div className="stepper">
              <button className="icon-btn solid" aria-label="Menej pracovníkov" disabled={busy || b.workersTarget <= 0}
                onClick={() => send({ type: "setWorkers", buildingId: b.id, workers: b.workersTarget - 1 })}><Icon name="minus" /></button>
              <span className="stepper-val">{b.workersTarget} / {lvl.workplaces}</span>
              <button className="icon-btn solid" aria-label="Viac pracovníkov" disabled={busy || b.workersTarget >= lvl.workplaces}
                onClick={() => send({ type: "setWorkers", buildingId: b.id, workers: b.workersTarget + 1 })}><Icon name="plus" /></button>
            </div>
            <span className="small muted">pridelení: {assigned} · voľní v osade: {view.workersFree}</span>
          </div>
          {b.status === "active" && assigned < b.workersTarget && !b.paused && (
            <div className="reason">Chýbajú voľní obyvatelia – prednosť majú budovy s vyššou prioritou.</div>
          )}
          <h4>Priorita</h4>
          <div className="seg">
            {(["critical", "important", "optional"] as Priority[]).map((p) => (
              <button key={p} className={b.priority === p ? "on" : ""} disabled={busy}
                onClick={() => b.priority !== p && send({ type: "setPriority", buildingId: b.id, priority: p })}>{PRIORITY_TEXT[p]}</button>
            ))}
          </div>
          {lvl.recipe && (
            <button className="btn" disabled={busy} onClick={() => send({ type: "setPaused", buildingId: b.id, paused: !b.paused }, b.paused ? "Výroba spustená" : "Výroba pozastavená")}>
              {b.paused ? "Spustiť výrobu" : "Pozastaviť výrobu"}
            </button>
          )}
        </section>
      )}

      <section className="actions">
        <div>
          <button className="btn" disabled={!!upBlock || busy} onClick={() => setConfirm("upgrade")}>
            Upgrade{next ? ` na L${next.level}` : ""}
          </button>
          {next && <span className="small muted"> <CostLine cost={upgradeCost(cat, s, b.type, next.level)} s={s} /> · {fmtDuration(upgradeSeconds(cat, b.type, next.level))}</span>}
          {upBlock && <div className="reason">{upBlock.message}</div>}
        </div>
        <div>
          <button className="btn" disabled={!!moveBlock || busy} onClick={() => onStartMove(b.id)}>Presunúť</button>
          {!moveBlock && <span className="small muted"> trvá {fmtDuration(moveDuration(cat, b))}, počas presunu neprodukuje</span>}
          {moveBlock && <div className="reason">{moveBlock.message}</div>}
        </div>
        <div>
          <button className="btn" disabled>Opraviť</button>
          <div className="reason">Budova nie je poškodená. Opravy a HP prídu s bojom (P3).</div>
        </div>
      </section>

      {confirm === "upgrade" && next && (
        <Modal title={`Upgrade: ${def.name} L${next.level}`} onClose={() => setConfirm(null)}>
          <p>Cena <CostLine cost={upgradeCost(cat, s, b.type, next.level)} s={s} />, čas {fmtDuration(upgradeSeconds(cat, b.type, next.level))}, nový pôdorys {next.footprint.w}×{next.footprint.h}.</p>
          <p className="small muted">Počas upgradu budova nevyrába; kapacita a bývanie ostávajú na súčasnom leveli (D-05).</p>
          <div className="row gap end">
            <button className="btn ghost" onClick={() => setConfirm(null)}>Späť</button>
            <button className="btn primary" disabled={busy} onClick={async () => { if (await send({ type: "upgrade", buildingId: b.id }, "Upgrade zaradený do fronty")) setConfirm(null); }}>Potvrdiť upgrade</button>
          </div>
        </Modal>
      )}
      {confirm === "cancel" && job && refund && (
        <Modal title="Naozaj zrušiť?" onClose={() => setConfirm(null)}>
          <p>Vrátime ti: <CostLine cost={refund} /></p>
          <p className="small muted">{job.startedAt === null ? "Úloha ešte nezačala – refund je 100 %." : "Úloha už beží – vrátime 75 % materiálov a 0 % mincí."}</p>
          <div className="row gap end">
            <button className="btn ghost" onClick={() => setConfirm(null)}>Nechať tak</button>
            <button className="btn danger" disabled={busy} onClick={async () => { if (await send({ type: "cancel", jobId: job.id }, "Zrušené, suroviny vrátené")) { setConfirm(null); if (job.kind === "construct") onClose(); } }}>Áno, zrušiť</button>
          </div>
        </Modal>
      )}
    </Sheet>
  );
}

export function QueueStrip({ s, now, view, onOpen }: { s: Settlement; now: number; view: View; onOpen: (buildingId: string) => void }) {
  if (!s.jobs.length) return null;
  return (
    <div className="queue-strip" aria-label="Stavebná fronta">
      <span className="small muted">Fronta {s.jobs.filter((j) => j.startedAt != null).length}/{view.slots}</span>
      {s.jobs.map((j) => {
        const b = s.buildings.find((x) => x.id === j.buildingId);
        const name = b ? cat.buildings[b.type].name : "?";
        return (
          <button key={j.id} className="queue-item" onClick={() => b && onOpen(b.id)}>
            <span>{j.kind === "upgrade" ? "↑ " : j.kind === "move" ? "⇄ " : ""}{name}</span>
            <strong>{j.completesAt != null ? fmtDuration(j.completesAt - now) : "čaká"}</strong>
          </button>
        );
      })}
    </div>
  );
}

export function ParcelPanel({ s, px, py, busy, send, onClose }: { s: Settlement; px: number; py: number; busy: boolean; send: (c: any, ok?: string) => Promise<boolean>; onClose: () => void }) {
  const unlocked = s.unlockedParcels.includes(`${px},${py}`);
  const block = unlocked ? null : canUnlockParcel(cat, s, px, py);
  const c = parcelCost(cat, s);
  const p = cat.rules.parcelModules;
  return (
    <Sheet title={`Parcela ${px},${py}`} onClose={onClose}>
      <p className="small muted">Moduly {px * p}–{px * p + p - 1} × {py * p}–{py * p + p - 1}. Každá ďalšia parcela je drahšia.</p>
      {unlocked ? <div className="status tone-ok">Odomknutá – môžeš na nej stavať.</div> : (
        <>
          <div>Cena: <CostLine cost={c} s={s} /></div>
          <button className="btn primary" disabled={!!block || busy} onClick={async () => { if (await send({ type: "unlockParcel", px, py }, `Parcela ${px},${py} odomknutá`)) onClose(); }}>Odomknúť parcelu</button>
          {block && <div className="reason">{block.message}</div>}
        </>
      )}
    </Sheet>
  );
}
