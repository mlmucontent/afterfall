# Traceability: požiadavka → implementácia → test

| Požiadavka | Zdroj | Implementácia | Test |
|---|---|---|---|
| Štart: 8 obyv., 240/240/120, 500/300/120, 60 mincí, adm. centrum + dom + sklad | econ-v1 §2 | `RULES.start`, `createSettlement` | commands: „nový hráč“ |
| Ceny, časy, pracovníci, výkon 8 MVP budov | econ-v1 §3 | `BUILDINGS` | economy: scenár A/B |
| Spotreba 1 jedlo + 1 voda / obyv. / deň | econ-v1 §1 | `step()` | scenár C |
| Pracovníci ≤ populácia, priorita Kritická → Dôležitá → Voliteľná | econ-v1 §1 | `allocateWorkers` | „pracovníci nikdy neprekročia…“ |
| Lineárna výroba podľa pracovníkov, času, vstupov a kapacity | econ-v1 §1 | `step()` | „nulové vstupy“, „nulový počet pracovníkov“ |
| Plný sklad: výroba sa zastaví, nič sa nestratí | econ-v1 §1, §8 | `step()` | „plný sklad…“ |
| 90 % varovanie, 95 % pauza Voliteľnej | econ-v1 §8 | `step()`, `computeView` | „pri ≥95 %…“ |
| Sklad L1–L5 2000/3000/4500/6500/9000 | econ-v1 §8 | `warehouse.levels` | validátor |
| Presnosť ≥ 4 desatinné miesta, bez zaokrúhľovania tickom | econ-v1 §1 | `SCALE = 86400` | „zásoby sú celé čísla iba pri zobrazení…“ |
| Tick 60 s ekvivalentný presnému času; offline idempotentný | econ-v1 §1, GDD §7.4 | `settle()` | „offline 7 dní…“, „opakovaný tick…“ |
| Kapacita pre 8/20/50/100/250 obyvateľov | econ-v1 §4, Excel | – | „Kapacita populácie…“ (5 testov) |
| 100-dňová simulácia, scenáre A/B/C | econ-v1 §5–6, Excel | `scripts/sim.ts` | scenár A/B/C |
| Mincovňa bez rudy nevyrába; 10 rudy = 1 minca | econ-v1 §7 | recept `mint` | „mincovňa bez rudy…“ |
| Jedna fronta, adm. centrum L2 = dve | econ-v1 §9 | `queueSlots` | „administratívne centrum L2…“ |
| Refund 100 % pred štartom, 75 %/0 % po | econ-v1 §9 | `refundFor` | „zrušenie a refund“ |
| Cena sa odpočíta raz, po čase vznikne budova | GDD §20.1 | `applyCommand` | „stavba“ |
| Kolízia pri upgrade ukáže prekážajúcu budovu | GDD §8.1, §20.1 | `canUpgrade` | „upgrade… kolízia“ |
| Presun zachová level, počas presunu nevyrába | GDD §20.1 | príkaz `move` | „presun“ |
| Parcely, hranice, kolízie pri umiestnení | GDD §4.1, §4.5 | `checkPlacement` | „odmietne zamknutú parcelu…“ |
| Server-side validácia a audit každej zmeny | GDD §22 bod 76 | `apps/server/src/app.ts` | server: „príkaz je idempotentný…“ |
| Idempotentné príkazy | GDD §17 | `commandId` + `processed` | server test |
| Prihlásenie neprezradí existenciu účtu, rate limit | GDD §15.2 | `/api/auth/login` | server test |
| Frakcia sa uzamkne | GDD §5.1 | `/api/faction` | server test |
| Mapa sveta: X/Y, vyhľadávanie, neznáme územie neodhaľuje obsah | GDD §4.3, §15.5 | `WorldPage`, `/api/world` | server test |
| Každé tlačidlo funguje alebo je disabled s dôvodom | GDD §22 bod 75 | UI (`reason` pod tlačidlami) | manuálne + Playwright prechod |
| Dotykové plochy ≥ 44×44 px, mobile-first | GDD §15 | `styles.css` | manuálne |
| Centrálny katalóg + validátor schémy | GDD §22 bod 72 | `catalog.ts`, `validate.ts` | „katalóg prejde validátorom“ |
| Žiadna monetizácia, reálne peniaze, AI NPC v MVP | GDD §22 bod 81 | – | – |
