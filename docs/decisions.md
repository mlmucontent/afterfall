# Register rozhodnutí (NÁVRH)

Pravidlá doplnené na uzavretie implementačnej medzery. Nie sú to pôvodné rozhodnutia vlastníka –
všetky sú konfigurovateľné v `packages/engine/src/catalog.ts` (`RULES`) a dajú sa zmeniť.

| ID | Rozhodnutie | Dôvod | Kde |
|---|---|---|---|
| D-01 | Prihlásenie menom a heslom, bez e-mailu a jeho overenia. | Prototyp nemá e-mailovú službu; GDD §5.1 vyžaduje e-mail (pozri Q-12). | server `/api/auth/*` |
| D-02 | Na štarte je odomknutých 3×3 parciel v strede územia (30×30 modulov). | Rozpočet parciel je OTVORENÝ (econ-v1 §10). | `RULES.startUnlockedParcels` |
| D-03 | Svet 64×64 území, štartové územia po špirále od stredu s rozostupom 3, viditeľnosť v okruhu 3. | GDD neurčuje veľkosť sveta. | `RULES.worldSize`, `pickStartTerritory` |
| D-04 | Fronta má max. 5 položiek (bežiace + čakajúce). Náklady sa rezervujú pri zaradení. | econ-v1 §9 určuje rezerváciu, nie dĺžku fronty. | `RULES.maxQueueLength` |
| D-05 | Počas upgradu budova nevyrába; sklad, bývanie a fronty ostávajú na starom leveli. | GDD §8.1 bod 22 („počas výstavby neprodukuje“) aplikované aj na upgrade. | `sim.ts` |
| D-06 | Presun trvá 50 % času stavby aktuálneho levelu, je zadarmo, zaberá stavebnú frontu a počas neho budova nevyrába. Administratívne centrum sa nepresúva. Sklad/dom sa nedá presunúť, ak by zásoby/obyvatelia nemali kde byť. | GDD §8.1 bod 25 nedáva čas ani cenu. | `RULES.moveDurationFactor`, `canMoveBuilding` |
| D-07 | Potravinová farma má pôdorys 4×4 (podľa poľa na obilie v0.9), drevorubačský tábor 3×3. | Budovy nie sú v katalógu v0.9. | `catalog.ts` |
| D-08 | Zrušenie úlohy je zablokované, ak by sa refund nezmestil do skladu. | econ-v1 §1: žiadna surovina sa nesmie potichu stratiť. | `canCancel` |
| D-09 | Spotreba beží od prvej sekundy, aj počas výstavby prvých budov. Excel ju počas prvých 5,5 h ignoruje, preto sa engine líši o < 2 jednotky (testy majú toleranciu). | Presný model času (econ-v1 §1). | `economy.test.ts` |
| D-10 | Nová budova má predvolene obsadené všetky pracovné miesta; hráč ich zníži v paneli. | GDD §5.2: rutinné prideľovanie je automatické. | `commands.ts` |
| D-11 | Mincovňa: 1 pracovné miesto, 10 rudy → 1 minca/pracovník/deň. | econ-v1 §7 určuje pomer, nie pracovné miesta. Budova je zatiaľ zamknutá. | `catalog.ts` |
| D-12 | Budova pod 95 % sa riadi prioritou nastavenou hráčom; predvolene sú farma/voda Kritické, suroviny Dôležité, trh Voliteľný. | econ-v1 §1. | `catalog.ts` |
| D-13 | Výrobné budovy L1–L5: L1 = baseline; každý level +1 pracovné miesto a +1 jednotka výkonu na pracovníka (železo 4,4,5,5,6; zlato 2 stále). Cena ×1,35^(L−1), čas ×1,25^(L−1). Pôdorys +1 šírka na L3, +1 výška na L5. Studňa a filtrácia rovnakého levelu sú vyvážená linka. | Upgrade je efektívnejší na pracovníka aj na plochu než nová budova, ale stojí viac a môže naraziť na suseda – voľba „rásť do výšky alebo do šírky“. | `prod()` v `catalog.ts` |
| D-14 | Rast populácie: 1 obyvateľ za 32 h / populácia (min. 1 h, max. 8 h), kým je voľné bývanie a zásoba jedla aj vody vydrží 3 dni aj pre nového obyvateľa. Populácia teda rastie s levelom domov (rozhodnutie vlastníka). | Rýchly štart (8 → 10 za ~9 h), ale rast nepredbehne výrobu jedla a vody. | `RULES.population`, `growthBlocker` |
| D-15 | Hlad a smäd: neuspokojená spotreba sa sčítava; každé 3 človekodni bez jedla (2 bez vody) zomrie 1 obyvateľ. Pri úplnom nedostatku 8 ľudí → prvá smrť po 9 h, ďalšie postupne. Čiastočný deficit zabíja pomalšie. 2 zakladatelia prežijú vždy, aby sa osada dala obnoviť. Po obnovení zásob sa dlh vynuluje. | Požiadavka vlastníka: umierajú postupne podľa spotreby, nie naraz. Minimum 2 zabráni „mŕtvemu účtu“. | `step()`, `starvationThreshold` |
| D-16 | Spokojnosť sa zatiaľ nepočíta. | Hlad už trestá úmrtiami; ďalší trest (nižšia produktivita) by vytvoril špirálu, z ktorej sa nedá dostať. Vrátime ju, keď bude čo zlepšovať (luxus, bezpečnosť). | `RULES.happinessEnabled` |
| D-17 | Frakcie: Ľudia −10 % čas stavby; Roboti +15 % sklad, −25 % rýchlosť rastu; Cyborgovia −10 % cena upgradu, +10 % čas stavby; Mutanti +2 dni odolnosti voči hladu/smädu, +15 % rast, +10 % cena upgradu. | Situačné bonusy, každá frakcia má slabinu (GDD §3). | `FACTIONS[].mods` |
| D-18 | Parcely: susedná parcela, k-tá navyše stojí k × (150 dreva, 100 kameňa, 20 mincí). | Pôvodne 50 mincí × k – pri príjme ~1 minca/deň z mincovne by to trvalo týždne; časť ceny je preto v materiáloch. | `parcelCost`, príkaz `unlockParcel` |
| D-19 | Baňa na zlato L1: 250/200/60/10, 6 h, 5×5, 5 pracovníkov × 2 rudy. Mincovňa L1: 200/150/50/10, 4 h, 3×3, 1 pracovník × (10 rudy → 1 minca). | Pomer 10:1 je záväzný (econ-v1 §7); cena je zhruba ako 2 výrobné budovy, aby bola mincovňa strednodobý cieľ. | `catalog.ts` |
| D-20 | Online: Supabase Auth (e-mail + heslo, bez potvrdzovacieho e-mailu – účet vytvára server), herná logika v Edge Function `game`, stav osady v Postgres (JSONB) s optimistickým zamykaním cez `version`. Web na GitHub Pages. | Zadarmo, bez vlastného servera; ten istý engine ako lokálne. | `supabase/` |
| D-21 | Rýchlosť sveta `RULES.worldSpeed` (celé číslo 1–60), predvolene **1 = baseline**. Násobí výrobu, spotrebu, rast, hlad a skracuje stavby; pomery ostávajú presne zachované (test: 3× za 1 deň = 1× za 3 dni). | Playtest (`npm run playtest`): aktívny hráč pri 1× dosiahne za 30 dní 20 obyvateľov a 12 budov – stabilné, ale pomalé. Zmena rýchlosti by menila schválený baseline („1 herná s = 1 reálna s“), preto ostáva 1×, kým ju vlastník neschváli. | `step()`, `constructSeconds`, `upgradeSeconds` |
