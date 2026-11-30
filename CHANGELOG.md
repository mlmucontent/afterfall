# Changelog

## 0.2.0 – 30. 11. 2026 – populácia, levely, parcely, online

- Populácia rastie s bývaním; pri hlade a smäde umierajú postupne, 2 zakladatelia prežijú (D-14, D-15).
- Výrobné budovy L1–L5 (D-13), odomykanie parciel (D-18), baňa na zlato a mincovňa (D-19), bonusy frakcií (D-17).
- Rýchlosť sveta ako konfigurovateľná páka, predvolene baseline 1× (D-21).
- Online režim: Supabase Auth + Edge Function `game`, GitHub Pages (D-20).
- Balančný playtest bot (`npm run playtest`), 58 testov.

## 0.1.0 – 30. 11. 2026 – P0 + P1 vertikálny rez

- Herný engine: dátový katalóg (econ-v1 + v0.9 staging), presný offline prepočet, výroba podľa
  priorít a reťazca, sklad s prahmi 90/95/100 %, stavebná fronta, upgrade, presun, zrušenie s refundom.
- Server: účty (scrypt), relácie, rate limit, idempotentné príkazy, audit log, mapa sveta, admin štatistiky.
- Web klient: prihlásenie, výber a porovnanie frakcií, mapa osady s ghost umiestnením a validáciou,
  panel budovy (pracovníci, priorita, pauza, upgrade, presun, zrušenie), ekonomika, udalosti, mapa sveta.
- Admin simulácia s exportom dennej bilancie do CSV.
- 44 automatizovaných testov.

### Odchýlky od podkladov
- Klient je webový (React), nie Unity – zadanie vlastníka „browser online hra“ (ADR-001).
- Spotreba sa počíta aj počas prvých hodín výstavby; Excel ju vynecháva (D-09, rozdiel < 2 jednotky).
- Ostatné doplnené pravidlá: docs/decisions.md. Otvorené otázky: docs/open-questions.md.
