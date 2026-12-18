# Altersvorsorgedepot (2027) vs. Privates ETF-Depot

Eine moderne, statische Webanwendung zum direkten Vergleich des geplanten deutschen **Altersvorsorgedepots (ab 2027)** mit einem **privaten ETF-Depot**. Die App läuft komplett ohne Build-Step im Browser und lässt sich direkt über **GitHub Pages** hosten.

## Features

- **Live-Berechnung** bei jeder Anpassung von Slidern, Zahlenfeldern oder Schaltern
- **Vollständige Förder- & Steuerlogik**:
  - Zweistufige AV-Zulage (Stufe 1 bis 360 €/Jahr, Stufe 2 bis 1.800 €/Jahr) + Kinderzulage (ab 300 €/Jahr Eigenbeitrag)
  - Günstigerprüfung über den Sonderausgabenabzug inkl. Kirchensteuer & optionalem Solidaritätszuschlag
  - Vergleichsmodus **Gleicher effektiver Netto-Einsatz** vs. **Gleicher monatlicher Beitrag**
  - ETF-Teilfreistellung, Abgeltungsteuer inkl. Soli, Vorabpauschalen-Drag & Sparer-Pauschbetrag im Alter
  - **Nominal- vs. Real-Darstellung** (Kaufkraft heute über die Fisher-Gleichung)
  - Optionale **Einmalentnahme (0–30 %)** bei Renteneintritt sowie nachrichtliche Berechnung von gesetzlicher Rente & bAV
- **Interaktive Charts (Chart.js)** mit vertikaler Renteneintritts-Markierung, Netto/Brutto-Umschaltung und Offline-Fallback
- **Persistenz & Teilen**: Automatische Speicherung in `localStorage`, Live-Sync der URL-Query-Parameter („Szenario-Link kopieren“), Reset auf Standardwerte
- **Light-/Dark-Mode** sowie optimierte **Druck- / PDF-Ansicht**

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
| **A. Persönlich & Zeitraum** | Alter `31` → Renteneintritt `67` → Endalter `85`, Kinder `0` |
| **B. Einkommen & Steuern (Heute)** | Bruttogehalt `100.000 €`, Grenzsteuersatz automatisch nach § 32a EStG 2026 (`42,0 %`, manuell anpassbar), Bundesland `Bayern`, Kirchensteuer `0 %`, Soli automatisch (`~1,5 %` Milderungszone) |
| **C. AV-Depot (ab 2027)** | Eigenbeitrag `150 €/M.`, Zulage `50 %` (≤ 360 €) / `25 %` (360,01–1.800 €), Kinderzulage `300 €`, Günstigerprüfung aktiv, TER `0,20 %` (iShares Core MSCI World), Einmalentnahme `0 %` |
| **D. Privates ETF-Depot** | Thesaurierend, Modus `Nach Steuererstattung` vs. `Gleiche Sparrate`, TER `0,20 %` (iShares Core MSCI World), Abgeltungsteuer automatisch (`26,375 %` ohne KiSt, `27,82 %` BY/BW, `28,00 %` übrige Länder), Teilfreistellung `30 %`, Vorabpauschale-Drag dynamisch (`0,17 %` bei Standardwerten, Basiszins `3,20 %`), Sparer-Pauschbetrag `1.000 €/J.` |
| **E. Rendite & Inflation** | Ansparphase `6,0 % p.a.`, Auszahlungsphase `3,0 % p.a.`, Inflation `2,6 % p.a.` (Destatis Nov. 2026), Standard: **Real / Kaufkraft heute** (direkt im Dashboard umschaltbar) |
| **F. Rentenphase & bAV** | Grenzsteuersatz im Alter automatisch aus GRV + bAV + AV-Rente nach § 32a EStG (`~28,8 %`, manuell anpassbar), KV/PV AV-Depot `0 %`, GRV `2.400 €/M.` (`100 %` Besteuerung, `11,5 %` KV/PV), bAV `30 €` + `30 €` AG-Zuschuss (`5 %` / `2 %`) |

### Rechenmethodik (Kurzfassung)

1. **Verzinsung**: Monatliche nachschüssige Verzinsung (`r / 12`) in Anspar- und Auszahlungsphase; bei `0 %` Rendite wird exakt linear ohne Division durch Null gerechnet.
2. **Inflation**: Im Modus *Real (Kaufkraft heute)* wird die reale Jahresrendite per Fisher-Gleichung ermittelt:
   $$r_{\text{real}} = \frac{1 + r_{\text{nom}}}{1 + i_{\text{Inflation}}} - 1$$
3. **Besteuerung im Alter**:
   - **AV-Depot**: Nachgelagerte Besteuerung von 100 % der Einmalentnahme und der laufenden Auszahlungen mit `Grenzsteuersatz im Alter + KV/PV auf AV-Depot`.
   - **Privates ETF-Depot (FIFO & Steuerstundung):** Schrittweise monatliche Entnahmesimulation nach dem deutschen FIFO-Prinzip (§ 20 Abs. 4 Satz 7 EStG): Älteste ETF-Tranchen werden zuerst verkauft, nicht verkaufte Anteile bleiben steuerstundend investiert, und auch neue Gewinne während der Entnahmephase werden nach Teilfreistellung und jährlichem Sparer-Pauschbetrag mit der Abgeltungsteuer versteuert. Das angezeigte Netto-Endkapital entspricht dem Barwert dieser konstanten monatlichen Netto-Entnahmen.
4. **Standard-Benchmark (`31 → 67 → 85`, `150 €/M.`, `6 % p.a.`)**:
   - AV-Depot: `150 €` Eigenbeitrag + `45 €` Zulage/Monat → **~208.151 € netto** bei Renteneintritt.
   - Privates ETF-Depot (`113,10 €/M.` gleicher Netto-Einsatz nach `442,80 €` Steuererstattung/Jahr) → **~149.647 € netto** bei Renteneintritt.

## GitHub Pages aktivieren

1. Repository auf GitHub öffnen (`Settings` → **Pages**).
2. Unter **Build and deployment** als Source **Deploy from a branch** wählen.
3. Branch **`main`** und Ordner **`/ (root)`** auswählen und auf **Save** klicken.
4. Nach wenigen Momenten ist die App unter `https://<username>.github.io/<repository>/` erreichbar.

## Hinweis

Dies ist eine vereinfachte finanzmathematische Modellrechnung mit konstanten Annahmen und stellt keine Steuer-, Rechts- oder Anlageberatung dar.