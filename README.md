# Beta

Dnevnik samokontrole za dijabetes tip 1 — glikemija, insulin i ugljeni hidrati na telefonu,
sa proračunom doze prema vodiču, nedeljnom tabelom kao na papirnom dnevniku i porodičnim
nalozima sa push obaveštenjima.

**Aplikacija:** https://tr1fa.github.io/Beta/

## Šta radi

- **Unos** za bilo koji datum i vreme: glikemija po terminu (našte, posle doručka, pre ručka …
  u toku noći), ugljeni hidrati obroka, data doza insulina, ketoni, glukoza u urinu, napomena.
- **Kalkulator doze** pre obroka:
  - *Šema lekara + korekcija* — uobičajena doza iz šeme ± korekciona doza
    („Pravilo 83": faktor osetljivosti = 83 ÷ ukupna dnevna doza; korekcija = (glikemija − 7) ÷ faktor);
  - *Prema UH + korekcija* — „Pravilo 500" (300 za malu decu): g UH po 1 j = 500 ÷ ukupna dnevna doza.
  - Predlog se zaokružuje naniže i (po izboru) ne prelazi opseg koji je propisao lekar (npr. 15 ± 2 j);
    niže doze zbog niske glikemije se ne podižu.
  - Upozorenja: hipoglikemija (< 3,5), niska glikemija (< 4), visoka (≥ 14 → ketoni), kada jesti posle injekcije.
- **Namirnice (Tabela 4)** sa ikonicama — brzi izbor čestih namirnica, korpa obroka, UH sa deklaracije.
- **Tabela** — nedeljni list identičan papirnom dnevniku, izbor meseca i nedelje, štampa / PDF na A4.
- **Grafikoni** — prosek, % u cilju, procena HbA1c, dnevni profil, insulin i UH po danima.
- **Bolest i ketoni**, **hipoglikemija** (postupak po stepenu), sažetak vodiča.
- **Porodica i nalog** — jedan nalog unosi podatke, ostali prate: vide unose uživo, dobijaju
  alarme (hipo, niska, visoka, ketoni), upozorenje kad doza kasni i mogu poslati podsetnik.
- **Push obaveštenja** i kad je aplikacija zatvorena (Web Push, VAPID) — podsetnici za dozu,
  merenje 2 h posle obroka, alarmi; podešavanje po osobi.
  - **Kontrola posle hipoglikemije:** pacijentu posle 15 min „Izmeri ponovo", porodici posle 30 min
    alarm ako nema novog merenja.
  - **Tihi sati** po osobi: tada stižu samo hitna obaveštenja (nizak šećer, hipoglikemija,
    umereni/veliki ketoni); ostalo stiže kad prođu, u jednom zbirnom obaveštenju.
  - **Večernji sažetak** u 21 h za porodicu: merenja, prosek, doze, hipoglikemije, ketoni.
- **Rezervna kopija** — fajl (po želji šifrovan AES-256), izvoz CSV, uvoz merenja sa glukometra.
- Radi i **bez naloga** — tada svi podaci ostaju samo na telefonu.

## Server

Supabase (EU — Frankfurt), besplatan plan:

- `supabase/schema.sql` — tabele (`members`, `days`, `docs`, `push_subs`, `activity`, `sent_log`, `push_held`),
  RLS po ulozi (`unos` / `prati` / `admin`), okidač koji posle svakog unosa zove push funkciju.
- `supabase/functions/push/` — Edge funkcija (Deno): alarmi posle unosa, podsetnici i
  „doza kasni" svakog minuta (pg_cron), podsetnik od porodice, test. Web Push šifrovanje
  (RFC 8291) i VAPID (RFC 8292) bez spoljnih biblioteka.
- `tools/server.py` — podešavanje i održavanje preko Supabase Management API:
  `setup`, `deploy`, `schema`, `users`, `password <ime>`, `tick`, `logs`, `sql`, `wipe --yes`.
  Token, ključevi, spisak naloga i privremene šifre stoje **van repozitorijuma**
  (`%USERPROFILE%\.tabledata\`).

## Privatnost

Ovaj repozitorijum sadrži **samo kod** — nikakve lične ni zdravstvene podatke, imena,
šeme terapije ni ključeve. `js/config.js` sadrži samo javne vrednosti (adresa projekta,
javni ključ, VAPID javni ključ); pristup podacima štite prijava i RLS pravila na serveru.
Nalozi se prave samo preko `tools/server.py` (javna registracija je isključena).

## Važno

Beta je pomoć u vođenju dnevnika i računanju prema vodiču; ne zamenjuje lekara.
Predlog doze uvek proverite i odluku donesite u dogovoru sa lekarom.

Izvor pravila i tabela: *Osnovni principi terapije insulinom kod dece i mladih sa dijabetesom melitusom tipa 1 —
Vodič za decu i roditelje*, 2. prošireno izdanje (Zdravković, Milenković, Plavšić, Živanović),
Institut za zdravstvenu zaštitu majke i deteta Srbije „Dr Vukan Čupić", Beograd 2006.

## Razvoj

Čist PWA bez build koraka (HTML/CSS/JS moduli).

- Lokalno: `py serve.py` → http://localhost:8080
- Testovi proračuna: otvoriti `tests/calc.test.html` preko lokalnog servera
- Testovi servera: `deno test -A tests/webpush.test.ts`, `deno run -A --no-check tests/push_e2e.ts`
- Ikonice: `py tools/make_icons.py`
- Objava: commit + push na `main` (GitHub Pages); pri svakoj izmeni povećati `CACHE` u `sw.js`
