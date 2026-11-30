# ADR-001: Architektúra browserovej verzie

Stav: prijaté (30. 11. 2026)

## Kontext

GDD v1.0 §17 predpokladá klienta v Unity + URP. Vlastník projektu zadal **browserovú online hru**.
Požiadavky, ktoré platia bez ohľadu na klienta: server-authoritative ekonomika, idempotentný a presný
offline prepočet, audit každej zmeny, centrálny konfiguračný katalóg, mobile-first UI.

## Rozhodnutie

```
┌──────────────── apps/web (React, prehliadač) ────────────────┐
│  UI, mapa osady (SVG), stavebný režim, panely                │
│  lokálna predikcia = ten istý engine (len na zobrazenie)     │
└───────────────┬──────────────────────────────────────────────┘
                │ HTTPS JSON: /api/auth/*, /api/me, /api/command, /api/world
┌───────────────▼──────────── apps/server (Node) ──────────────┐
│  Game API: autentifikácia (scrypt, bearer token), rate limit │
│  validácia príkazov, idempotencia (commandId), audit log     │
│  Store: JSON súbor s atomickým zápisom (prototyp)            │
└───────────────┬──────────────────────────────────────────────┘
                │ import
┌───────────────▼────────── packages/engine (čisté TS) ────────┐
│  catalog.ts   dátový katalóg + RULES (všetky BASELINE čísla) │
│  sim.ts       settle(): presný prepočet času, výroba, fronta │
│  commands.ts  príkazy + validácia (parcely, kolízie, cena)   │
│  validate.ts  validátor schémy katalógu                      │
└──────────────────────────────────────────────────────────────┘
```

### Simulácia (Simulation Engine)

- Stav osady obsahuje `lastTick`. Pri každom čítaní alebo príkaze server zavolá `settle(now)`:
  deterministický, idempotentný prepočet od `lastTick` do `now` („lazy evaluation“). Neexistuje globálny
  cron, takže offline 7 dní stojí rovnako ako 7 minút a nikdy sa nič nezaúčtuje dvakrát.
- Kroky sú zarovnané na absolútne násobky 60 s (econ-v1 §1) a delia sa presne na hranách udalostí
  (dokončenie stavby). Výsledok preto nezávisí od frekvencie prepočtu (test „offline 7 dní“).
- Množstvá sú celé čísla v jednotkách 1/86400. Keďže všetky schválené výkony sú celé jednotky/deň,
  výroba za sekundu je celé číslo – žiadne opakované zaokrúhľovanie (econ-v1 §1).
- Poradie kroku: spotreba → výroba podľa priority (Kritická → Dôležitá → Voliteľná) a reťazca
  (ťažba pred spracovaním). Každá dávka overí pracovníkov, vstupy a voľnú kapacitu pred zápisom.

### Event queue

Stavebná fronta je súčasť stavu osady (`jobs`). Časovače sa vyhodnocujú v `settle()`, takže fronta
je idempotentná a beží offline. Pre P2+ (pohyb armád, kontrakty medzi hráčmi) bude potrebný globálny
plánovač udalostí – engine je na to pripravený (čisté funkcie nad stavom).

### Úložisko

Prototyp ukladá svet do `data/world.json` (atomický zápis cez temp + rename) a audit do
`data/audit.log` (JSONL). Node spracúva požiadavky jednovláknovo a medzi načítaním a zápisom nie je
`await`, takže každý príkaz je atomický. Pred multiplayer alfou: prechod na PostgreSQL (napr. Supabase)
s transakciami a optimistickým zamykaním cez `version` – rozhranie `Store` je na to pripravené.

## Dôsledky

- Jeden jazyk (TypeScript) pre server, klienta, testy aj simulácie; žiadne duplicitné vzorce.
- 2.5D/3D grafika (GDD §16) nie je v tomto reze; mapa je 2D SVG s logickými X/Y nezávislými od kamery.
- Hosting: jeden Node proces (`npm start`) servuje API aj klienta. Dá sa spustiť lokálne, v LAN
  alebo na ľubovoľnom Node hostingu.
