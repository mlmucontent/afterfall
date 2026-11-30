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
