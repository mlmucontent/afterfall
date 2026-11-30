import { type Settlement, buildingRect, footprint } from "@afterfall/engine";
import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from "react";
import { REASON_TONE, type View, cat } from "../view.ts";
import { Icon } from "./icons.tsx";

export const TYPE_STYLE: Record<string, { color: string; label: string }> = {
  admin_center: { color: "#b5652b", label: "Správa" },
  house: { color: "#8a8f5a", label: "Dom" },
  warehouse: { color: "#5f7383", label: "Sklad" },
  food_farm: { color: "#6e8f3a", label: "Farma" },
  well: { color: "#3f7d9c", label: "Studňa" },
  filtration: { color: "#3a96b5", label: "Filter" },
  lumber_camp: { color: "#7a5a33", label: "Drevo" },
  quarry: { color: "#8a8580", label: "Lom" },
  iron_mine: { color: "#6b5f5a", label: "Fe" },
  gold_mine: { color: "#b39a3a", label: "Au" },
  mint: { color: "#c7a640", label: "Mincovňa" },
  marketplace: { color: "#9a5b7a", label: "Trh" },
};

export interface Ghost {
  type: string;
  level: number;
  x: number;
  y: number;
  rotated: boolean;
  valid: boolean;
}

interface Props {
  s: Settlement;
  view: View;
  now: number;
  selectedId: string | null;
  ghost: Ghost | null;
  onSelect: (id: string | null) => void;
  onParcel?: (px: number, py: number) => void;
  onGhostMove: (x: number, y: number) => void;
}

const TONE_COLOR = { ok: "#7fbf5a", warn: "#e8a33d", bad: "#e0553d", idle: "#8b8f93" };

export function SettlementMap({ s, view, now, selectedId, ghost, onSelect, onGhostMove, onParcel }: Props) {
  const r = cat.rules;
  const wrap = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState({ w: 400, h: 400 });
  const startCenter = ((r.startUnlockedParcels.from + r.startUnlockedParcels.to + 1) / 2) * r.parcelModules;
  const [vb, setVb] = useState({ cx: startCenter, cy: startCenter, w: 36 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drag = useRef<{ moved: boolean; sx: number; sy: number; vb: typeof vb; pinch?: number } | null>(null);

  useLayoutEffect(() => {
    if (!wrap.current) return;
    let first = true;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setSize({ w: width, h: height });
      // Pri prvom meraní priblíž tak, aby bola vidieť celá odomknutá plocha (aj na širokej obrazovke).
      if (first && width > 0 && height > 0) {
        first = false;
        setVb((v) => ({ ...v, w: 36 * Math.max(1, width / height) }));
      }
    });
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  const h = (vb.w * size.h) / Math.max(1, size.w);
  const viewBox = `${vb.cx - vb.w / 2} ${vb.cy - h / 2} ${vb.w} ${h}`;
  const pxPerModule = size.w / vb.w;

  function toModule(clientX: number, clientY: number) {
    const el = svg.current!;
    const pt = el.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const m = el.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }

  function clampVb(v: typeof vb) {
    const w = Math.min(110, Math.max(10, v.w));
    return { w, cx: Math.min(100, Math.max(0, v.cx)), cy: Math.min(100, Math.max(0, v.cy)) };
  }

  function zoom(f: number, around?: { x: number; y: number }) {
    setVb((v) => {
      const a = around ?? { x: v.cx, y: v.cy };
      const w = v.w * f;
      return clampVb({ w, cx: a.x + (v.cx - a.x) * f, cy: a.y + (v.cy - a.y) * f });
    });
  }

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.15 : 1 / 1.15, toModule(e.clientX, e.clientY));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  });

  function ghostAt(clientX: number, clientY: number) {
    if (!ghost) return;
    const p = toModule(clientX, clientY);
    const f = footprint(cat, ghost.type, ghost.level, ghost.rotated);
    onGhostMove(Math.round(p.x - f.w / 2), Math.round(p.y - f.h / 2));
  }

  function onPointerDown(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    drag.current = {
      moved: false,
      sx: e.clientX,
      sy: e.clientY,
      vb,
      pinch: pts.length === 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : undefined,
    };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId)) {
      if (e.pointerType === "mouse") ghostAt(e.clientX, e.clientY);
      return;
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const d = drag.current;
    if (!d) return;
    const pts = [...pointers.current.values()];
    if (pts.length === 2 && d.pinch) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      d.moved = true;
      setVb(clampVb({ ...d.vb, w: (d.vb.w * d.pinch) / Math.max(1, dist) }));
      return;
    }
    const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
    if (!d.moved && Math.hypot(dx, dy) < 6) return;
    d.moved = true;
    setVb(clampVb({ ...d.vb, cx: d.vb.cx - dx / pxPerModule, cy: d.vb.cy - dy / pxPerModule }));
  }

  function onPointerUp(e: React.PointerEvent) {
    const d = drag.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) return;
    drag.current = null;
    if (d?.moved) return;
    if (ghost) return ghostAt(e.clientX, e.clientY);
    const p = toModule(e.clientX, e.clientY);
    const hit = [...s.buildings].reverse().find((b) => {
      const rc = buildingRect(cat, b);
      return p.x >= rc.x && p.x < rc.x + rc.w && p.y >= rc.y && p.y < rc.y + rc.h;
    });
    if (!hit && onParcel && p.x >= 0 && p.y >= 0 && p.x < r.territoryModules && p.y < r.territoryModules) {
      const px = Math.floor(p.x / r.parcelModules), py = Math.floor(p.y / r.parcelModules);
      if (!s.unlockedParcels.includes(`${px},${py}`)) return onParcel(px, py);
    }
    onSelect(hit?.id ?? null);
  }

  const unlocked = new Set(s.unlockedParcels);
  const parcels: ReactElement[] = [];
  const n = r.territoryModules / r.parcelModules;
  for (let px = 0; px < n; px++)
    for (let py = 0; py < n; py++) {
      const open = unlocked.has(`${px},${py}`);
      parcels.push(
        <rect key={`${px},${py}`} x={px * r.parcelModules} y={py * r.parcelModules} width={r.parcelModules} height={r.parcelModules}
          fill={open ? "url(#grid)" : "url(#locked)"} stroke="var(--map-parcel)" strokeWidth={0.08} />,
      );
    }

  return (
    <div className="map-wrap" ref={wrap}>
      <svg ref={svg} className={"map" + (ghost ? " placing" : "")} viewBox={viewBox}
        onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
        role="application" aria-label="Mapa osady">
        <defs>
          <pattern id="grid" width="1" height="1" patternUnits="userSpaceOnUse">
            <rect width="1" height="1" fill="var(--map-ground)" />
            <path d="M1 0H0V1" fill="none" stroke="var(--map-grid)" strokeWidth="0.03" />
          </pattern>
          <pattern id="locked" width="2" height="2" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="2" height="2" fill="var(--map-locked)" />
            <path d="M0 0V2" stroke="var(--map-locked-line)" strokeWidth="0.35" />
          </pattern>
          <pattern id="scaffold" width="1" height="1" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="1" height="1" fill="#3a3530" />
            <path d="M0 0V1" stroke="#e8a33d" strokeWidth="0.25" />
          </pattern>
        </defs>
        <rect x={-50} y={-50} width={200} height={200} fill="var(--map-outside)" />
        {parcels}
        {s.buildings.map((b) => {
          const rc = buildingRect(cat, b);
          const st = TYPE_STYLE[b.type] ?? { color: "#777", label: b.type };
          const job = s.jobs.find((j) => j.buildingId === b.id);
          const building = b.status === "queued" || b.status === "constructing";
          const tone = REASON_TONE[view.reason[b.id] ?? "not_active"];
          const progress = job?.startedAt != null && job.completesAt != null ? Math.min(1, (now - job.startedAt) / job.durationSec) : 0;
          const sel = b.id === selectedId;
          const small = rc.w < 3 || rc.h < 3;
          const fs = Math.min(1.1, (rc.w - 0.3) / Math.max(2, st.label.length * 0.6));
          const upgradeFp = job?.kind === "upgrade" ? footprint(cat, b.type, job.targetLevel, b.rotated) : null;
          return (
            <g key={b.id} className="bld">
              {upgradeFp && <rect x={b.x} y={b.y} width={upgradeFp.w} height={upgradeFp.h} fill="none" stroke="#e8a33d" strokeWidth={0.12} strokeDasharray="0.4 0.3" />}
              {job?.kind === "move" && job.moveTo && (() => {
                const f = footprint(cat, b.type, b.level, job.moveTo.rotated);
                return <rect x={job.moveTo.x + 0.1} y={job.moveTo.y + 0.1} width={f.w - 0.2} height={f.h - 0.2} fill="none" stroke={st.color} strokeWidth={0.15} strokeDasharray="0.5 0.3" />;
              })()}
              <rect x={rc.x + 0.08} y={rc.y + 0.08} width={rc.w - 0.16} height={rc.h - 0.16} rx={0.25}
                fill={building ? "url(#scaffold)" : st.color} opacity={b.status === "moving" ? 0.45 : 1}
                stroke={sel ? "#ffd27a" : "rgba(0,0,0,.55)"} strokeWidth={sel ? 0.22 : 0.1} />
              {!building && <rect x={rc.x + 0.5} y={rc.y + 0.5} width={rc.w - 1} height={rc.h - 1} rx={0.15} fill="rgba(255,255,255,.07)" />}
              <text x={rc.x + rc.w / 2} y={rc.y + rc.h / 2 + fs * (small ? 0.6 : 0.35)} fontSize={fs} textAnchor="middle" className="bld-label">{st.label}</text>
              <text x={rc.x + (small ? rc.w / 2 : 0.35)} y={rc.y + (small ? 0.75 : 0.95)} fontSize={small ? 0.5 : 0.7} textAnchor={small ? "middle" : "start"} className="bld-level">L{b.level}</text>
              {b.status === "active" && cat.buildings[b.type].levels[b.level - 1]?.recipe && (
                <circle cx={rc.x + rc.w - 0.55} cy={rc.y + 0.55} r={0.32} fill={TONE_COLOR[tone]} stroke="#000" strokeWidth={0.05} />
              )}
              {(building || b.status === "upgrading" || b.status === "moving") && (
                <g>
                  <rect x={rc.x + 0.3} y={rc.y + rc.h - 0.75} width={rc.w - 0.6} height={0.35} fill="rgba(0,0,0,.6)" rx={0.1} />
                  <rect x={rc.x + 0.3} y={rc.y + rc.h - 0.75} width={(rc.w - 0.6) * progress} height={0.35} fill="#e8a33d" rx={0.1} />
                </g>
              )}
            </g>
          );
        })}
        {ghost && (() => {
          const f = footprint(cat, ghost.type, ghost.level, ghost.rotated);
          return (
            <rect x={ghost.x} y={ghost.y} width={f.w} height={f.h} rx={0.2} className="ghost"
              fill={ghost.valid ? "rgba(127,191,90,.45)" : "rgba(224,85,61,.45)"} stroke={ghost.valid ? "#7fbf5a" : "#e0553d"} strokeWidth={0.18} />
          );
        })()}
      </svg>
      <div className="map-tools">
        <button className="icon-btn solid" onClick={() => zoom(1 / 1.3)} aria-label="Priblížiť"><Icon name="plus" /></button>
        <button className="icon-btn solid" onClick={() => zoom(1.3)} aria-label="Oddialiť"><Icon name="minus" /></button>
        <button className="icon-btn solid" onClick={() => setVb({ cx: startCenter, cy: startCenter, w: 36 * Math.max(1, size.w / Math.max(1, size.h)) })} aria-label="Vycentrovať osadu"><Icon name="target" /></button>
      </div>
    </div>
  );
}
