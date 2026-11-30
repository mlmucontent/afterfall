# Otvorené otázky

> 30. 11. 2026: vlastník rozhodol, že ďalšie otázky rozhoduje Claude (cieľ: náročná, ale hrateľná hra).
> Q-01, Q-02, Q-03, Q-04, Q-07, Q-08, Q-12, Q-13 sú uzavreté – pozri D-13 až D-20 v decisions.md.

## Pôvodný zoznam

Tieto pravidlá v podkladoch chýbajú alebo sú výslovne OTVORENÉ. Engine ich nedomýšľa – sú vypnuté
alebo zablokované s viditeľným dôvodom v UI. Každá otázka by mala mať issue v GitHub trackeri.

| ID | Otázka | Dopad teraz | Zdroj |
|---|---|---|---|
| Q-01 | Vzorec migrácie: kedy a koľko obyvateľov príde (podmienky: jedlo, voda, bývanie, pracovníci)? Odchod pri hlade? | Populácia je fixne 8; nové domy len zvyšujú kapacitu. Pri hlade sa eviduje neuspokojený dopyt, nikto neodchádza. | econ-v1 §6, §10 |
| Q-02 | Denný vzorec spokojnosti a oneskorenie účinku. | Spokojnosť sa nepočíta, produktivita je 100 %. | GDD §7.3 |
| Q-03 | Percentuálne bonusy a slabiny frakcií. | Frakcie sa líšia len názvom a popisom. | GDD §3 |
| Q-04 | Odomykanie parciel: cena, podmienky, poradie. | Odomknutých je 3×3 parciel (D-02), ďalšie sú zamknuté. | GDD §4.5, econ-v1 §10 |
| Q-05 | Expanzia na susedné územie a kolonizácia: cena a podmienky. | Tlačidlá na mape sú zablokované (P2). | GDD §4.4 |
| Q-06 | Náklady na správu osady (sinky meny). | Mince sa míňajú len na stavby. | econ-v1 §10 |
| Q-07 | Výkon a pracovné miesta výrobných budov L2+ (farma, studňa, filtrácia, ťažba). | Upgrade výrobných budov je zablokovaný. Domy, sklady a adm. centrum majú tabuľky. | econ-v1 §9 |
| Q-08 | Cena, čas a pracovné miesta bane na zlato a mincovne v MVP (tabuľky v0.9 sú v konflikte). | Budovy sú v katalógu, engine ich podporuje a testuje, ale hráč ich nemôže postaviť. | econ-v1 §7, GDD príloha A |
| Q-09 | Obnova HP a opravy (materiály, čas). | HP je vždy 100 %, Opraviť je zablokované. | GDD §15.7 |
| Q-10 | Pri 100 % skladu: má sa kritická výroba obmedziť presne na pokrytie spotreby? | Teraz sa výroba zastaví na kapacite a pokračuje len do uvoľneného miesta (spotreba uvoľní miesto). | econ-v1 §8 |
| Q-11 | Je 2D mapa osady akceptovateľná pre MVP, alebo je 2.5D/3D podmienkou? | 2D SVG mapa. | GDD §16 |
| Q-12 | E-mail, overenie a obnova hesla – ktorá služba? | Účet len meno + heslo (D-01). | GDD §5.1, §15.2 |
| Q-13 | Kde bude hra hostovaná pre verejnú alfu (doména, databáza)? | Lokálny server alebo LAN. | – |
