# TableData

Dnevnik samokontrole za dijabetes tip 1 — glikemija, insulin i ugljeni hidrati na telefonu,
sa proračunom doze prema vodiču i nedeljnom tabelom kao na papirnom dnevniku.

**Aplikacija:** https://tr1fa.github.io/TableData/

## Šta radi

- **Unos** za bilo koji datum i vreme: glikemija po terminu (našte, posle doručka, pre ručka …
  u toku noći), ugljeni hidrati obroka, data doza insulina, ketoni, glukoza u urinu, napomena.
- **Kalkulator doze** pre obroka:
  - *Šema lekara + korekcija* — uobičajena doza iz šeme ± korekciona doza
    („Pravilo 83": faktor osetljivosti = 83 ÷ ukupna dnevna doza; korekcija = (glikemija − 7) ÷ faktor);
  - *Prema UH + korekcija* — „Pravilo 500" (300 za malu decu): g UH po 1 j = 500 ÷ ukupna dnevna doza.
  - Predlog se zaokružuje naniže i (po izboru) ne prelazi opseg koji je propisao lekar (npr. 15 ± 2 j);
    niže doze zbog niske glikemije se ne podižu.
  - Upozorenja: hipoglikemija (< 3,5), niska glikemija (< 4), ketoni (≥ 14), kada jesti posle injekcije.
- **Namirnice (Tabela 4)** — zbir UH obroka iz tabele ili sa deklaracije (UH na 100 g).
- **Tabela** — nedeljni list identičan papirnom dnevniku (plavo = bazalni, sivo = brzi/kratki insulin),
  izbor meseca i nedelje, štampa / PDF na A4.
- **Grafikoni** — prosek, % u cilju (Tabela 2, ISPAD), procena HbA1c, raspodela, glikemija po danima i
  dnevni profil, prosek po terminu, insulin i UH po danima, predlozi po „retrospektivnom metodu".
- **Bolest i ketoni** (Tabela 6), **hipoglikemija** (postupak po stepenu), sažetak vodiča.
- **Podsetnici** — obaveštenja dok je aplikacija aktivna + kalendar (.ics) sa dnevnim alarmima.
- **Rezervna kopija** — fajl (po želji šifrovan AES-256 lozinkom) za Drive/iCloud/Viber/mejl,
  vraćanje sa spajanjem, izvoz CSV za Excel, uvoz merenja sa glukometra (CSV).

## Privatnost

Svi podaci ostaju **samo na uređaju** (localStorage). Ovaj repozitorijum sadrži samo kod —
nikakve lične ni zdravstvene podatke. Šema terapije se unosi u aplikaciji pri prvom pokretanju.

## Važno

TableData je pomoć u vođenju dnevnika i računanju prema vodiču; ne zamenjuje lekara.
Predlog doze uvek proverite i odluku donesite u dogovoru sa lekarom.

Izvor pravila i tabela: *Osnovni principi terapije insulinom kod dece i mladih sa dijabetesom melitusom tipa 1 —
Vodič za decu i roditelje*, 2. prošireno izdanje (Zdravković, Milenković, Plavšić, Živanović),
Institut za zdravstvenu zaštitu majke i deteta Srbije „Dr Vukan Čupić", Beograd 2006.

## Razvoj

Čist PWA bez build koraka (HTML/CSS/JS moduli).

- Lokalno: `py serve.py` → http://localhost:8080
- Testovi proračuna: otvoriti `tests/calc.test.html` preko lokalnog servera
- Ikonice: `py tools/make_icons.py`
- Objava: commit + push na `main` (GitHub Pages); pri svakoj izmeni povećati `CACHE` u `sw.js`
