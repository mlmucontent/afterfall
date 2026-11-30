import { FACTIONS, type Settlement } from "@afterfall/engine";
import { useState } from "react";
import { ApiError, api } from "../api.ts";
import { Modal } from "./Modal.tsx";

export function FactionScreen({ onChosen, onLogout }: { onChosen: (s: Settlement, now: number) => void; onLogout: () => void }) {
  const [selected, setSelected] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const f = FACTIONS.find((x) => x.id === selected);

  async function choose() {
    if (!f || busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await api.chooseFaction(f.id);
      onChosen(r.settlement, r.serverNow);
    } catch (e) {
      setError(e instanceof ApiError ? e.error.message : "Neznáma chyba.");
      setBusy(false);
    }
  }

  return (
    <div className="screen-scroll">
      <header className="page-head">
        <h1>Vyber si frakciu</h1>
        <p className="muted">Frakcia sa uzamkne pre celý cyklus. Mení vizuál a budúce situačné bonusy, nie vlastníctvo ani trhové práva.</p>
        <p className="note">Bonusy sú situačné – žiadna frakcia nie je najlepšia vo všetkom.</p>
      </header>
      <div className="faction-grid">
        {FACTIONS.map((x) => (
          <button key={x.id} className={"faction-card f-" + x.id + (selected === x.id ? " on" : "")} onClick={() => setSelected(x.id)} aria-pressed={selected === x.id}>
            <div className="faction-emblem" aria-hidden="true" />
            <h2>{x.name}</h2>
            <dl>
              <dt>Výhoda</dt><dd>{x.advantage}</dd>
              <dt>Slabina</dt><dd>{x.weakness}</dd>
              <dt>Vzhľad</dt><dd>{x.visual}</dd>
              <dt>Bonus</dt><dd className="ok">{x.bonus}</dd>
              <dt>Nevýhoda</dt><dd className="bad">{x.malus}</dd>
            </dl>
          </button>
        ))}
      </div>
      <div className="row gap center wrap">
        <button className="btn" onClick={() => setCompare((c) => !c)}>{compare ? "Skryť porovnanie" : "Porovnať"}</button>
        <button className="btn primary" disabled={!f} onClick={() => setConfirm(true)}>{f ? `Potvrdiť: ${f.name}` : "Najprv vyber frakciu"}</button>
        <button className="btn ghost" onClick={onLogout}>Odhlásiť</button>
      </div>
      {compare && (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th></th>{FACTIONS.map((x) => <th key={x.id}>{x.name}</th>)}</tr></thead>
            <tbody>
              <tr><th>Výhoda</th>{FACTIONS.map((x) => <td key={x.id}>{x.advantage}</td>)}</tr>
              <tr><th>Slabina</th>{FACTIONS.map((x) => <td key={x.id}>{x.weakness}</td>)}</tr>
              <tr><th>Vzhľad</th>{FACTIONS.map((x) => <td key={x.id}>{x.visual}</td>)}</tr>
              <tr><th>Bonus</th>{FACTIONS.map((x) => <td key={x.id}>{x.bonus}</td>)}</tr>
              <tr><th>Nevýhoda</th>{FACTIONS.map((x) => <td key={x.id}>{x.malus}</td>)}</tr>
            </tbody>
          </table>
        </div>
      )}
      {confirm && f && (
        <Modal title={`Uzamknúť frakciu ${f.name}?`} onClose={() => !busy && setConfirm(false)}>
          <p>Po potvrdení dostaneš štartovacie územie, administratívne centrum, obytný dom, sklad, 8 obyvateľov a zásoby na 30 dní. Frakciu už v tomto cykle nezmeníš.</p>
          {error && <div className="error" role="alert">{error}</div>}
          <div className="row gap end">
            <button className="btn ghost" disabled={busy} onClick={() => setConfirm(false)}>Späť</button>
            <button className="btn primary" disabled={busy} onClick={choose}>{busy ? "Zakladám osadu…" : "Potvrdiť a začať"}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
