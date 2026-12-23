# Altersvorsorgedepot (2027) vs. Privates ETF-Depot

Eine moderne, statische Webanwendung zum direkten Vergleich des geplanten deutschen **Altersvorsorgedepots (ab 2027)** mit einem **privaten ETF-Depot**. Die App läuft komplett ohne Build-Step im Browser und lässt sich direkt über **GitHub Pages** hosten.

## Features

- **Live-Berechnung** bei jeder Anpassung von Slidern, Zahlenfeldern oder Schaltern
- **Vollständige deutsche Förder- & Steuerlogik (Stand 2026/2027)**:
  - **Altersvorsorgereformgesetz (BGBl. 2026 I Nr. 156)**: Mindesteigenbeitrag `120 €/Jahr` (`10 €/M.`), zweistufige Grundzulage (`50 %` bis `360 €`, `25 %` bis `1.800 €`), proportionale Kinderzulage (`1 €` je `1 €` Eigenbeitrag, max. `300 €/Kind`, zeitlich begrenzt auf die Kindergeld-Bezugsdauer), einmaliger `200 €` Berufseinsteigerbonus (`< 25 J.`), realistischer 1-Jahres-Zeitversatz der ZfA-Zulagengutschrift sowie Halbeinkünfteverfahren (`50 %` Ertragssteuerfreiheit ab Alter 62 & ≥ 12 J.) für ungeförderte Überhangbeiträge (`> 150 €/M.`, bis `6.840 €/J.`).
  - **Exakte Günstigerprüfung (§ 10a Abs. 2 EStG & § 4 Satz 2 SolzG)**: Echte § 32a EStG-Differenz inkl. `11,9 %` Grenz-Soli in der Milderungszone (`5,5 %` in der Vollzone) und Kirchensteuer nach Bundesland.
  - **Kirchensteuer & Progression im Alter**: Aktive Kirchensteuerpflicht wirkt konsistent heute (Erstattung), beim ETF-Depot (`27,82 %` BY/BW bzw. `28,00 %` übrige Länder) und im Alter auf AV-Depot & bAV; optionale **Einmalentnahme (0–30 %)** berücksichtigt den vollen Tarifprogressions-Effekt ohne Fünftelregelung (§ 22 Nr. 5 EStG).
  - **Privates ETF-Depot (FIFO & Vorabpauschale)**: Schrittweise FIFO-Entnahmesimulation (§ 20 Abs. 4 Satz 7 EStG) mit Steuerstundung, Teilfreistellung (`30 %`), dynamischem Vorabpauschalen-Drag (BMF-Basiszins `3,20 %`, optional freier Sparer-Pauschbetrag in der Ansparphase) und automatischem Sparer-Pauschbetrag (`1.000 €` Einzel / `2.000 €` Splitting).
  - **bAV & KV/PV-Freibetrag (§ 226 Abs. 2 SGB V 2026)**: Automatischer KV-Freibetrag (`197,75 €/M.`) und PV-Freigrenze auf die geschätzte bAV-Rente inkl. steuerlicher Absetzbarkeit im Alterseinkommen.
  - **Nominal- vs. Real-Darstellung** (Kaufkraft heute über die Fisher-Gleichung, direkt im Dashboard umschaltbar)
- **Interaktive Charts (Chart.js)** mit vertikaler Renteneintritts-Markierung, Netto/Brutto-Umschaltung und Offline-Fallback
- **Persistenz & Teilen**: Automatische Speicherung in `localStorage`, Live-Sync der URL-Query-Parameter („Szenario-Link kopieren“), Reset auf Standardwerte
- **Light-/Dark-Mode**, Smartphone-Optimierung mit Sticky-Ergebnisbar sowie optimierte **Druck- / PDF-Ansicht**

## Projektstruktur

```text
├── index.html   # Semantisches HTML5-Layout & Chart.js-Einbindung (CDN + Fallback)
├── styles.css   # Responsives FinTech-UI, CSS-Variablen, Light/Dark Mode & Print-CSS
├── app.js       # Reine Berechnungslogik (testbar) getrennt von DOM- & Chart-Controller
└── README.md    # Dokumentation der Annahmen & GitHub-Pages-Anleitung
```

## Modellannahmen & Stellschrauben

| Gruppe | Stellschrauben (Standardwerte) |
| --- | --- |
| **A. Persönlich & Zeitraum** | Alter `31` → Renteneintritt `67` → Endalter `85`, Kinder `0` (bei `≥ 1` Kind inkl. Kinderzulagen-Bezugsdauer, Default `20 J.`) |
| **B. Einkommen & Steuern (Heute)** | Bruttogehalt `100.000 €`, Grenzsteuersatz automatisch nach § 32a EStG 2026 (`42,0 %`, manuell anpassbar), Bundesland `Bayern`, Einzel-/Zusammenveranlagung, Kirchensteuer `0 %`, Soli automatisch (`~1,5 %` Ø / `11,9 %` Grenz-Soli in der Milderungszone) |
| **C. AV-Depot (ab 2027)** | Eigenbeitrag `150 €/M.` (Mindestbeitrag `10 €/M.`, Überhang bis `6.840 €/J.` nach Halbeinkünfteverfahren), Zulage `50 %` (≤ 360 €) / `25 %` (360,01–1.800 €), Kinderzulage `1 € je 1 €` bis `300 €/Kind`, Günstigerprüfung aktiv, TER `0,20 %` (iShares Core MSCI World), Einmalentnahme `0 %` (bis `30 %` inkl. Progression) |
| **D. Privates ETF-Depot** | Thesaurierend, Modus `Nach Steuererstattung` vs. `Gleiche Sparrate`, TER `0,20 %`, Abgeltungsteuer automatisch (`26,375 %` ohne KiSt, `27,82 %` BY/BW, `28,00 %` übrige Länder), Teilfreistellung `30 %`, Vorabpauschale-Drag dynamisch (Basiszins `3,20 %`), Sparer-Pauschbetrag automatisch (`1.000 €` Einzel / `2.000 €` Splitting) inkl. Toggle `Pauschbetrag in Ansparphase frei` |
| **E. Rendite & Inflation** | Ansparphase `6,0 % p.a.`, Auszahlungsphase `3,0 % p.a.`, Inflation `2,6 % p.a.` (Destatis Nov. 2026), Standard: **Real / Kaufkraft heute** (direkt im Dashboard umschaltbar) |
| **F. Rentenphase & bAV** | Grenzsteuersatz im Alter automatisch aus GRV + bAV (nach KV/PV) + AV-Rente nach § 32a EStG (`~28,8 %`, zzgl. ggf. KiSt/Soli), KV/PV AV-Depot `0 %`, GRV `2.400 €/M.` (`100 %` Besteuerung, `11,5 %` KV/PV), bAV `30 €` + `30 €` AG-Zuschuss (`5 %` / `2 %`, inkl. `197,75 €` KV-Freibetrag) |

### Rechenmethodik (Kurzfassung)

1. **Verzinsung & Zeitversatz**: Monatliche nachschüssige Verzinsung (`r / 12`) in Anspar- und Auszahlungsphase; ZfA-Zulagen werden realistisch zum **15. Mai des Folgejahres** gutgeschrieben. Bei `0 %` Rendite wird exakt linear ohne Division durch Null gerechnet.
2. **Inflation & Nominalprinzip (Scheingewinne)**: Im Modus *Real (Kaufkraft heute)* wird die reale Jahresrendite per Fisher-Gleichung ermittelt:
   $$r_{\text{real}} = \frac{1 + r_{\text{nom}}}{1 + i_{\text{Inflation}}} - 1$$
   Für Kapitalerträge (privates ETF-Depot sowie ungeförderter AV-Überhang `150–570 €/M.`) wird auch im Real-Modus das deutsche **Nominalprinzip (§ 20 Abs. 4 EStG)** abgebildet, sodass nominale Kursgewinne inkl. Inflation (Scheingewinne) korrekt besteuert werden.
3. **Besteuerung im Alter**:
   - **AV-Depot**: Nachgelagerte Besteuerung des geförderten Kapitals mit `Grenzsteuersatz im Alter × (1 + KiSt) + ggf. Alters-Soli + KV/PV`. Ungeförderte Überhangbeiträge (`> 150 €/M.` bis zur gesetzlichen Grenze `570 €/M.` / `6.840 €/J.`) werden nur auf den nominalen Ertrag besteuert (Halbeinkünfteverfahren: `50 %` steuerfrei ab Alter 62 & ≥ 12 J.). Bei einer Einmalentnahme (bis `30 %`) wird die volle Tarifprogression im Auszahlungsjahr (ohne Fünftelregelung) angesetzt.
   - **Privates ETF-Depot (FIFO & Steuerstundung):** Schrittweise monatliche Entnahmesimulation nach dem deutschen FIFO-Prinzip (§ 20 Abs. 4 Satz 7 EStG): Älteste ETF-Tranchen werden zuerst verkauft, nicht verkaufte Anteile bleiben steuerstundend investiert, und auch neue Gewinne während der Entnahmephase werden nach Teilfreistellung und jährlichem Sparer-Pauschbetrag mit der Abgeltungsteuer versteuert (ohne doppelten Vorabpauschale-Abzug in der Entnahmephase). Das angezeigte Netto-Endkapital entspricht dem Barwert dieser konstanten monatlichen Netto-Entnahmen.
4. **Standard-Szenario (`31 → 67 → 85`, `100.000 €` BY Einzel, `150 €/M.`, `6 %/3 %`, Real `2,6 %` Inflation)**:
   - **AV-Depot**: `150 €/M.` Eigenbeitrag (`103,43 €/M.` effektiv nach `559 €` Steuererstattung/J. inkl. `11,9 %` Grenz-Soli) + `540 €/J.` Grundzulage → **~109.836 € netto** (`518 €/M.` Netto-Zusatzrente, Kaufkraft heute).
   - **Privates ETF-Depot** (`103,43 €/M.` gleicher Netto-Einsatz, `1.000 €` Sparer-Pauschbetrag frei, inkl. Scheingewinnbesteuerung) → **~75.722 € netto** (`357 €/M.` Netto-Zusatzrente, Kaufkraft heute).

## GitHub Pages aktivieren

1. Repository auf GitHub öffnen (`Settings` → **Pages**).
2. Unter **Build and deployment** als Source **Deploy from a branch** wählen.
3. Branch **`main`** und Ordner **`/ (root)`** auswählen und auf **Save** klicken.
4. Nach wenigen Momenten ist die App unter `https://<username>.github.io/<repository>/` erreichbar.

## Hinweis

Dies ist eine vereinfachte finanzmathematische Modellrechnung mit konstanten Annahmen und stellt keine Steuer-, Rechts- oder Anlageberatung dar.