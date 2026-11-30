# AFTERFALL

Persistentná postapokalyptická multiplayerová strategická hra v prehliadači.
Táto verzia je **vertikálny rez P0 + P1** podľa Master GDD v1.0 a ekonomického baseline v1.0:
účet, frakcia, štartovacie územie, osada na parcelách, budovy a levely, stavebná fronta,
populácia a pracovníci, voda, jedlo, sklad a presný offline prepočet.

## Hrať online

**https://mlmucontent.github.io/afterfall/** – registrácia e-mailom, hrá sa v prehliadači na mobile aj PC.
Backend beží na Supabase (projekt `afterfall`): Auth, Postgres a Edge Function `game` (`supabase/functions/game`).
Web sa nasadzuje automaticky cez GitHub Actions (`.github/workflows/pages.yml`) pri každom pushi.

## Spustenie lokálne (Windows / NITRO, macOS, Linux)

Potrebuješ **Node.js 20+** (https://nodejs.org, verzia LTS) a git.

```bash
git clone https://github.com/mlmucontent/afterfall.git
cd afterfall
npm install
npm run build     # zostaví webového klienta
npm start         # spustí server na http://localhost:3000
```

Otvor **http://localhost:3000**, vytvor účet a vyber frakciu.
Server vypíše aj adresu v lokálnej sieti (napr. `http://192.168.0.12:3000`) – na nej sa
môžu pripojiť ďalší hráči z rovnakej Wi-Fi (aj z mobilu). Dáta sa ukladajú do priečinka `data/`.

Vývojový režim s automatickým obnovovaním: `npm run dev` → http://localhost:5173

### Premenné prostredia

| Premenná | Predvolené | Význam |
|---|---|---|
| `PORT` | `3000` | port servera |
| `HOST` | `0.0.0.0` | rozhranie (0.0.0.0 = prístupné v sieti) |
| `DATA_DIR` | `./data` | kam sa ukladá svet a audit log |
| `AFTERFALL_ADMINS` | – | čiarkou oddelené mená s admin rolou (`/api/admin/stats`) |

## Testy a nástroje

```bash
npm test                  # ekonomika, populácia, príkazy, API (58 testov)
npm run typecheck
npm run validate-catalog  # validátor dátového katalógu
npm run sim -- --scenario A --days 100 --out sim-A.csv   # admin simulácia, export dennej bilancie
npm run playtest -w @afterfall/engine -- --days 30 --style active --speed 1   # bot hrá 30 dní (active/casual/passive)
```

Scenáre simulácie: `A` pasívny casual, `B` 20 obyvateľov, `C` zanedbaná osada.

## Štruktúra

```
packages/engine   herný engine: katalóg, ekonomika, príkazy, validácia (čisté TS, beží na serveri aj v klientovi)
apps/server       Node HTTP server: účty, relácie, idempotentné príkazy, audit, ukladanie
apps/web          React klient (mobile-first), lokálna predikcia tým istým enginom
docs/             architektúra (ADR), rozhodnutia, otvorené otázky, traceability
```

Server je autoritatívny: klient iba posiela príkazy, všetky zmeny zásob, časovačov a vlastníctva
validuje a zapisuje server. Pozri [docs/ADR-001-architektura.md](docs/ADR-001-architektura.md).

## Stav

- Hotovo: P0 + P1 (pozri [docs/traceability.md](docs/traceability.md)).
- Populácia rastie s bývaním a pri hlade postupne umiera, budovy majú L1–L5, parcely sa odomykajú, frakcie majú bonusy – pozri [docs/decisions.md](docs/decisions.md).
- Nasadenie Edge Function: engine sa importuje z jsDelivr pripnutý na commit; po zmene enginu treba aktualizovať SHA v `supabase/functions/game/index.ts` a znova nasadiť.
- Ďalej: P2 (trh, doprava, NPC, diplomacia), P3 (vojna), P4 (endgame).
