/**
 * Altersvorsorgedepot (2027) vs. Privates ETF-Depot — Modellrechner
 *
 * Architektur:
 *  1. Pure Calculation Engine (keine DOM-Abhängigkeiten, direkt testbar)
 *  2. Formatierungs- & Persistenz-Hilfsfunktionen (localStorage + URL-Query)
 *  3. DOM-Controller & Chart.js-Visualisierung (inkl. Offline-Fallback & Dark Mode)
 */

(function (globalScope) {
  'use strict';

  /* ==========================================================================
     1. Standardwerte & reine Berechnungslogik (Pure Functions)
     ========================================================================== */

  const STORAGE_KEY = 'av_depot_rechner_state_v8';
  const THEME_STORAGE_KEY = 'av_depot_rechner_theme_v1';
  const BASISZINS_2026 = 3.2; // BMF-Schreiben v. 13.01.2026 (§ 18 Abs. 4 InvStG)

  const BUNDESLAENDER = Object.freeze({
    BW: { name: 'Baden-Württemberg', kist: 8, pvExtra: 0 },
    BY: { name: 'Bayern', kist: 8, pvExtra: 0 },
    BE: { name: 'Berlin', kist: 9, pvExtra: 0 },
    BB: { name: 'Brandenburg', kist: 9, pvExtra: 0 },
    HB: { name: 'Bremen', kist: 9, pvExtra: 0 },
    HH: { name: 'Hamburg', kist: 9, pvExtra: 0 },
    HE: { name: 'Hessen', kist: 9, pvExtra: 0 },
    MV: { name: 'Mecklenburg-Vorpommern', kist: 9, pvExtra: 0 },
    NI: { name: 'Niedersachsen', kist: 9, pvExtra: 0 },
    NW: { name: 'Nordrhein-Westfalen', kist: 9, pvExtra: 0 },
    RP: { name: 'Rheinland-Pfalz', kist: 9, pvExtra: 0 },
    SL: { name: 'Saarland', kist: 9, pvExtra: 0 },
    SN: { name: 'Sachsen', kist: 9, pvExtra: 0.005 },
    ST: { name: 'Sachsen-Anhalt', kist: 9, pvExtra: 0 },
    SH: { name: 'Schleswig-Holstein', kist: 9, pvExtra: 0 },
    TH: { name: 'Thüringen', kist: 9, pvExtra: 0 },
  });

  const DEFAULTS = Object.freeze({
    // A. Persönlich & Zeitraum
    aktuellesAlter: 31,
    rentenAlter: 67,
    endAlter: 85,
    anzahlKinder: 0,

    // B. Einkommen & Steuern (Heute)
    bruttoGehalt: 100000,
    grenzsteuerHeuteAuto: true,
    grenzsteuerHeute: 42,
    bundesland: 'BY',
    veranlagung: 'einzel', // 'einzel' | 'zusammen'
    kirchensteuerPflicht: false,
    kirchensteuerHeute: 0,
    soliAuto: true,
    soliHeute: 0,

    // C. Altersvorsorgedepot (AV-Depot ab 2027)
    eigenbeitragMonat: 150,
    zulageStufe1: 50,
    zulageStufe2: 25,
    kinderzulageProKind: 300,
    guenstigerpruefungAktiv: true,
    kostenAv: 0.2,
    einmalentnahmeProzent: 0,

    // D. Privates ETF-Depot (Vergleichsszenario, thesaurierend)
    vergleichsmodus: 'netto', // 'netto' | 'brutto'
    kostenEtf: 0.2,
    abgeltungsteuerAuto: true,
    abgeltungsteuer: 26.375,
    teilfreistellung: 30,
    steuerDragAuto: true,
    steuerDrag: 0.17,
    sparerPauschbetrag: 1000,

    // E. Rendite & Inflation
    renditeAnspar: 6.0,
    renditeAuszahlung: 3.0,
    inflation: 2.6,
    kaufkraftModus: 'real', // 'nominal' | 'real'

    // F. Rentenphase & nachgelagerte Besteuerung
    gesetzlicheRenteBrutto: 2400,
    besteuerungsanteilRente: 100,
    kvpvRente: 11.5,
    bavEigenbeitrag: 30,
    bavAgZuschuss: 30,
    bavRenditeAnspar: 5.0,
    bavRenditeAuszahlung: 2.0,
    grenzsteuerAlterAuto: true,
    grenzsteuerAlter: 30,
    kvpvAvDepot: 0,
  });

  const NUMERIC_BOUNDS = Object.freeze({
    aktuellesAlter: [18, 65],
    rentenAlter: [19, 85],
    endAlter: [20, 110],
    anzahlKinder: [0, 15],
    bruttoGehalt: [0, 1000000],
    grenzsteuerHeute: [0, 45],
    kirchensteuerHeute: [0, 9],
    soliHeute: [0, 5.5],
    eigenbeitragMonat: [0, 5000],
    zulageStufe1: [0, 100],
    zulageStufe2: [0, 100],
    kinderzulageProKind: [0, 1000],
    kostenAv: [0, 5],
    einmalentnahmeProzent: [0, 30],
    kostenEtf: [0, 5],
    abgeltungsteuer: [0, 45],
    teilfreistellung: [0, 100],
    steuerDrag: [0, 5],
    sparerPauschbetrag: [0, 10000],
    renditeAnspar: [0, 20],
    renditeAuszahlung: [0, 15],
    inflation: [0, 15],
    gesetzlicheRenteBrutto: [0, 15000],
    besteuerungsanteilRente: [0, 100],
    kvpvRente: [0, 30],
    bavEigenbeitrag: [0, 2000],
    bavAgZuschuss: [0, 2000],
    bavRenditeAnspar: [0, 15],
    bavRenditeAuszahlung: [0, 15],
    grenzsteuerAlter: [0, 45],
    kvpvAvDepot: [0, 30],
  });

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function toFiniteNumber(value, fallback) {
    if (value === null || value === undefined || value === '') return fallback;
    const parsed = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function parseBooleanFlag(value, fallback) {
    if (value === undefined || value === null) return fallback;
    return value === true || value === 'true' || value === '1';
  }

  /**
   * Tarifliche Einkommensteuer nach § 32a EStG (Tarif 2026).
   */
  function calcESt2026(zve) {
    const x = Math.floor(Math.max(0, zve));
    if (x <= 12348) return 0;
    if (x <= 17799) {
      const y = (x - 12348) / 10000;
      return Math.floor((914.51 * y + 1400) * y);
    }
    if (x <= 69878) {
      const z = (x - 17799) / 10000;
      return Math.floor((173.10 * z + 2397) * z + 1034.87);
    }
    if (x <= 277825) {
      return Math.floor(0.42 * x - 11135.63);
    }
    return Math.floor(0.45 * x - 19470.38);
  }

  /**
   * Automatischer Kirchensteuersatz nach Bundesland (8 % BY/BW, 9 % übrige Länder).
   */
  function getKirchensteuerRate(bundesland, kirchensteuerPflicht) {
    if (!kirchensteuerPflicht) return 0;
    const bl = BUNDESLAENDER[bundesland] || BUNDESLAENDER.NW;
    return bl.kist;
  }

  /**
   * Gesetzliche Abgeltungsteuer inkl. Soli und ggf. Kirchensteuer nach § 32d Abs. 1 EStG:
   * Formel mit Sonderausgaben-Minderung: e = 1 / (4 + k), Gesamt = e * (1 + 0,055 + k)
   * - ohne KiSt: 26,375 %
   * - 8 % KiSt (BY/BW): 27,819 % (~27,82 %)
   * - 9 % KiSt (übrige Länder): 27,995 % (~28,00 %)
   */
  function getAbgeltungsteuerRate(bundesland, kirchensteuerPflicht) {
    const k = getKirchensteuerRate(bundesland, kirchensteuerPflicht) / 100;
    const e = 1 / (4 + k);
    const totalPct = e * (1 + 0.055 + k) * 100;
    return Math.round(totalPct * 1000) / 1000;
  }

  /**
   * Schätzt den Solidaritätszuschlag nach §§ 3, 4 SolzG (2026/2027) aus Bruttojahresgehalt,
   * Kinderzahl, Veranlagungsart und Bundesland (PV-Besonderheit Sachsen).
   * Hinweis: Der Soli selbst ist bundeseinheitlich.
   */
  function estimateGermanSoli2026({
    bruttoGehalt = 100000,
    anzahlKinder = 0,
    bundesland = 'NW',
    veranlagung = 'einzel',
  } = {}) {
    const brutto = Math.max(0, Number(bruttoGehalt) || 0);
    const kinder = Math.max(0, Math.round(Number(anzahlKinder) || 0));
    const bl = BUNDESLAENDER[bundesland] || BUNDESLAENDER.NW;
    const isSplitting = veranlagung === 'zusammen';

    // Typische absetzbare Arbeitnehmer-Vorsorgeaufwendungen (Rechengrößen 2026)
    const rv = Math.min(brutto, 101400) * 0.093;
    const kvBasis = Math.min(brutto, 69750) * (0.073 * 0.96 + 0.0145);
    let pvRate = 0.018 + bl.pvExtra;
    if (kinder === 0) pvRate += 0.006;
    else if (kinder >= 2) pvRate -= Math.min(4, kinder - 1) * 0.0025;
    const pv = Math.min(brutto, 69750) * pvRate;

    const pauschalen = isSplitting ? 1230 + 72 : 1230 + 36;
    const zve = Math.max(0, brutto - rv - kvBasis - pv - pauschalen);

    // Kinderfreibetrag mindert die Soli-Bemessungsgrundlage (§ 3 Abs. 2 SolzG)
    const kinderFreibetrag = isSplitting ? 9756 : 4878;
    const zveSoli = Math.max(0, zve - kinder * kinderFreibetrag);

    const estSoli = isSplitting ? 2 * calcESt2026(zveSoli / 2) : calcESt2026(zveSoli);
    const freigrenze = isSplitting ? 40700 : 20350;

    let zone = 'null';
    let soliEuro = 0;
    let soliPct = 0;

    if (estSoli > freigrenze) {
      const mild = (estSoli - freigrenze) * 0.119;
      const full = estSoli * 0.055;
      if (mild < full) {
        zone = 'milderung';
        soliEuro = mild;
        soliPct = Math.round(((soliEuro / estSoli) * 100) * 100) / 100;
      } else {
        zone = 'voll';
        soliEuro = full;
        soliPct = 5.5;
      }
    }

    return {
      zve: Math.round(zve),
      estSoli,
      freigrenze,
      zone,
      soliEuro: Math.round(soliEuro),
      soliPct,
    };
  }

  /**
   * Exakter Grenzsteuersatz in % nach § 32a EStG (Tarif 2026) für Einzel- oder Zusammenveranlagung.
   */
  function calcMarginalEStRate2026(zve, veranlagung = 'einzel') {
    const isSplitting = veranlagung === 'zusammen';
    const x = Math.max(0, isSplitting ? zve / 2 : zve);
    let rate = 0;
    if (x <= 12348) {
      rate = 0;
    } else if (x <= 17799) {
      const y = (x - 12348) / 10000;
      rate = (1829.02 * y + 1400) / 100;
    } else if (x <= 69878) {
      const z = (x - 17799) / 10000;
      rate = (346.20 * z + 2397) / 100;
    } else if (x <= 277825) {
      rate = 42.0;
    } else {
      rate = 45.0;
    }
    return clamp(Math.round(rate * 10) / 10, 0, 45);
  }

  /**
   * Schätzt den heutigen Grenzsteuersatz (§ 32a EStG 2026) aus Bruttojahresgehalt,
   * Veranlagungsart, Bundesland und Kinderzahl (inkl. Günstigerprüfung Kinderfreibetrag § 31 EStG).
   */
  function estimateGrenzsteuerHeute2026({
    bruttoGehalt = 100000,
    anzahlKinder = 0,
    bundesland = 'BY',
    veranlagung = 'einzel',
  } = {}) {
    const soliBase = estimateGermanSoli2026({
      bruttoGehalt,
      anzahlKinder,
      bundesland,
      veranlagung,
    });
    const kinder = Math.max(0, Math.round(Number(anzahlKinder) || 0));
    const isSplitting = veranlagung === 'zusammen';
    const calcTotalESt = (z) => (isSplitting ? 2 * calcESt2026(z / 2) : calcESt2026(z));

    const zve = soliBase.zve;
    const kinderFreibetrag = isSplitting ? 9756 : 4878;
    const kindergeld = isSplitting ? 3060 : 1530;
    const zveMitKinder = Math.max(0, zve - kinder * kinderFreibetrag);
    const kinderFreibetragGuenstiger =
      kinder > 0 && calcTotalESt(zve) - calcTotalESt(zveMitKinder) > kinder * kindergeld;
    const zveEffektiv = kinderFreibetragGuenstiger ? zveMitKinder : zve;

    return {
      zve: Math.round(zveEffektiv),
      kinderFreibetragGuenstiger,
      rate: calcMarginalEStRate2026(zveEffektiv, veranlagung),
    };
  }

  /**
   * Schätzt den effektiven Grenzsteuersatz im Alter (§ 32a EStG 2026) auf die zusätzliche
   * AV-Depot-/bAV-Rente auf Basis des geschätzten Alterseinkommens in heutiger Kaufkraft
   * (GRV nach KV/PV + reale bAV-Rente + reale AV-Rente, ohne Verzerrung durch kalte Progression).
   */
  function estimateGrenzsteuerAlter2026(p = {}) {
    const isSplitting = p.veranlagung === 'zusammen';
    const ansparJahre = Math.max(1, (p.rentenAlter || 67) - (p.aktuellesAlter || 31));
    const ansparMonate = ansparJahre * 12;
    const entnahmeJahre = Math.max(1, (p.endAlter || 85) - (p.rentenAlter || 67));
    const entnahmeMonate = entnahmeJahre * 12;
    const inflation = toFiniteNumber(p.inflation, DEFAULTS.inflation);

    // Reale bAV-Bruttorente (heutige Kaufkraft passend zum Tarif 2026)
    const bavMonatsbeitrag = (p.bavEigenbeitrag || 0) + (p.bavAgZuschuss || 0);
    const rBavAnsparReal = toRealRate((p.bavRenditeAnspar || 0) / 100, inflation);
    const rBavAuszahlungReal = toRealRate((p.bavRenditeAuszahlung || 0) / 100, inflation);
    const bavKapitalReal = futureValueMonthly(bavMonatsbeitrag, rBavAnsparReal, ansparMonate);
    const bavRenteJahrReal = annuityMonthly(bavKapitalReal, rBavAuszahlungReal, entnahmeMonate) * 12;

    // Reale AV-Depot-Bruttorente (vor Steuern im Alter, keine Zirkularität)
    const eigenbeitragJahr = (p.eigenbeitragMonat || 0) * 12;
    const zulageStufe1Euro = Math.min(eigenbeitragJahr, 360) * ((p.zulageStufe1 || 0) / 100);
    const zulageStufe2Euro =
      Math.max(0, Math.min(eigenbeitragJahr, 1800) - 360) * ((p.zulageStufe2 || 0) / 100);
    const kinderzulageEuro =
      eigenbeitragJahr >= 300 ? (p.anzahlKinder || 0) * (p.kinderzulageProKind || 0) : 0;
    const avSparrateMonat = (p.eigenbeitragMonat || 0) + (zulageStufe1Euro + zulageStufe2Euro + kinderzulageEuro) / 12;
    const rAvAnsparReal = toRealRate(((p.renditeAnspar || 0) - (p.kostenAv || 0)) / 100, inflation);
    const rAvAuszahlungReal = toRealRate(((p.renditeAuszahlung || 0) - (p.kostenAv || 0)) / 100, inflation);
    const avKapitalReal = futureValueMonthly(avSparrateMonat, rAvAnsparReal, ansparMonate);
    const avRestKapitalReal = avKapitalReal * (1 - clamp(p.einmalentnahmeProzent || 0, 0, 30) / 100);
    const avRenteJahrReal = annuityMonthly(avRestKapitalReal, rAvAuszahlungReal, entnahmeMonate) * 12;

    // Steuerpflichtige GRV nach KV/PV + Pauschalen (§ 9a WK-Pauschale 102 € + 36 € Sonderausgaben)
    const grvBrutto = Math.max(0, p.gesetzlicheRenteBrutto || 0);
    const grvSteuerpflichtigJahr =
      Math.max(
        0,
        grvBrutto * ((p.besteuerungsanteilRente || 0) / 100) -
          grvBrutto * ((p.kvpvRente || 0) / 100)
      ) * 12;
    const pauschalenAlter = isSplitting ? 2 * (102 + 36) : 102 + 36;

    const zvEBasis = Math.max(0, grvSteuerpflichtigJahr + bavRenteJahrReal - pauschalenAlter);
    const zvEGesamt = zvEBasis + Math.max(0, avRenteJahrReal);

    const calcTotalESt = (z) => (isSplitting ? 2 * calcESt2026(z / 2) : calcESt2026(z));
    let rate;
    if (avRenteJahrReal >= 100) {
      const estDelta = calcTotalESt(zvEGesamt) - calcTotalESt(zvEBasis);
      rate = clamp(Math.round((estDelta / avRenteJahrReal) * 1000) / 10, 0, 45);
    } else {
      rate = calcMarginalEStRate2026(zvEBasis, p.veranlagung);
    }

    return {
      zvEBasis: Math.round(zvEBasis),
      zvEGesamt: Math.round(zvEGesamt),
      avRenteJahrReal: Math.round(avRenteJahrReal),
      rate,
    };
  }

  /**
   * Berechnet den effektiven jährlichen Rendite-Drag (in % p.a.) der Vorabpauschale
   * für einen thesaurierenden Aktien-ETF nach §§ 18, 19 Abs. 1 InvStG (BMF-Basiszins 2026: 3,20 %).
   * Berücksichtigt die volle Anrechnung bereits versteuerter Vorabpauschalen beim Verkauf,
   * sodass exakt der Zinseszinsverlust (ohne Doppelbesteuerung) ermittelt wird.
   */
  function estimateVorabpauschaleDrag({
    aktuellesAlter = 31,
    rentenAlter = 67,
    renditeAnspar = 6.0,
    kostenEtf = 0.2,
    abgeltungsteuer = 26.375,
    teilfreistellung = 30,
    basiszins = BASISZINS_2026,
  } = {}) {
    const years = Math.max(1, Math.round(rentenAlter - aktuellesAlter));
    const rNet = Math.max(0, (renditeAnspar - kostenEtf) / 100);
    const bz = Math.max(0, basiszins / 100);
    const effTax = clamp((abgeltungsteuer / 100) * (1 - teilfreistellung / 100), 0, 0.99);

    const basisertragPct = Math.min(bz * 0.7, rNet) * 100;
    const annualPrepayPct = Math.round(basisertragPct * effTax * 100) / 100;

    if (rNet <= 1e-9 || bz <= 0 || effTax <= 0) {
      return {
        basiszins,
        basisertragPct: 0,
        annualPrepayPct: 0,
        eqDragPct: 0,
      };
    }

    const pmt = 100; // skaleninvariant ohne Anspar-Freibetrag
    const im = rNet / 12;

    let balance = 0;
    let costBasis = 0;
    let vorabCredit = 0;

    for (let y = 0; y < years; y++) {
      const startVal = balance;
      for (let m = 0; m < 12; m++) {
        balance = balance * (1 + im) + pmt;
        costBasis += pmt;
      }
      const yearlyGain = Math.max(0, balance - startVal - pmt * 12);
      // § 18 Abs. 1 & 2 InvStG: ganzjährig auf Anfangsbestand + zeitanteilig (5,5/12) auf Sparplan
      const basisErtrag = (startVal + pmt * 12 * (5.5 / 12)) * 0.7 * bz;
      const vorab = Math.max(0, Math.min(basisErtrag, yearlyGain));
      const vorabTax = vorab * effTax;

      if (balance > 0 && vorabTax > 0) {
        const sellFrac = Math.min(1, vorabTax / balance);
        balance -= vorabTax;
        vorabCredit = (vorabCredit + vorab) * (1 - sellFrac);
        costBasis *= 1 - sellFrac;
      }
    }

    const finalGain = Math.max(0, balance - costBasis);
    const taxableAtSale = Math.max(0, finalGain - vorabCredit);
    const exactNet = balance - taxableAtSale * effTax;

    const months = years * 12;
    const netAtDrag = (drag) => {
      const r = rNet - drag;
      const i = r / 12;
      const fv = Math.abs(i) < 1e-12 ? pmt * months : pmt * ((Math.pow(1 + i, months) - 1) / i);
      const gain = Math.max(0, fv - pmt * months);
      return fv - gain * effTax;
    };

    const netZero = netAtDrag(0);
    if (exactNet >= netZero) {
      return { basiszins, basisertragPct: Math.round(basisertragPct * 100) / 100, annualPrepayPct, eqDragPct: 0 };
    }

    let lo = 0;
    let hi = rNet;
    for (let k = 0; k < 42; k++) {
      const mid = (lo + hi) / 2;
      if (netAtDrag(mid) > exactNet) lo = mid;
      else hi = mid;
    }

    const eqDragPct = Math.round(((lo + hi) / 2) * 10000) / 100;
    return {
      basiszins,
      basisertragPct: Math.round(basisertragPct * 100) / 100,
      annualPrepayPct,
      eqDragPct: clamp(eqDragPct, 0, 1.5),
    };
  }

  /**
   * Bereinigt und validiert alle Eingabeparameter inklusive Alters-Konsistenz.
   */
  function sanitizeInputs(raw = {}) {
    const out = { ...DEFAULTS };

    for (const [key, [min, max]] of Object.entries(NUMERIC_BOUNDS)) {
      const val = toFiniteNumber(raw[key], DEFAULTS[key]);
      out[key] = clamp(val, min, max);
    }

    // Ganzzahlen für Alter und Kinder
    out.aktuellesAlter = Math.round(out.aktuellesAlter);
    out.rentenAlter = Math.round(out.rentenAlter);
    out.endAlter = Math.round(out.endAlter);
    out.anzahlKinder = Math.round(out.anzahlKinder);

    // Alters-Invarianten: aktuellesAlter < rentenAlter < endAlter
    if (out.rentenAlter <= out.aktuellesAlter) {
      out.rentenAlter = out.aktuellesAlter + 1;
    }
    if (out.endAlter <= out.rentenAlter) {
      out.endAlter = out.rentenAlter + 1;
    }

    out.bundesland = BUNDESLAENDER[raw.bundesland] ? raw.bundesland : DEFAULTS.bundesland;
    out.veranlagung = raw.veranlagung === 'zusammen' ? 'zusammen' : 'einzel';

    out.guenstigerpruefungAktiv = parseBooleanFlag(
      raw.guenstigerpruefungAktiv,
      DEFAULTS.guenstigerpruefungAktiv
    );

    // Rückwärtskompatibilität für alte Links mit kirchensteuerHeute=8/9
    if (raw.kirchensteuerPflicht !== undefined) {
      out.kirchensteuerPflicht = parseBooleanFlag(raw.kirchensteuerPflicht, false);
    } else if (raw.kirchensteuerHeute !== undefined && toFiniteNumber(raw.kirchensteuerHeute, 0) > 0) {
      out.kirchensteuerPflicht = true;
      if (!raw.bundesland && toFiniteNumber(raw.kirchensteuerHeute, 0) === 8) {
        out.bundesland = 'BY';
      }
    }
    out.kirchensteuerHeute = getKirchensteuerRate(out.bundesland, out.kirchensteuerPflicht);

    out.soliAuto = parseBooleanFlag(raw.soliAuto, DEFAULTS.soliAuto);
    if (out.soliAuto) {
      const soliInfo = estimateGermanSoli2026(out);
      out.soliHeute = soliInfo.soliPct;
    }

    // Automatischer Grenzsteuersatz heute (§ 32a EStG 2026, manuell überschreibbar)
    if (raw.grenzsteuerHeuteAuto !== undefined) {
      out.grenzsteuerHeuteAuto = parseBooleanFlag(raw.grenzsteuerHeuteAuto, true);
    } else if (raw.grenzsteuerHeute !== undefined) {
      out.grenzsteuerHeuteAuto = false;
    } else {
      out.grenzsteuerHeuteAuto = true;
    }
    if (out.grenzsteuerHeuteAuto) {
      out.grenzsteuerHeute = estimateGrenzsteuerHeute2026(out).rate;
    }

    // Automatische Abgeltungsteuer inkl. Soli & ggf. KiSt (§ 32d Abs. 1 EStG)
    // Muss vor der Vorabpauschale berechnet werden, da diese die Abgeltungsteuer nutzt
    if (raw.abgeltungsteuerAuto !== undefined) {
      out.abgeltungsteuerAuto = parseBooleanFlag(raw.abgeltungsteuerAuto, true);
    } else if (raw.abgeltungsteuer !== undefined) {
      out.abgeltungsteuerAuto = false;
    } else {
      out.abgeltungsteuerAuto = true;
    }
    if (out.abgeltungsteuerAuto) {
      out.abgeltungsteuer = getAbgeltungsteuerRate(out.bundesland, out.kirchensteuerPflicht);
    }

    // Dynamische Vorabpauschale für thesaurierende ETFs (sofern nicht manuell überschrieben)
    if (raw.steuerDragAuto !== undefined) {
      out.steuerDragAuto = parseBooleanFlag(raw.steuerDragAuto, true);
    } else if (raw.steuerDrag !== undefined) {
      out.steuerDragAuto = false;
    } else {
      out.steuerDragAuto = true;
    }

    if (out.steuerDragAuto) {
      const vpInfo = estimateVorabpauschaleDrag(out);
      out.steuerDrag = vpInfo.eqDragPct;
    }

    // Automatischer Grenzsteuersatz im Alter (§ 32a EStG 2026, manuell überschreibbar)
    if (raw.grenzsteuerAlterAuto !== undefined) {
      out.grenzsteuerAlterAuto = parseBooleanFlag(raw.grenzsteuerAlterAuto, true);
    } else if (raw.grenzsteuerAlter !== undefined) {
      out.grenzsteuerAlterAuto = false;
    } else {
      out.grenzsteuerAlterAuto = true;
    }
    if (out.grenzsteuerAlterAuto) {
      out.grenzsteuerAlter = estimateGrenzsteuerAlter2026(out).rate;
    }

    out.vergleichsmodus = raw.vergleichsmodus === 'brutto' ? 'brutto' : 'netto';
    out.kaufkraftModus =
      raw.kaufkraftModus === 'nominal'
        ? 'nominal'
        : raw.kaufkraftModus === 'real'
          ? 'real'
          : DEFAULTS.kaufkraftModus;

    return out;
  }

  /**
   * Fisher-Gleichung: Reale Rendite aus nominaler Rendite und Inflationsrate (in %).
   */
  function toRealRate(nominalRate, inflationPct) {
    const inf = inflationPct / 100;
    return (1 + nominalRate) / (1 + inf) - 1;
  }

  /**
   * Endwert einer nachschüssigen monatlichen Sparrate (mit Schutz gegen Division durch 0).
   */
  function futureValueMonthly(monthlyPmt, annualRate, months) {
    if (months <= 0 || monthlyPmt === 0) return 0;
    const i = annualRate / 12;
    if (Math.abs(i) < 1e-12) {
      return monthlyPmt * months;
    }
    const factor = Math.pow(1 + i, months);
    const result = monthlyPmt * ((factor - 1) / i);
    return Number.isFinite(result) ? Math.max(0, result) : 0;
  }

  /**
   * Monatliche nachschüssige Entnahmerate (Annuität) über `months` Monate
   * bis Kapital = 0 (mit Schutz gegen Division durch 0).
   */
  function annuityMonthly(capital, annualRate, months) {
    if (months <= 0 || capital <= 0) return 0;
    const i = annualRate / 12;
    if (Math.abs(i) < 1e-12) {
      return capital / months;
    }
    const factor = Math.pow(1 + i, months);
    const denom = factor - 1;
    if (Math.abs(denom) < 1e-12) {
      return capital / months;
    }
    const result = (capital * (i * factor)) / denom;
    return Number.isFinite(result) ? Math.max(0, result) : 0;
  }

  /**
   * Simuliert die Restkapitalentwicklung während der Entnahmephase nach `elapsedMonths`.
   */
  function remainingAnnuityBalance(startCapital, monthlyWithdrawal, annualRate, elapsedMonths, totalMonths) {
    if (startCapital <= 0 || elapsedMonths >= totalMonths) return 0;
    if (elapsedMonths <= 0) return startCapital;
    const i = annualRate / 12;
    if (Math.abs(i) < 1e-12) {
      return Math.max(0, startCapital - monthlyWithdrawal * elapsedMonths);
    }
    const factor = Math.pow(1 + i, elapsedMonths);
    const balance = startCapital * factor - monthlyWithdrawal * ((factor - 1) / i);
    return Number.isFinite(balance) ? Math.max(0, balance) : 0;
  }

  /**
   * Barwert (Present Value) einer konstanten nachschüssigen monatlichen Entnahmerate
   * über `months` Monate bei jährlicher Rendite `annualRate` (Inverse zu `annuityMonthly`).
   */
  function presentValueMonthly(monthlyPmt, annualRate, months) {
    if (months <= 0 || monthlyPmt <= 0) return 0;
    const i = annualRate / 12;
    if (Math.abs(i) < 1e-12) {
      return monthlyPmt * months;
    }
    const factor = Math.pow(1 + i, months);
    const denom = i * factor;
    if (Math.abs(denom) < 1e-15) {
      return monthlyPmt * months;
    }
    const result = monthlyPmt * ((factor - 1) / denom);
    return Number.isFinite(result) ? Math.max(0, result) : 0;
  }

  /**
   * Simuliert die ETF-Anspar- und Entnahmephase monatsgenau nach dem deutschen FIFO-Prinzip
   * (§ 20 Abs. 4 Satz 7 EStG + § 20 InvStG):
   *  - Älteste Anteilstranchen werden zuerst verkauft (höherer Gewinnanteil zu Rentenbeginn).
   *  - Nicht verkaufte Anteile bleiben voll investiert (Steuerstundungseffekt).
   *  - Auch während der Entnahmephase entstehende Gewinne werden beim Verkauf versteuert.
   *  - Der Sparer-Pauschbetrag wird exakt jahrweise (ohne Rücktrag ungenutzter Reste) angerechnet.
   * Ermittelt per Bisektion die konstante monatliche Netto-Zusatzrente bis Kapital = 0 €.
   */
  function simulateEtfFifoWithdrawal({
    sparrateMonat = 0,
    rAnspar = 0,
    ansparMonate = 0,
    rAuszahlung = 0,
    entnahmeMonate = 0,
    teilfreistellungPct = 30,
    abgeltungsteuerPct = 26.375,
    sparerPauschbetragJahr = 1000,
  } = {}) {
    const entnahmeJahre = Math.max(0, Math.round(entnahmeMonate / 12));
    if (sparrateMonat <= 0 || ansparMonate <= 0 || entnahmeMonate <= 0) {
      return {
        bruttoEndkapital: 0,
        monatsrenteNetto: 0,
        nettoBarwert: 0,
        steuerBarwert: 0,
        steuerGesamtEntnahme: 0,
        freibetragGenutztGesamt: 0,
        yearlyBrutto: new Array(entnahmeJahre).fill(0),
        yearlyNetto: new Array(entnahmeJahre).fill(0),
      };
    }

    const gAnspar = Math.max(1e-6, 1 + rAnspar / 12);
    const gAuszahlung = Math.max(1e-6, 1 + rAuszahlung / 12);
    const tfsFactor = clamp(1 - teilfreistellungPct / 100, 0, 1);
    const abgRate = clamp(abgeltungsteuerPct / 100, 0, 0.99);
    const pauschbetrag = Math.max(0, sparerPauschbetragJahr || 0);

    // Monatliche ETF-Tranchen (nachschüssig, ältester Kauf zuerst -> Index 0)
    const baseLots = new Array(ansparMonate);
    let price = 1;
    for (let m = 0; m < ansparMonate; m++) {
      if (m > 0) price *= gAnspar;
      baseLots[m] = {
        shares: sparrateMonat / price,
        costPerShare: price,
      };
    }
    const retPrice = price;
    let bruttoEndkapital = 0;
    for (let m = 0; m < ansparMonate; m++) {
      bruttoEndkapital += baseLots[m].shares * retPrice;
    }

    function runWithdrawal(targetNet, recordYearly) {
      const lots = new Array(ansparMonate);
      for (let m = 0; m < ansparMonate; m++) {
        lots[m] = { shares: baseLots[m].shares, costPerShare: baseLots[m].costPerShare };
      }

      let head = 0;
      let curPrice = retPrice;
      let remFreibetrag = pauschbetrag;
      let totalTax = 0;
      let totalUsedFreibetrag = 0;
      const yearlyBrutto = recordYearly ? [] : null;
      const yearlyNetto = recordYearly ? [] : null;

      for (let t = 1; t <= entnahmeMonate; t++) {
        if ((t - 1) % 12 === 0) {
          remFreibetrag = pauschbetrag;
        }
        curPrice *= gAuszahlung;

        let needNet = targetNet;
        while (needNet > 1e-9 && head < lots.length) {
          const lot = lots[head];
          const lotVal = lot.shares * curPrice;
          if (lotVal <= 1e-12) {
            head++;
            continue;
          }

          const gainFrac = Math.max(0, (curPrice - lot.costPerShare) / curPrice);
          const taxableFrac = gainFrac * tfsFactor;
          const lotTaxable = lotVal * taxableFrac;
          const usedFreeFull = Math.min(remFreibetrag, lotTaxable);
          const lotTaxFull = Math.max(0, lotTaxable - usedFreeFull) * abgRate;
          const lotNetFull = lotVal - lotTaxFull;

          if (lotNetFull <= needNet + 1e-9) {
            needNet -= lotNetFull;
            remFreibetrag -= usedFreeFull;
            totalUsedFreibetrag += usedFreeFull;
            totalTax += lotTaxFull;
            lot.shares = 0;
            head++;
          } else {
            let proceeds;
            let tax;
            let usedFree;
            if (taxableFrac <= 1e-12 || abgRate <= 0) {
              proceeds = needNet;
              tax = 0;
              usedFree = Math.min(remFreibetrag, proceeds * taxableFrac);
            } else {
              const pFree = remFreibetrag / taxableFrac;
              if (needNet <= pFree) {
                proceeds = needNet;
                usedFree = proceeds * taxableFrac;
                tax = 0;
              } else {
                const effRate = taxableFrac * abgRate;
                const pTaxed = (needNet - pFree) / (1 - effRate);
                proceeds = pFree + pTaxed;
                usedFree = remFreibetrag;
                tax = pTaxed * effRate;
              }
            }

            const soldShares = Math.min(lot.shares, proceeds / curPrice);
            lot.shares -= soldShares;
            remFreibetrag = Math.max(0, remFreibetrag - usedFree);
            totalUsedFreibetrag += usedFree;
            totalTax += tax;
            needNet = 0;
          }
        }

        if (needNet > 1e-6) {
          return { ok: false };
        }

        if (recordYearly && t % 12 === 0) {
          let remBrutto = 0;
          for (let k = head; k < lots.length; k++) {
            remBrutto += lots[k].shares * curPrice;
          }
          const remMonths = entnahmeMonate - t;
          yearlyBrutto.push(remMonths === 0 ? 0 : Math.max(0, remBrutto));
          yearlyNetto.push(remMonths === 0 ? 0 : presentValueMonthly(targetNet, rAuszahlung, remMonths));
        }
      }

      return {
        ok: true,
        totalTax,
        totalUsedFreibetrag,
        yearlyBrutto,
        yearlyNetto,
      };
    }

    const maxGrossPmt = annuityMonthly(bruttoEndkapital, rAuszahlung, entnahmeMonate);
    if (maxGrossPmt <= 0 || !Number.isFinite(maxGrossPmt)) {
      return {
        bruttoEndkapital,
        monatsrenteNetto: 0,
        nettoBarwert: 0,
        steuerBarwert: bruttoEndkapital,
        steuerGesamtEntnahme: 0,
        freibetragGenutztGesamt: 0,
        yearlyBrutto: new Array(entnahmeJahre).fill(0),
        yearlyNetto: new Array(entnahmeJahre).fill(0),
      };
    }

    // Bisektion für exakte konstante monatliche Netto-Entnahme bis Kapital = 0 €
    let lo = 0;
    let hi = maxGrossPmt;
    for (let k = 0; k < 48; k++) {
      const mid = (lo + hi) / 2;
      if (runWithdrawal(mid, false).ok) {
        lo = mid;
      } else {
        hi = mid;
      }
    }

    const finalSim = runWithdrawal(lo, true);
    const nettoBarwert = Math.min(
      bruttoEndkapital,
      presentValueMonthly(lo, rAuszahlung, entnahmeMonate)
    );
    const steuerBarwert = Math.max(0, bruttoEndkapital - nettoBarwert);

    return {
      bruttoEndkapital,
      monatsrenteNetto: lo,
      nettoBarwert,
      steuerBarwert,
      steuerGesamtEntnahme: finalSim.ok ? finalSim.totalTax : 0,
      freibetragGenutztGesamt: finalSim.ok ? finalSim.totalUsedFreibetrag : 0,
      yearlyBrutto: finalSim.ok ? finalSim.yearlyBrutto : new Array(entnahmeJahre).fill(0),
      yearlyNetto: finalSim.ok ? finalSim.yearlyNetto : new Array(entnahmeJahre).fill(0),
    };
  }

  /**
   * Vollständige Szenario-Berechnung für AV-Depot, Privates ETF-Depot und Rentenüberblick.
   */
  function calculateScenario(rawInputs) {
    const p = sanitizeInputs(rawInputs);

    const ansparJahre = p.rentenAlter - p.aktuellesAlter;
    const ansparMonate = ansparJahre * 12;
    const entnahmeJahre = p.endAlter - p.rentenAlter;
    const entnahmeMonate = entnahmeJahre * 12;

    // 1. AV-Zulage (jährlich)
    const eigenbeitragJahr = p.eigenbeitragMonat * 12;
    const zulageStufe1Euro = Math.min(eigenbeitragJahr, 360) * (p.zulageStufe1 / 100);
    const zulageStufe2Euro = Math.max(0, Math.min(eigenbeitragJahr, 1800) - 360) * (p.zulageStufe2 / 100);
    const kinderzulageEuro = eigenbeitragJahr >= 300 ? p.anzahlKinder * p.kinderzulageProKind : 0;
    const zulageGesamt = zulageStufe1Euro + zulageStufe2Euro + kinderzulageEuro;

    // 2. Günstigerprüfung (jährlich)
    const sonderausgaben = Math.min(eigenbeitragJahr, 1800) + zulageGesamt;
    const steuersatzHeuteEffektiv =
      (p.grenzsteuerHeute / 100) * (1 + p.kirchensteuerHeute / 100 + p.soliHeute / 100);
    const steuererstattungJahr = p.guenstigerpruefungAktiv
      ? Math.max(0, sonderausgaben * steuersatzHeuteEffektiv - zulageGesamt)
      : 0;
    const effektiverNettoEinsatzMonat = Math.max(0, (eigenbeitragJahr - steuererstattungJahr) / 12);
    const foerderungJahr = zulageGesamt + steuererstattungJahr;
    const foerderquotePct = eigenbeitragJahr > 0 ? (foerderungJahr / eigenbeitragJahr) * 100 : 0;

    // 3. Effektive Nettorenditen (nominal & ggf. real über Fisher-Gleichung)
    const isReal = p.kaufkraftModus === 'real';

    const rAvAnsparNom = (p.renditeAnspar - p.kostenAv) / 100;
    const rAvAuszahlungNom = (p.renditeAuszahlung - p.kostenAv) / 100;
    const rEtfAnsparNom = (p.renditeAnspar - p.kostenEtf - p.steuerDrag) / 100;
    const rEtfAuszahlungNom = (p.renditeAuszahlung - p.kostenEtf - p.steuerDrag) / 100;
    const rBavAnsparNom = p.bavRenditeAnspar / 100;
    const rBavAuszahlungNom = p.bavRenditeAuszahlung / 100;

    const rAvAnspar = isReal ? toRealRate(rAvAnsparNom, p.inflation) : rAvAnsparNom;
    const rAvAuszahlung = isReal ? toRealRate(rAvAuszahlungNom, p.inflation) : rAvAuszahlungNom;
    const rEtfAnspar = isReal ? toRealRate(rEtfAnsparNom, p.inflation) : rEtfAnsparNom;
    const rEtfAuszahlung = isReal ? toRealRate(rEtfAuszahlungNom, p.inflation) : rEtfAuszahlungNom;
    const rBavAnspar = isReal ? toRealRate(rBavAnsparNom, p.inflation) : rBavAnsparNom;
    const rBavAuszahlung = isReal ? toRealRate(rBavAuszahlungNom, p.inflation) : rBavAuszahlungNom;

    // 4a. AV-Depot Berechnung
    const avSparrateMonat = p.eigenbeitragMonat + zulageGesamt / 12;
    const avEigenbeitraegeGesamt = p.eigenbeitragMonat * ansparMonate;
    const avZulagenGesamt = zulageGesamt * ansparJahre;
    const avSteuererstattungGesamt = steuererstattungJahr * ansparJahre;
    const avEffektiverNettoEinsatzGesamt = effektiverNettoEinsatzMonat * ansparMonate;

    const avBruttoEndkapital = futureValueMonthly(avSparrateMonat, rAvAnspar, ansparMonate);
    const avGewinn = avBruttoEndkapital - (avEigenbeitraegeGesamt + avZulagenGesamt);
    const avAbgabenSatz = clamp((p.grenzsteuerAlter + p.kvpvAvDepot) / 100, 0, 1);

    const avSteuerBeiRenteneintritt = avBruttoEndkapital * avAbgabenSatz;
    const avNettoEndkapital = avBruttoEndkapital - avSteuerBeiRenteneintritt;

    const avEinmalentnahmeBrutto = avBruttoEndkapital * (p.einmalentnahmeProzent / 100);
    const avEinmalentnahmeNetto = avEinmalentnahmeBrutto * (1 - avAbgabenSatz);

    const avRestkapitalBrutto = avBruttoEndkapital - avEinmalentnahmeBrutto;
    const avRestkapitalNetto = avRestkapitalBrutto * (1 - avAbgabenSatz);

    const avMonatsrenteBrutto = annuityMonthly(avRestkapitalBrutto, rAvAuszahlung, entnahmeMonate);
    const avMonatsrenteNetto = avMonatsrenteBrutto * (1 - avAbgabenSatz);
    const avGesamtAuszahlungNetto = avEinmalentnahmeNetto + avMonatsrenteNetto * entnahmeMonate;

    // 4b. Privates ETF-Depot Berechnung (schrittweise FIFO-Entnahmesimulation inkl. Steuerstundung)
    const etfSparrateMonat =
      p.vergleichsmodus === 'netto' ? effektiverNettoEinsatzMonat : p.eigenbeitragMonat;
    const etfEinzahlungenGesamt = etfSparrateMonat * ansparMonate;
    const etfFifo = simulateEtfFifoWithdrawal({
      sparrateMonat: etfSparrateMonat,
      rAnspar: rEtfAnspar,
      ansparMonate,
      rAuszahlung: rEtfAuszahlung,
      entnahmeMonate,
      teilfreistellungPct: p.teilfreistellung,
      abgeltungsteuerPct: p.abgeltungsteuer,
      sparerPauschbetragJahr: p.sparerPauschbetrag,
    });

    const etfBruttoEndkapital = etfFifo.bruttoEndkapital;
    const etfGewinn = Math.max(0, etfBruttoEndkapital - etfEinzahlungenGesamt);
    const etfGewinnAnteil = etfBruttoEndkapital > 0 ? etfGewinn / etfBruttoEndkapital : 0;

    // Barwert der FIFO-Steuern bei Renteneintritt -> konsistent zu Brutto-Endkapital & Netto-Rente
    const etfSteuerBeiRenteneintritt = etfFifo.steuerBarwert;
    const etfNettoEndkapital = etfFifo.nettoBarwert;
    const etfSteuerGesamtEntnahme = etfFifo.steuerGesamtEntnahme;
    const etfFreibetragGenutztGesamt = etfFifo.freibetragGenutztGesamt;

    const etfMonatsrenteBrutto = annuityMonthly(etfBruttoEndkapital, rEtfAuszahlung, entnahmeMonate);
    const etfMonatsrenteNetto = etfFifo.monatsrenteNetto;
    const etfGesamtAuszahlungNetto = etfMonatsrenteNetto * entnahmeMonate;

    // 4c. Vergleich & Vorsprung
    const diffNettoEndkapital = avNettoEndkapital - etfNettoEndkapital;
    const diffNettoEndkapitalPct =
      etfNettoEndkapital > 0
        ? (diffNettoEndkapital / etfNettoEndkapital) * 100
        : avNettoEndkapital > 0
          ? null
          : 0;
    const diffMonatsrenteNetto = avMonatsrenteNetto - etfMonatsrenteNetto;

    // 4d. bAV & Gesamtüberblick im Alter (nachrichtlich)
    const bavMonatsbeitrag = p.bavEigenbeitrag + p.bavAgZuschuss;
    const bavBruttoEndkapital = futureValueMonthly(bavMonatsbeitrag, rBavAnspar, ansparMonate);
    const bavMonatsrenteBrutto = annuityMonthly(bavBruttoEndkapital, rBavAuszahlung, entnahmeMonate);
    const bavMonatsrenteNetto = bavMonatsrenteBrutto * Math.max(0, 1 - p.grenzsteuerAlter / 100);

    const grvNachKvPvMonat = p.gesetzlicheRenteBrutto * (1 - p.kvpvRente / 100);
    const grvSteuerpflichtigNachKvPvMonat = Math.max(
      0,
      p.gesetzlicheRenteBrutto * (p.besteuerungsanteilRente / 100) -
        p.gesetzlicheRenteBrutto * (p.kvpvRente / 100)
    );
    const zvEAlterMonat = grvSteuerpflichtigNachKvPvMonat + bavMonatsrenteBrutto;
    const zvEAlterJahr = zvEAlterMonat * 12;

    // 5. Jährliche Zeitreihe über Anspar- und Entnahmephase
    const etfEffGainTaxFactor = etfGewinn > 0 ? etfSteuerBeiRenteneintritt / etfGewinn : 0;
    const etfEffCapTaxRatio =
      etfBruttoEndkapital > 0 ? etfSteuerBeiRenteneintritt / etfBruttoEndkapital : 0;

    const timeline = [];
    for (let age = p.aktuellesAlter; age <= p.endAlter; age++) {
      if (age <= p.rentenAlter) {
        const elapsedMonths = (age - p.aktuellesAlter) * 12;
        const avBrutto = futureValueMonthly(avSparrateMonat, rAvAnspar, elapsedMonths);
        const avNetto = avBrutto * (1 - avAbgabenSatz);

        let etfBrutto;
        let etfNetto;
        if (age === p.rentenAlter) {
          etfBrutto = etfBruttoEndkapital;
          etfNetto = etfNettoEndkapital;
        } else {
          etfBrutto = futureValueMonthly(etfSparrateMonat, rEtfAnspar, elapsedMonths);
          const etfEinz = etfSparrateMonat * elapsedMonths;
          const etfGew = Math.max(0, etfBrutto - etfEinz);
          const etfTaxProj =
            etfGewinn > 0 ? etfGew * etfEffGainTaxFactor : etfBrutto * etfEffCapTaxRatio;
          etfNetto = Math.max(0, etfBrutto - etfTaxProj);
        }

        timeline.push({
          age,
          phase: age === p.rentenAlter ? 'retirement' : 'accumulation',
          avBrutto,
          avNetto,
          etfBrutto,
          etfNetto,
        });
      } else {
        const withdrawYearIdx = age - p.rentenAlter - 1;
        const withdrawMonths = (age - p.rentenAlter) * 12;
        const avBrutto = remainingAnnuityBalance(
          avRestkapitalBrutto,
          avMonatsrenteBrutto,
          rAvAuszahlung,
          withdrawMonths,
          entnahmeMonate
        );
        const avNetto = remainingAnnuityBalance(
          avRestkapitalNetto,
          avMonatsrenteNetto,
          rAvAuszahlung,
          withdrawMonths,
          entnahmeMonate
        );
        const etfBrutto =
          etfFifo.yearlyBrutto[withdrawYearIdx] !== undefined
            ? etfFifo.yearlyBrutto[withdrawYearIdx]
            : 0;
        const etfNetto =
          etfFifo.yearlyNetto[withdrawYearIdx] !== undefined
            ? etfFifo.yearlyNetto[withdrawYearIdx]
            : 0;

        timeline.push({
          age,
          phase: 'withdrawal',
          avBrutto,
          avNetto,
          etfBrutto,
          etfNetto,
        });
      }
    }

    const soliEstimate = estimateGermanSoli2026(p);
    const grenzsteuerHeuteEstimate = estimateGrenzsteuerHeute2026(p);
    const grenzsteuerAlterEstimate = estimateGrenzsteuerAlter2026(p);
    const vorabpauschaleEstimate = estimateVorabpauschaleDrag(p);

    return {
      inputs: p,
      soliEstimate,
      grenzsteuerHeuteEstimate,
      grenzsteuerAlterEstimate,
      vorabpauschaleEstimate,
      horizon: {
        ansparJahre,
        ansparMonate,
        entnahmeJahre,
        entnahmeMonate,
      },
      foerderung: {
        eigenbeitragJahr,
        zulageStufe1Euro,
        zulageStufe2Euro,
        kinderzulageEuro,
        zulageGesamt,
        sonderausgaben,
        steuersatzHeuteEffektiv,
        steuererstattungJahr,
        effektiverNettoEinsatzMonat,
        foerderungJahr,
        foerderquotePct,
      },
      rates: {
        isReal,
        rAvAnspar,
        rAvAuszahlung,
        rEtfAnspar,
        rEtfAuszahlung,
      },
      av: {
        sparrateMonat: avSparrateMonat,
        eigenbeitraegeGesamt: avEigenbeitraegeGesamt,
        zulagenGesamt: avZulagenGesamt,
        steuererstattungGesamt: avSteuererstattungGesamt,
        effektiverNettoEinsatzGesamt: avEffektiverNettoEinsatzGesamt,
        bruttoEndkapital: avBruttoEndkapital,
        gewinn: avGewinn,
        abgabenSatz: avAbgabenSatz,
        steuerBeiRenteneintritt: avSteuerBeiRenteneintritt,
        nettoEndkapital: avNettoEndkapital,
        einmalentnahmeBrutto: avEinmalentnahmeBrutto,
        einmalentnahmeNetto: avEinmalentnahmeNetto,
        restkapitalBrutto: avRestkapitalBrutto,
        restkapitalNetto: avRestkapitalNetto,
        monatsrenteBrutto: avMonatsrenteBrutto,
        monatsrenteNetto: avMonatsrenteNetto,
        gesamtAuszahlungNetto: avGesamtAuszahlungNetto,
      },
      etf: {
        sparrateMonat: etfSparrateMonat,
        einzahlungenGesamt: etfEinzahlungenGesamt,
        bruttoEndkapital: etfBruttoEndkapital,
        gewinn: etfGewinn,
        gewinnAnteil: etfGewinnAnteil,
        steuerBeiRenteneintritt: etfSteuerBeiRenteneintritt,
        steuerGesamtEntnahme: etfSteuerGesamtEntnahme,
        freibetragGenutztGesamt: etfFreibetragGenutztGesamt,
        nettoEndkapital: etfNettoEndkapital,
        monatsrenteBrutto: etfMonatsrenteBrutto,
        monatsrenteNetto: etfMonatsrenteNetto,
        gesamtAuszahlungNetto: etfGesamtAuszahlungNetto,
      },
      comparison: {
        diffNettoEndkapital,
        diffNettoEndkapitalPct,
        diffMonatsrenteNetto,
      },
      retirementInfo: {
        gesetzlicheRenteBrutto: p.gesetzlicheRenteBrutto,
        grvNachKvPvMonat,
        bavBruttoEndkapital,
        bavMonatsrenteBrutto,
        bavMonatsrenteNetto,
        zvEAlterMonat,
        zvEAlterJahr,
      },
      timeline,
    };
  }

  /* ==========================================================================
     2. Formatierungs- & Persistenz-Hilfen
     ========================================================================== */

  const eur0Formatter = new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  });

  const eur2Formatter = new Intl.NumberFormat('de-DE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const pct1Formatter = new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });

  const pct2Formatter = new Intl.NumberFormat('de-DE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  function fmtEur(value, decimals = 0) {
    const raw = Number.isFinite(value) ? value : 0;
    const safe = Math.abs(raw) < (decimals === 2 ? 0.005 : 0.5) ? 0 : raw;
    return decimals === 2 ? eur2Formatter.format(safe) : eur0Formatter.format(safe);
  }

  function fmtSignedEur(value, decimals = 0) {
    const raw = Number.isFinite(value) ? value : 0;
    const safe = Math.abs(raw) < (decimals === 2 ? 0.005 : 0.5) ? 0 : raw;
    const prefix = safe > 0 ? '+' : '';
    return prefix + fmtEur(safe, decimals);
  }

  function fmtPct(value) {
    const safe = Number.isFinite(value) ? value : 0;
    return `${pct1Formatter.format(safe)} %`;
  }

  function encodeStateToQuery(state) {
    const params = new URLSearchParams();
    for (const key of Object.keys(DEFAULTS)) {
      if (key === 'kirchensteuerHeute') continue;
      if (key === 'soliHeute' && state.soliAuto) continue;
      if (key === 'grenzsteuerHeute' && state.grenzsteuerHeuteAuto) continue;
      if (key === 'abgeltungsteuer' && state.abgeltungsteuerAuto) continue;
      if (key === 'steuerDrag' && state.steuerDragAuto) continue;
      if (key === 'grenzsteuerAlter' && state.grenzsteuerAlterAuto) continue;
      if (state[key] !== DEFAULTS[key]) {
        params.set(key, String(state[key]));
      }
    }
    return params.toString();
  }

  function decodeStateFromQuery(search) {
    const params = new URLSearchParams(search || '');
    const parsed = {};
    let hasAny = false;
    for (const key of Object.keys(DEFAULTS)) {
      if (params.has(key)) {
        parsed[key] = params.get(key);
        hasAny = true;
      }
    }
    return hasAny ? parsed : null;
  }

  function loadInitialState() {
    if (typeof window === 'undefined') return sanitizeInputs(DEFAULTS);

    const fromQuery = decodeStateFromQuery(window.location.search);
    if (fromQuery) {
      return sanitizeInputs(fromQuery);
    }

    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return sanitizeInputs(JSON.parse(saved));
      }
    } catch (_) {
      // localStorage ggf. im privaten Modus deaktiviert
    }

    return sanitizeInputs(DEFAULTS);
  }

  function persistState(state) {
    if (typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (_) {
      // ignorieren falls Quota/Privacy-Modus
    }

    try {
      const query = encodeStateToQuery(state);
      const nextUrl = query
        ? `${window.location.pathname}?${query}${window.location.hash}`
        : `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState(null, '', nextUrl);
    } catch (_) {
      // ignorieren auf file:// o.ä.
    }
  }

  /* ==========================================================================
     3. Metadaten (Gesetzliche Sperre & Info-Erklärungen) + DOM-Controller
     ========================================================================== */

  const STATUTORY_KEYS = Object.freeze([
    'zulageStufe1',
    'zulageStufe2',
    'kinderzulageProKind',
    'teilfreistellung',
  ]);

  const FIELD_INFO = Object.freeze({
    // A. Persönlich & Zeitraum
    aktuellesAlter: {
      title: 'Aktuelles Alter',
      text: 'Dein heutiges Lebensalter in Jahren. Bestimmt zusammen mit dem Renteneintrittsalter die Dauer der Ansparphase und damit die Stärke des Zinseszinseffekts.',
    },
    rentenAlter: {
      title: 'Renteneintrittsalter',
      badge: 'Regelgrenze 67 J.',
      text: 'Alter, ab dem die Einzahlungen enden und die Entnahmephase beginnt. Die gesetzliche Regelaltersgrenze liegt in Deutschland für ab 1964 Geborene bei 67 Jahren; frühere oder spätere Renteneintritte sind hier frei simulierbar.',
    },
    endAlter: {
      title: 'Endalter / Entnahmehorizont',
      text: 'Lebensalter, bis zu dem das gesamte Kapital bei Renteneintritt gleichmäßig als monatliche Netto-Zusatzrente aufgebraucht wird (vollständiger Kapitalverzehr bis 0 €).',
    },
    anzahlKinder: {
      title: 'Anzahl Kinder (zulagenberechtigt)',
      text: 'Anzahl der Kinder, für die Kindergeldanspruch besteht. Für jedes Kind erhöht sich die staatliche Förderung im AV-Depot um die Kinderzulage — vorausgesetzt, du zahlst mindestens 300 € Eigenbeitrag pro Jahr ein.',
    },

    // B. Einkommen & Steuern (Heute)
    bruttoGehalt: {
      title: 'Bruttojahresgehalt',
      text: 'Dein jährliches Bruttoeinkommen dient zur automatischen Berechnung deines Grenzsteuersatzes (§ 32a EStG 2026) und des Solidaritätszuschlags über das geschätzte zu versteuernde Einkommen (zvE nach Sozialabgaben).',
    },
    grenzsteuerHeute: {
      title: 'Persönlicher Grenzsteuersatz heute',
      badge: '§ 32a EStG 2026',
      text: 'Wird im Auto-Modus direkt nach dem ESt-Tarif 2026 aus Bruttogehalt, Veranlagungsart (Einzel/Splitting), Bundesland und Kinderfreibetrag abgeleitet. Je höher dieser Satz heute liegt, desto größer fällt die Steuererstattung über die Günstigerprüfung aus. Jederzeit manuell anpassbar.',
    },
    bundesland: {
      title: 'Bundesland',
      badge: 'KiSt & PV Sachsen',
      text: 'Bestimmt den gesetzlichen Kirchensteuersatz (8 % in Bayern und Baden-Württemberg, 9 % in den übrigen 14 Bundesländern) sowie in Sachsen den leicht höheren Arbeitnehmer-Anteil zur Pflegeversicherung (+0,5 %-Pkt.). Der Solidaritätszuschlag selbst ist bundeseinheitlich.',
    },
    veranlagung: {
      title: 'Veranlagungsart',
      badge: 'Grund- vs. Splittingtarif',
      text: 'Einzelveranlagung (Grundtabelle, Soli-Freigrenze 20.350 € ESt) oder Zusammenveranlagung für Ehepaare (Splittingtabelle, halbiertes Progressions-zvE für den Grenzsteuersatz heute & im Alter sowie doppelte Soli-Freigrenze 40.700 € ESt).',
    },
    kirchensteuerPflicht: {
      title: 'Kirchensteuerpflichtig',
      badge: 'Auto nach Bundesland',
      text: 'Wenn aktiv, gilt automatisch der Kirchensteuersatz deines Bundeslandes (8 % BY/BW, 9 % übrige Länder): erhöht sowohl die Steuererstattung beim AV-Depot (Sonderausgabenabzug) als auch die Abgeltungsteuer beim ETF-Depot (27,82 % bzw. 28,00 % statt 26,375 %).',
    },
    soliHeute: {
      title: 'Solidaritätszuschlag heute (automatisch)',
      badge: '§§ 3, 4 SolzG 2026/27',
      text: 'Wird automatisch bundeseinheitlich aus Bruttojahresgehalt, Kinderzahl und Veranlagungsart ermittelt: 0 % bis zur Freigrenze (20.350 € ESt bzw. 40.700 € bei Splitting), gleitender Anstieg in der Milderungszone und volle 5,5 % darüber. Über „Gesetzliche entsperren“ bei Bedarf manuell anpassbar.',
    },

    // C. Altersvorsorgedepot (AV-Depot ab 2027)
    eigenbeitragMonat: {
      title: 'Monatlicher Eigenbeitrag',
      text: 'Betrag, den du monatlich selbst in das Altersvorsorgedepot überweist. Staatlich gefördert werden bis zu 150 €/Monat (1.800 €/Jahr); darüber hinausgehende Beiträge laufen ungefördert mit.',
    },
    zulageStufe1: {
      title: 'Zulage Stufe 1 (bis 360 €/Jahr)',
      badge: 'Gesetzlich (Reform 2027)',
      text: 'Im Gesetzentwurf zum Altersvorsorgedepot ab 2027 fest vorgesehener Fördersatz von 50 % auf die ersten 360 € Eigenbeitrag pro Jahr (entspricht bis zu 180 € Grundzulage). Standardmäßig gesperrt.',
    },
    zulageStufe2: {
      title: 'Zulage Stufe 2 (360,01–1.800 €/Jahr)',
      badge: 'Gesetzlich (Reform 2027)',
      text: 'Gesetzlich vorgesehener Fördersatz von 25 % für den jährlichen Eigenbeitrag zwischen 360,01 € und 1.800 € (bis zu 360 € weitere Grundzulage — zusammen maximal 540 € Grundzulage pro Jahr).',
    },
    kinderzulageProKind: {
      title: 'Kinderzulage pro Kind & Jahr',
      badge: 'Gesetzlich (Reform 2027)',
      text: 'Gesetzlich vorgesehener Zuschuss von 300 € jährlich je kindergeldberechtigtem Kind. Voraussetzung ist ein eigener Jahresbeitrag von mindestens 300 € (25 €/Monat).',
    },
    guenstigerpruefungAktiv: {
      title: 'Günstigerprüfung aktivieren',
      badge: '§ 10a EStG',
      text: 'Das Finanzamt prüft automatisch, ob der Sonderausgabenabzug (bis 1.800 € Eigenbeitrag + Zulagen) steuerlich günstiger ist als die Zulage allein. Die Differenz wird dir per Steuererklärung erstattet und reduziert deinen effektiven Netto-Einsatz.',
    },
    kostenAv: {
      title: 'Depot- & ETF-Kosten (TER)',
      text: 'Jährliche ETF- und eventuelle Depotführungsgebühren im Altersvorsorgedepot. Voreingestellt sind 0,20 % p.a. (TER des gängigsten MSCI-World-ETFs: iShares Core MSCI World, ISIN IE00B4L5Y983) — frei anpassbar, z. B. bei günstigeren ETFs (0,06 %–0,12 %) oder zusätzlichen Depotgebühren.',
    },
    einmalentnahmeProzent: {
      title: 'Einmalentnahme bei Renteneintritt',
      badge: 'Max. 30 % gesetzlich',
      text: 'Optionaler Kapitalanteil (gesetzlich bis höchstens 30 % zulässig), den du dir zum Rentenbeginn auf einen Schlag auszahlen lassen kannst. Der Betrag wird voll nachgelagert besteuert; der Rest wird verrentet.',
    },

    // D. Privates ETF-Depot
    vergleichsmodus: {
      title: 'Sparrate im ETF-Depot (Vergleichsmodus)',
      text: 'Legt fest, wie viel monatlich ins private ETF-Depot fließt: Bei „Nach Steuererstattung“ wird exakt deine echte Monatsbelastung aus dem AV-Depot angelegt (Eigenbeitrag minus Steuererstattung — fairster Vergleich). Bei „Gleiche Sparrate“ fließt 1:1 derselbe monatliche Betrag.',
    },
    kostenEtf: {
      title: 'Laufende Kosten ETF-Depot (TER)',
      text: 'Jährliche Gesamtkostenquote des privaten ETFs. Voreingestellt sind 0,20 % p.a. (iShares Core MSCI World, ISIN IE00B4L5Y983) — flexibel veränderbar, z. B. 0,12 % (Xtrackers/SPDR) oder 0,06 % (Amundi/UBS).',
    },
    abgeltungsteuer: {
      title: 'Abgeltungsteuer inkl. Soli & ggf. KiSt',
      badge: 'Gesetzlich (§ 32d EStG)',
      text: 'Automatisch nach § 32d Abs. 1 EStG: 26,375 % ohne Kirchensteuer (25 % KESt + 5,5 % Soli), 27,82 % bei 8 % KiSt (Bayern/Baden-Württemberg) bzw. 28,00 % bei 9 % KiSt (übrige Bundesländer) inkl. gesetzlicher Sonderausgaben-Minderung. Über „Gesetzliche entsperren“ bei Bedarf manuell anpassbar.',
    },
    teilfreistellung: {
      title: 'ETF-Teilfreistellung',
      badge: 'Gesetzlich (§ 20 InvStG)',
      text: 'Bei Aktienfonds/-ETFs mit mindestens 51 % Aktienquote bleiben nach § 20 Abs. 1 InvStG pauschal 30 % aller Erträge und Kursgewinne steuerfrei. Der effektive Steuersatz sinkt dadurch auf 18,4625 %.',
    },
    steuerDrag: {
      title: 'Steuer-Drag Vorabpauschale (thesaurierend)',
      badge: '§§ 18, 19 InvStG',
      text: 'Automatisch berechnet für einen thesaurierenden Aktien-ETF mit aktuellem BMF-Basiszins 2026 (3,20 % → 2,24 % Basisertrag). Da gezahlte Vorabpauschalen beim Verkauf voll angerechnet werden (§ 19 InvStG), entspricht der echte Rendite-Drag exakt dem verlorenen Zinseszins auf die vorab gezahlte Steuer. Jederzeit manuell anpassbar.',
    },
    sparerPauschbetrag: {
      title: 'Sparer-Pauschbetrag im Alter',
      badge: '§ 20 Abs. 9 EStG',
      text: 'Jährlicher Freibetrag für Kapitalerträge (gesetzlich 1.000 € für Ledige bzw. 2.000 € für Verheiratete). Wird in der FIFO-Entnahmesimulation exakt jahrweise auf die realisierten Gewinne (nach Teilfreistellung) angerechnet — ungenutzte Reste verfallen am Jahresende.',
    },

    // E. Rendite & Inflation
    renditeAnspar: {
      title: 'Erwartete Rendite Ansparphase',
      text: 'Angenommene durchschnittliche Jahresrendite vor Kosten und Steuern während der Einzahlungsphase. Breite Welt-Aktien-ETFs lagen historisch langfristig oft im Bereich von ca. 6 %–7 % p.a. nominal.',
    },
    renditeAuszahlung: {
      title: 'Erwartete Rendite Auszahlungsphase',
      text: 'Erwartete jährliche Bruttorendite während der Renten-Entnahmephase. Oft wird das Portfolio im Alter konservativer ausgerichtet (z. B. 3 % p.a.), um Kursschwankungen bei laufenden Entnahmen abzufedern.',
    },
    inflation: {
      title: 'Jährliche Inflation',
      badge: 'Destatis Nov. 2026',
      text: 'Voreingestellt ist die aktuelle deutsche Inflationsrate von 2,6 % (Veränderung des Verbraucherpreisindex im November 2026 gegenüber dem Vorjahresmonat; EZB-Zielwert langfristig: 2,0 %). Wirkt sich auf die Berechnung aus, sobald die Darstellung auf „Real (Kaufkraft heute)“ gestellt wird.',
      source: {
        label: 'Statistisches Bundesamt (Destatis), Pressemitteilung Nr. 429 vom 10.12.2026',
        url: 'https://www.destatis.de/DE/Presse/Pressemitteilungen/2026/12/PD26_429_611.html',
      },
    },
    kaufkraftModus: {
      title: 'Darstellung (Nominal vs. Real)',
      text: '„Nominal“ zeigt die künftigen Euro-Beträge ohne Inflationsabzug. „Real“ bereinigt die Renditen über die Fisher-Gleichung um die Inflation, sodass alle angezeigten Euro-Werte deiner heutigen Kaufkraft entsprechen.',
    },

    // F. Rentenphase & Steuern im Alter
    grenzsteuerAlter: {
      title: 'Grenzsteuersatz im Alter (AV & bAV)',
      badge: '§ 32a EStG 2026',
      text: 'Wird im Auto-Modus automatisch als effektiver Grenzsteuersatz auf deine zusätzliche AV-Rente aus dem geschätzten Alterseinkommen (gesetzliche Rente nach KV/PV + bAV + AV-Rente in heutiger Kaufkraft, inkl. Einzel-/Splittingtarif) ermittelt. Jederzeit manuell anpassbar.',
    },
    kvpvAvDepot: {
      title: 'KV/PV-Beitrag auf AV-Depot',
      text: 'Mögliche Kranken- und Pflegeversicherungsbeiträge auf Auszahlungen aus dem AV-Depot. Pflichtversicherte Rentner in der KVdR zahlen aktuell 0 %; bei freiwillig gesetzlich Versicherten können Beiträge anfallen.',
    },
    gesetzlicheRenteBrutto: {
      title: 'Gesetzliche Rente (brutto/Monat)',
      text: 'Erwartete monatliche Bruttorente aus der Deutschen Rentenversicherung. Fließt nachrichtlich in die Übersicht deines gesamten zu versteuernden Alterseinkommens ein.',
    },
    besteuerungsanteilRente: {
      title: 'Besteuerungsanteil ges. Rente',
      badge: '§ 22 EStG',
      text: 'Steuerpflichtiger Prozentsatz deiner gesetzlichen Rente je nach Renteneintrittsjahr. Nach dem Wachstumschancengesetz steigt er jährlich um 0,5 Prozentpunkte und beträgt ab dem Rentenjahrgang 2058 genau 100 %.',
    },
    kvpvRente: {
      title: 'KV/PV-Beitrag auf ges. Rente',
      text: 'Dein Rentneranteil zur gesetzlichen Krankenversicherung (halber allgemeiner Satz + halber Zusatzbeitrag) plus voller Pflegeversicherungsbeitrag — zusammen typischerweise rund 11,5 % bis 12,5 %.',
    },
    bavEigenbeitrag: {
      title: 'bAV-Eigenbeitrag pro Monat',
      text: 'Dein eigener monatlicher Beitrag in eine betriebliche Altersvorsorge (z. B. per Entgeltumwandlung). Wird nachrichtlich zur Abschätzung deiner Gesamtrente herangezogen.',
    },
    bavAgZuschuss: {
      title: 'bAV-Arbeitgeberzuschuss pro Monat',
      text: 'Monatlicher Zuschuss deines Arbeitgebers zur betrieblichen Altersvorsorge (bei Entgeltumwandlung gesetzlich mind. 15 %, soweit Sozialversicherungsbeiträge eingespart werden).',
    },
    bavRenditeAnspar: {
      title: 'bAV-Rendite Ansparphase',
      text: 'Erwartete durchschnittliche Nettorendite deines bAV-Vertrags während der Ansparphase bis zum Renteneintritt.',
    },
    bavRenditeAuszahlung: {
      title: 'bAV-Rendite Auszahlungsphase',
      text: 'Erwartete Verzinsung des bAV-Deckungskapitals während der Rentenbezugsphase bis zum Endalter.',
    },
  });

  function initApp() {
    const form = document.getElementById('calculator-form');
    if (!form) return;

    let state = loadInitialState();
    let chartViewMode = 'netto';
    let timelineChart = null;
    let breakdownChart = null;
    let toastTimer = null;

    // Prüfen, ob gesetzliche Werte per URL/Speicher gezielt abweichen (dann entsperrt starten)
    let statutoryLocked =
      state.soliAuto &&
      state.abgeltungsteuerAuto &&
      !STATUTORY_KEYS.some((key) => state[key] !== DEFAULTS[key]);

    // Theme initialisieren
    initTheme();

    // Gesetzliche Sperre initialisieren
    applyStatutoryLock(statutoryLocked, false);

    // Info-Popovers initialisieren
    initInfoPopovers();

    // Formular-Werte initial setzen & Slider-Füllung aktualisieren
    syncStateToForm(state);

    // Event-Listener für alle Formular-Eingaben
    form.addEventListener('input', (event) => {
      const target = event.target;
      if (!target || (!target.name && !target.dataset.sync)) return;

      if (target.type === 'range' && target.dataset.sync) {
        const numInput = document.getElementById(target.dataset.sync);
        if (numInput) numInput.value = target.value;
        updateRangeTrack(target);
      } else if (target.type === 'number' && target.id) {
        const rangeInput = document.getElementById(`${target.id}_range`);
        if (rangeInput) {
          rangeInput.value = target.value;
          updateRangeTrack(rangeInput);
        }
      }

      handleFormChange(target.id || target.name);
    });

    form.addEventListener('change', (event) => {
      const target = event.target;
      if (!target) return;
      handleFormChange(target.id || target.name);
      // Nach Change auch saubere Normalisierung zurück ins Formular schreiben
      syncStateToForm(state);
    });

    // Chart-Ansicht Toggle (Netto / Brutto)
    document.querySelectorAll('input[name="chartViewMode"]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        chartViewMode = e.target.value === 'brutto' ? 'brutto' : 'netto';
        const subtitle = document.getElementById('line-chart-subtitle');
        if (subtitle) {
          subtitle.textContent =
            chartViewMode === 'brutto'
              ? 'Brutto-Depotwert vor nachgelagerten Steuern bis zum Endalter'
              : 'Kapitalentwicklung nach latenten Steuern bis zum Endalter';
        }
        render(calculateScenario(state));
      });
    });

    // Dashboard Kaufkraft-Toggle (Nominal / Real) bidirektional mit Sidebar-Gruppe E synchronisieren
    document.querySelectorAll('input[name="dashKaufkraftModus"]').forEach((radio) => {
      radio.addEventListener('change', (e) => {
        const mode = e.target.value === 'nominal' ? 'nominal' : 'real';
        const sidebarRadio = form.querySelector(`input[name="kaufkraftModus"][value="${mode}"]`);
        if (sidebarRadio) sidebarRadio.checked = true;
        handleFormChange('kaufkraftModus');
      });
    });

    // Gesetzliche Werte sperren / entsperren
    const toggleStatutoryBtn = document.getElementById('btn-toggle-statutory');
    if (toggleStatutoryBtn) {
      toggleStatutoryBtn.addEventListener('click', () => {
        statutoryLocked = !statutoryLocked;
        state.soliAuto = statutoryLocked;
        state.abgeltungsteuerAuto = statutoryLocked;
        if (statutoryLocked) {
          // Beim erneuten Sperren gesetzliche Standardwerte & Auto-Steuersätze wiederherstellen
          STATUTORY_KEYS.forEach((key) => {
            state[key] = DEFAULTS[key];
          });
          state = sanitizeInputs(state);
        }
        applyStatutoryLock(statutoryLocked, true);
        syncStateToForm(state);
        persistState(state);
        render(calculateScenario(state));
      });
    }

    // Button: Vorabpauschale-Drag wieder automatisch berechnen
    const steuerDragAutoBtn = document.getElementById('btn-steuerdrag-auto');
    if (steuerDragAutoBtn) {
      steuerDragAutoBtn.addEventListener('click', () => {
        state = sanitizeInputs({ ...state, steuerDragAuto: true });
        syncStateToForm(state);
        persistState(state);
        render(calculateScenario(state));
        showToast('Vorabpauschale wieder automatisch berechnet');
      });
    }

    // Button: Grenzsteuersatz heute wieder automatisch ableiten
    const grenzHeuteAutoBtn = document.getElementById('btn-grenzsteuer-heute-auto');
    if (grenzHeuteAutoBtn) {
      grenzHeuteAutoBtn.addEventListener('click', () => {
        state = sanitizeInputs({ ...state, grenzsteuerHeuteAuto: true });
        syncStateToForm(state);
        persistState(state);
        render(calculateScenario(state));
        showToast('Grenzsteuersatz heute wieder automatisch berechnet');
      });
    }

    // Button: Grenzsteuersatz im Alter wieder automatisch ableiten
    const grenzAlterAutoBtn = document.getElementById('btn-grenzsteuer-alter-auto');
    if (grenzAlterAutoBtn) {
      grenzAlterAutoBtn.addEventListener('click', () => {
        state = sanitizeInputs({ ...state, grenzsteuerAlterAuto: true });
        syncStateToForm(state);
        persistState(state);
        render(calculateScenario(state));
        showToast('Grenzsteuersatz im Alter wieder automatisch berechnet');
      });
    }

    // Button: Eigenbeitrag auf max. förderfähige 150 €/Monat zurücksetzen
    const eigenbeitragCapBtn = document.getElementById('btn-eigenbeitrag-cap');
    if (eigenbeitragCapBtn) {
      eigenbeitragCapBtn.addEventListener('click', () => {
        state = sanitizeInputs({ ...state, eigenbeitragMonat: 150 });
        syncStateToForm(state);
        persistState(state);
        render(calculateScenario(state));
        showToast('Eigenbeitrag auf Fördermaximum (150 €/Monat) gesetzt');
      });
    }

    // Auf Smartphones/Tablets standardmäßig kompakt starten (nur Gruppe C geöffnet)
    if (window.matchMedia && window.matchMedia('(max-width: 1100px)').matches) {
      form.querySelectorAll('details.accordion').forEach((el) => {
        el.open = el.dataset.group === 'C';
      });
    }

    // Alle Akkordeons öffnen/schließen
    const toggleAccordionsBtn = document.getElementById('btn-toggle-accordions');
    if (toggleAccordionsBtn) {
      const updateToggleLabel = () => {
        const all = Array.from(form.querySelectorAll('details.accordion'));
        const allOpen = all.every((el) => el.open);
        toggleAccordionsBtn.textContent = allOpen ? 'Alle schließen' : 'Alle öffnen';
      };
      updateToggleLabel();
      toggleAccordionsBtn.addEventListener('click', () => {
        const all = Array.from(form.querySelectorAll('details.accordion'));
        const allOpen = all.every((el) => el.open);
        all.forEach((el) => {
          el.open = !allOpen;
        });
        updateToggleLabel();
      });
      form.querySelectorAll('details.accordion').forEach((el) => {
        el.addEventListener('toggle', updateToggleLabel);
      });
    }

    // Mobile Sticky-Bar: Schnell-Sprung zwischen Ergebnis-Dashboard und Stellschrauben
    const mobileJumpBtn = document.getElementById('btn-mobile-jump');
    const mobileJumpLabel = document.getElementById('mobile-jump-label');
    const sidebarEl = document.getElementById('sidebar');
    const dashboardEl = document.getElementById('dashboard');
    if (mobileJumpBtn && mobileJumpLabel && sidebarEl && dashboardEl) {
      let inSidebar = false;

      const updateJumpState = () => {
        if (!window.matchMedia || !window.matchMedia('(max-width: 1100px)').matches) return;
        const rect = sidebarEl.getBoundingClientRect();
        const nextInSidebar = rect.top <= window.innerHeight * 0.45;
        if (nextInSidebar !== inSidebar) {
          inSidebar = nextInSidebar;
          mobileJumpBtn.classList.toggle('is-in-sidebar', inSidebar);
          mobileJumpLabel.textContent = inSidebar ? '↑ Ergebnis' : 'Stellschrauben ↓';
          mobileJumpBtn.setAttribute(
            'aria-label',
            inSidebar ? 'Nach oben zum Ergebnis springen' : 'Zu den Stellschrauben springen'
          );
        }
      };

      mobileJumpBtn.addEventListener('click', () => {
        const target = inSidebar ? dashboardEl : sidebarEl;
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });

      window.addEventListener('scroll', updateJumpState, { passive: true });
      window.addEventListener('resize', updateJumpState, { passive: true });
      updateJumpState();
    }

    // Button: Szenario-Link kopieren
    const copyBtn = document.getElementById('btn-copy-link');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        persistState(state);
        const url = window.location.href;
        try {
          if (navigator.clipboard && navigator.clipboard.writeText) {
            await navigator.clipboard.writeText(url);
          } else {
            const temp = document.createElement('input');
            temp.value = url;
            document.body.appendChild(temp);
            temp.select();
            document.execCommand('copy');
            document.body.removeChild(temp);
          }
          showToast('Szenario-Link in die Zwischenablage kopiert');
        } catch (_) {
          showToast('URL in der Adresszeile aktualisiert');
        }
      });
    }

    // Button: Auf Standardwerte zurücksetzen
    const resetBtn = document.getElementById('btn-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        state = sanitizeInputs(DEFAULTS);
        statutoryLocked = true;
        applyStatutoryLock(true, false);
        try {
          window.localStorage.removeItem(STORAGE_KEY);
        } catch (_) {
          // ignorieren
        }
        syncStateToForm(state);
        persistState(state);
        render(calculateScenario(state));
        showToast('Auf Standardwerte zurückgesetzt');
      });
    }

    // Button: Drucken / PDF
    const printBtn = document.getElementById('btn-print');
    if (printBtn) {
      printBtn.addEventListener('click', () => window.print());
    }

    // Button: Light / Dark Theme Toggle
    const themeBtn = document.getElementById('btn-theme');
    if (themeBtn) {
      themeBtn.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'light';
        const next = current === 'dark' ? 'light' : 'dark';
        applyTheme(next);
        render(calculateScenario(state));
      });
    }

    // Initiales Rendering
    render(calculateScenario(state));

    // Falls Chart.js-CDN oder Layout erst beim window-load vollständig bereit ist, einmalig nachziehen
    window.addEventListener('load', () => {
      if (!timelineChart || !breakdownChart) {
        render(calculateScenario(state));
      }
    });

    /* ---------- Interne Hilfsfunktionen ---------- */

    function applyStatutoryLock(locked, notify) {
      form.querySelectorAll('[data-statutory="true"]').forEach((fieldEl) => {
        fieldEl.classList.toggle('is-locked', locked);
        fieldEl.querySelectorAll('input[type="number"], input[type="range"]').forEach((inputEl) => {
          inputEl.disabled = locked;
        });
      });

      const btn = document.getElementById('btn-toggle-statutory');
      if (btn) {
        btn.textContent = locked ? 'Gesetzliche entsperren' : 'Gesetzliche sperren';
        btn.title = locked
          ? 'Gesetzlich festgelegte Werte für Was-wäre-wenn-Szenarien entsperren'
          : 'Gesetzlich festgelegte Werte wieder auf deutsche Standardwerte sperren';
      }

      if (notify) {
        showToast(
          locked
            ? 'Gesetzliche Werte wiederhergestellt & gesperrt'
            : 'Gesetzliche Werte für Was-wäre-wenn-Simulation entsperrt'
        );
      }
    }

    function initInfoPopovers() {
      const popover = document.getElementById('info-popover');
      const titleEl = document.getElementById('info-popover-title');
      const badgeEl = document.getElementById('info-popover-badge');
      const bodyEl = document.getElementById('info-popover-body');
      const sourceEl = document.getElementById('info-popover-source');
      if (!popover || !titleEl || !badgeEl || !bodyEl) return;

      let activeBtn = null;
      let pinned = false;
      let hideTimer = null;

      function positionPopover(btn) {
        const rect = btn.getBoundingClientRect();
        const popW = popover.offsetWidth || 300;
        const popH = popover.offsetHeight || 110;
        const margin = 12;

        // Bevorzugt rechts neben dem Info-Button, sonst darunter/darüber
        let left = rect.right + 10;
        let top = rect.top - 8;

        if (left + popW > window.innerWidth - margin) {
          left = clamp(rect.left + rect.width / 2 - popW / 2, margin, window.innerWidth - popW - margin);
          top = rect.bottom + 8;
        }
        if (top + popH > window.innerHeight - margin) {
          top = Math.max(margin, rect.top - popH - 8);
        }
        top = clamp(top, margin, Math.max(margin, window.innerHeight - popH - margin));

        popover.style.left = `${Math.round(left)}px`;
        popover.style.top = `${Math.round(top)}px`;
      }

      function openPopover(btn, shouldPin) {
        const key = btn.dataset.info;
        const info = FIELD_INFO[key];
        if (!info) return;

        clearTimeout(hideTimer);
        if (activeBtn && activeBtn !== btn) {
          activeBtn.setAttribute('aria-expanded', 'false');
        }

        activeBtn = btn;
        pinned = Boolean(shouldPin);
        activeBtn.setAttribute('aria-expanded', 'true');

        titleEl.textContent = info.title;
        bodyEl.textContent = info.text;
        if (info.badge) {
          badgeEl.textContent = info.badge;
          badgeEl.hidden = false;
        } else {
          badgeEl.hidden = true;
        }

        if (sourceEl) {
          if (info.source && info.source.label) {
            sourceEl.innerHTML = info.source.url
              ? `Quelle: <a href="${escapeHtml(info.source.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(info.source.label)} ↗</a>`
              : `Quelle: ${escapeHtml(info.source.label)}`;
            sourceEl.hidden = false;
          } else {
            sourceEl.textContent = '';
            sourceEl.hidden = true;
          }
        }

        popover.hidden = false;
        positionPopover(btn);
      }

      function closePopover() {
        clearTimeout(hideTimer);
        if (activeBtn) {
          activeBtn.setAttribute('aria-expanded', 'false');
          activeBtn = null;
        }
        pinned = false;
        popover.hidden = true;
      }

      function scheduleClose() {
        if (pinned) return;
        clearTimeout(hideTimer);
        hideTimer = setTimeout(closePopover, 160);
      }

      document.querySelectorAll('.info-btn').forEach((btn) => {
        btn.setAttribute('aria-expanded', 'false');

        btn.addEventListener('mouseenter', () => {
          if (!pinned) openPopover(btn, false);
        });
        btn.addEventListener('mouseleave', scheduleClose);
        btn.addEventListener('focus', () => {
          if (!pinned) openPopover(btn, false);
        });
        btn.addEventListener('blur', scheduleClose);

        btn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          if (activeBtn === btn && pinned) {
            closePopover();
          } else {
            openPopover(btn, true);
          }
        });
      });

      const closeBtn = document.getElementById('info-popover-close');
      if (closeBtn) {
        closeBtn.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          closePopover();
        });
      }

      popover.addEventListener('mouseenter', () => clearTimeout(hideTimer));
      popover.addEventListener('mouseleave', scheduleClose);

      document.addEventListener('click', (event) => {
        if (!activeBtn) return;
        if (!popover.contains(event.target) && !activeBtn.contains(event.target)) {
          closePopover();
        }
      });

      document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && activeBtn) {
          const btnToRefocus = activeBtn;
          closePopover();
          btnToRefocus.focus();
        }
      });

      const sidebar = document.querySelector('.sidebar');
      if (sidebar) {
        sidebar.addEventListener('scroll', () => {
          if (activeBtn) positionPopover(activeBtn);
        }, { passive: true });
      }
      window.addEventListener('resize', () => {
        if (activeBtn) positionPopover(activeBtn);
      });
    }

    function initTheme() {
      let saved = null;
      try {
        saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      } catch (_) {
        // ignorieren
      }
      if (saved === 'dark' || saved === 'light') {
        applyTheme(saved);
      } else {
        const prefersDark =
          window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
        applyTheme(prefersDark ? 'dark' : 'light');
      }
    }

    function applyTheme(theme) {
      document.documentElement.setAttribute('data-theme', theme);
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      } catch (_) {
        // ignorieren
      }
    }

    function readFormValues(changedKey) {
      const isSteuerDragEdit = changedKey === 'steuerDrag' || changedKey === 'steuerDrag_range';
      const isGrenzHeuteEdit =
        changedKey === 'grenzsteuerHeute' || changedKey === 'grenzsteuerHeute_range';
      const isGrenzAlterEdit =
        changedKey === 'grenzsteuerAlter' || changedKey === 'grenzsteuerAlter_range';
      const raw = {
        soliAuto: statutoryLocked,
        abgeltungsteuerAuto: statutoryLocked,
        steuerDragAuto: isSteuerDragEdit ? false : state.steuerDragAuto,
        grenzsteuerHeuteAuto: isGrenzHeuteEdit ? false : state.grenzsteuerHeuteAuto,
        grenzsteuerAlterAuto: isGrenzAlterEdit ? false : state.grenzsteuerAlterAuto,
      };
      for (const key of Object.keys(DEFAULTS)) {
        if (
          key === 'soliAuto' ||
          key === 'abgeltungsteuerAuto' ||
          key === 'steuerDragAuto' ||
          key === 'grenzsteuerHeuteAuto' ||
          key === 'grenzsteuerAlterAuto' ||
          key === 'kirchensteuerHeute'
        ) {
          continue;
        }
        if (key === 'vergleichsmodus' || key === 'kaufkraftModus' || key === 'veranlagung') {
          const checked = form.querySelector(`input[name="${key}"]:checked`);
          raw[key] = checked ? checked.value : DEFAULTS[key];
        } else if (key === 'guenstigerpruefungAktiv' || key === 'kirchensteuerPflicht') {
          const el = document.getElementById(key);
          raw[key] = el ? el.checked : DEFAULTS[key];
        } else {
          const el = document.getElementById(key);
          raw[key] = el ? el.value : DEFAULTS[key];
        }
      }
      return raw;
    }

    function syncAutoFieldControl(fieldId, value) {
      const numEl = document.getElementById(fieldId);
      const rangeEl = document.getElementById(`${fieldId}_range`);
      if (numEl) numEl.value = String(value);
      if (rangeEl) {
        rangeEl.value = String(value);
        updateRangeTrack(rangeEl);
      }
    }

    function handleFormChange(changedKey) {
      const raw = readFormValues(changedKey);
      const next = sanitizeInputs(raw);

      // Dynamische Alters-Untergrenzen für Renten- und Endalter direkt angleichen
      if (changedKey === 'aktuellesAlter' || changedKey === 'aktuellesAlter_range') {
        if (next.rentenAlter <= next.aktuellesAlter) {
          next.rentenAlter = next.aktuellesAlter + 1;
        }
        if (next.endAlter <= next.rentenAlter) {
          next.endAlter = next.rentenAlter + 1;
        }
      }
      if (changedKey === 'rentenAlter' || changedKey === 'rentenAlter_range') {
        if (next.endAlter <= next.rentenAlter) {
          next.endAlter = next.rentenAlter + 1;
        }
      }

      // Falls sich Alters-Constraints verschoben haben, abgeleitete Werte neu berechnen
      state = sanitizeInputs(next);
      updateDynamicAgeConstraints(state);

      // Live-Sync für automatisch abgeleitete Felder (Soli, Abgeltungsteuer, Grenzsteuersätze, Vorabpauschale)
      if (state.soliAuto) syncAutoFieldControl('soliHeute', state.soliHeute);
      if (state.grenzsteuerHeuteAuto) syncAutoFieldControl('grenzsteuerHeute', state.grenzsteuerHeute);
      if (state.abgeltungsteuerAuto) syncAutoFieldControl('abgeltungsteuer', state.abgeltungsteuer);
      if (state.steuerDragAuto) syncAutoFieldControl('steuerDrag', state.steuerDrag);
      if (state.grenzsteuerAlterAuto) syncAutoFieldControl('grenzsteuerAlter', state.grenzsteuerAlter);

      persistState(state);
      render(calculateScenario(state));
    }

    function updateDynamicAgeConstraints(s) {
      const rentenInput = document.getElementById('rentenAlter');
      const rentenRange = document.getElementById('rentenAlter_range');
      const endInput = document.getElementById('endAlter');
      const endRange = document.getElementById('endAlter_range');

      const minRenten = s.aktuellesAlter + 1;
      const minEnd = s.rentenAlter + 1;

      if (rentenInput) rentenInput.min = String(minRenten);
      if (rentenRange) {
        rentenRange.min = String(minRenten);
        if (Number(rentenRange.max) < s.rentenAlter) rentenRange.max = String(s.rentenAlter);
      }
      if (endInput) endInput.min = String(minEnd);
      if (endRange) {
        endRange.min = String(minEnd);
        if (Number(endRange.max) < s.endAlter) endRange.max = String(s.endAlter);
      }

      // Falls Alters-Werte geklemmt wurden, Felder synchronisieren
      if (rentenInput && Number(rentenInput.value) !== s.rentenAlter) {
        rentenInput.value = String(s.rentenAlter);
      }
      if (rentenRange) {
        rentenRange.value = String(s.rentenAlter);
        updateRangeTrack(rentenRange);
      }
      if (endInput && Number(endInput.value) !== s.endAlter) {
        endInput.value = String(s.endAlter);
      }
      if (endRange) {
        endRange.value = String(s.endAlter);
        updateRangeTrack(endRange);
      }
    }

    function syncStateToForm(s) {
      updateDynamicAgeConstraints(s);

      for (const key of Object.keys(DEFAULTS)) {
        if (
          key === 'soliAuto' ||
          key === 'abgeltungsteuerAuto' ||
          key === 'steuerDragAuto' ||
          key === 'grenzsteuerHeuteAuto' ||
          key === 'grenzsteuerAlterAuto' ||
          key === 'kirchensteuerHeute'
        ) {
          continue;
        }
        if (key === 'vergleichsmodus' || key === 'kaufkraftModus' || key === 'veranlagung') {
          const radio = form.querySelector(`input[name="${key}"][value="${s[key]}"]`);
          if (radio) radio.checked = true;
        } else if (key === 'guenstigerpruefungAktiv' || key === 'kirchensteuerPflicht') {
          const el = document.getElementById(key);
          if (el) el.checked = Boolean(s[key]);
        } else {
          const el = document.getElementById(key);
          if (el) {
            el.value = String(s[key]);
          }
          const range = document.getElementById(`${key}_range`);
          if (range) {
            range.value = String(s[key]);
            updateRangeTrack(range);
          }
        }
      }

      const dashRadio = document.querySelector(
        `input[name="dashKaufkraftModus"][value="${s.kaufkraftModus}"]`
      );
      if (dashRadio) dashRadio.checked = true;
    }

    function updateRangeTrack(rangeEl) {
      const min = Number(rangeEl.min) || 0;
      const max = Number(rangeEl.max) || 100;
      const val = Number(rangeEl.value) || 0;
      const pct = max > min ? clamp(((val - min) / (max - min)) * 100, 0, 100) : 0;
      rangeEl.style.setProperty('--range-pct', `${pct}%`);
    }

    function showToast(message) {
      const toast = document.getElementById('toast');
      if (!toast) return;
      toast.textContent = message;
      toast.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toast.hidden = true;
      }, 2600);
    }

    /* ---------- Dashboard Rendering ---------- */

    function render(res) {
      renderSidebarSummaries(res);
      renderStatusBar(res);
      renderKpis(res);
      renderMobileStickyBar(res);
      renderRetirementInfo(res);
      renderDetailTable(res);
      renderCharts(res);
    }

    function renderMobileStickyBar(res) {
      const { inputs: p, av, etf, comparison } = res;
      setText('mobile-av-netto', fmtEur(av.nettoEndkapital));
      setText('mobile-etf-netto', fmtEur(etf.nettoEndkapital));
      setText('mobile-mode-label', p.kaufkraftModus === 'real' ? 'Real' : 'Nominal');

      const badge = document.getElementById('mobile-diff-badge');
      if (badge) {
        const diff = comparison.diffNettoEndkapital;
        badge.classList.remove('is-etf', 'is-neutral');
        if (Math.abs(diff) <= 0.5) {
          badge.textContent = 'Gleichstand';
          badge.classList.add('is-neutral');
        } else {
          const pctPart =
            comparison.diffNettoEndkapitalPct !== null
              ? ` (${comparison.diffNettoEndkapitalPct > 0 ? '+' : ''}${fmtPct(comparison.diffNettoEndkapitalPct)})`
              : '';
          badge.textContent = `${fmtSignedEur(diff)}${pctPart}`;
          if (diff < 0) badge.classList.add('is-etf');
        }
      }
    }

    function renderSidebarSummaries(res) {
      const {
        inputs: p,
        horizon,
        foerderung,
        soliEstimate,
        grenzsteuerHeuteEstimate,
        grenzsteuerAlterEstimate,
        vorabpauschaleEstimate,
      } = res;
      setText(
        'sidebar-horizon-meta',
        `Ansparphase: ${horizon.ansparJahre} J. · Entnahme: ${horizon.entnahmeJahre} J.`
      );
      setText('summary-group-a', `${p.aktuellesAlter} → ${p.rentenAlter} → ${p.endAlter} J.`);

      const soliShort =
        p.soliHeute > 0 ? `Soli ${pct1Formatter.format(p.soliHeute)} %` : 'kein Soli';
      setText('summary-group-b', `${pct1Formatter.format(p.grenzsteuerHeute)} % · ${soliShort}`);

      // Grenzsteuersatz heute Auto/Manuell-Status
      const ghBadgeEl = document.getElementById('grenzsteuer-heute-badge');
      const ghHintEl = document.getElementById('grenzsteuer-heute-hint');
      const ghAutoBtn = document.getElementById('btn-grenzsteuer-heute-auto');
      if (grenzsteuerHeuteEstimate) {
        const veranlagungLabel = p.veranlagung === 'zusammen' ? 'Splitting' : 'Einzelveranlagung';
        if (ghBadgeEl) {
          ghBadgeEl.textContent = p.grenzsteuerHeuteAuto ? 'Auto' : 'Manuell';
          ghBadgeEl.classList.toggle('badge-auto-active', p.grenzsteuerHeuteAuto);
        }
        if (ghHintEl) {
          ghHintEl.textContent = p.grenzsteuerHeuteAuto
            ? `Auto (§ 32a EStG 2026): gesch. zvE ${fmtEur(grenzsteuerHeuteEstimate.zve)} (${veranlagungLabel}).`
            : `Manuell gesetzt (Auto-Richtwert aus zvE ${fmtEur(grenzsteuerHeuteEstimate.zve)}: ${pct1Formatter.format(grenzsteuerHeuteEstimate.rate)} %).`;
        }
        if (ghAutoBtn) {
          ghAutoBtn.hidden = p.grenzsteuerHeuteAuto;
        }
      }

      // Kirchensteuer-Status nach Bundesland + Abgeltungsteuer-Hinweis
      const bl = BUNDESLAENDER[p.bundesland] || BUNDESLAENDER.NW;
      const autoAbgelt = getAbgeltungsteuerRate(p.bundesland, p.kirchensteuerPflicht);
      setText(
        'kirchensteuer-hint',
        p.kirchensteuerPflicht
          ? `Aktiv: ${p.kirchensteuerHeute} % (${bl.name} · Abgeltungst. ${pct2Formatter.format(autoAbgelt)} %)`
          : `Aus: 0 % (${bl.name}: ${bl.kist} % falls kirchensteuerpflichtig)`
      );
      setText(
        'abgeltungsteuer-hint',
        !p.abgeltungsteuerAuto
          ? `Manuell überschrieben (gesetzl. Richtwert: ${pct2Formatter.format(autoAbgelt)} %).`
          : p.kirchensteuerPflicht
            ? `Mit ${p.kirchensteuerHeute} % KiSt (${bl.name}): inkl. Soli & Sonderausgaben-Minderung = ${pct2Formatter.format(p.abgeltungsteuer)} %.`
            : 'Ohne KiSt: 25 % KESt + 5,5 % Soli = 26,375 %.'
      );

      // Soli-Auto-Statuszeile
      const soliHintEl = document.getElementById('soli-status-hint');
      if (soliHintEl && soliEstimate) {
        soliHintEl.classList.remove('soli-zone-null', 'soli-zone-milderung', 'soli-zone-voll');
        if (!p.soliAuto) {
          soliHintEl.textContent = `Manuell überschrieben (Auto-Richtwert: ${pct1Formatter.format(soliEstimate.soliPct)} %)`;
        } else if (soliEstimate.zone === 'null') {
          soliHintEl.classList.add('soli-zone-null');
          soliHintEl.textContent = `Kein Soli: gesch. ESt ${fmtEur(soliEstimate.estSoli)} ≤ ${fmtEur(soliEstimate.freigrenze)} Freigrenze`;
        } else if (soliEstimate.zone === 'milderung') {
          soliHintEl.classList.add('soli-zone-milderung');
          soliHintEl.textContent = `Milderungszone: gesch. ESt ${fmtEur(soliEstimate.estSoli)} → ca. ${fmtEur(soliEstimate.soliEuro)}/J. Soli`;
        } else {
          soliHintEl.classList.add('soli-zone-voll');
          soliHintEl.textContent = `Vollzone: gesch. ESt ${fmtEur(soliEstimate.estSoli)} → volle 5,5 % (ca. ${fmtEur(soliEstimate.soliEuro)}/J.)`;
        }
      }

      // Vorabpauschale-Auto-Status (thesaurierender ETF)
      const dragBadgeEl = document.getElementById('steuerdrag-mode-badge');
      const dragHintTextEl = document.getElementById('steuerdrag-hint-text');
      const dragAutoBtn = document.getElementById('btn-steuerdrag-auto');
      if (vorabpauschaleEstimate) {
        if (dragBadgeEl) {
          dragBadgeEl.textContent = p.steuerDragAuto ? 'Auto' : 'Manuell';
          dragBadgeEl.classList.toggle('badge-auto-active', p.steuerDragAuto);
        }
        if (dragHintTextEl) {
          if (p.steuerDragAuto) {
            dragHintTextEl.textContent =
              vorabpauschaleEstimate.eqDragPct > 0
                ? `Thesaurierend (Basiszins ${pct2Formatter.format(vorabpauschaleEstimate.basiszins)} %): ~${pct2Formatter.format(vorabpauschaleEstimate.annualPrepayPct)} %/J. Vorauszahlung (angerechnet) → ${pct2Formatter.format(vorabpauschaleEstimate.eqDragPct)} %/J. Zinseszins-Drag.`
                : `Thesaurierend: Bei ${pct1Formatter.format(p.renditeAnspar)} % Rendite fällt keine Vorabpauschale an.`;
          } else {
            dragHintTextEl.textContent = `Manuell gesetzt (dynamischer Richtwert: ${pct2Formatter.format(vorabpauschaleEstimate.eqDragPct)} % p.a.).`;
          }
        }
        if (dragAutoBtn) {
          dragAutoBtn.hidden = p.steuerDragAuto;
        }
      }

      // Grenzsteuersatz im Alter Auto/Manuell-Status
      const gaBadgeEl = document.getElementById('grenzsteuer-alter-badge');
      const gaHintEl = document.getElementById('grenzsteuer-alter-hint');
      const gaAutoBtn = document.getElementById('btn-grenzsteuer-alter-auto');
      if (grenzsteuerAlterEstimate) {
        const veranlagungLabel = p.veranlagung === 'zusammen' ? 'Splitting' : 'Einzel';
        if (gaBadgeEl) {
          gaBadgeEl.textContent = p.grenzsteuerAlterAuto ? 'Auto' : 'Manuell';
          gaBadgeEl.classList.toggle('badge-auto-active', p.grenzsteuerAlterAuto);
        }
        if (gaHintEl) {
          gaHintEl.textContent = p.grenzsteuerAlterAuto
            ? `Auto (§ 32a EStG, ${veranlagungLabel}): gesch. zvE ${fmtEur(grenzsteuerAlterEstimate.zvEBasis)} → ${fmtEur(grenzsteuerAlterEstimate.zvEGesamt)} (real).`
            : `Manuell gesetzt (Auto-Richtwert bei zvE ${fmtEur(grenzsteuerAlterEstimate.zvEGesamt)}: ${pct1Formatter.format(grenzsteuerAlterEstimate.rate)} %).`;
        }
        if (gaAutoBtn) {
          gaAutoBtn.hidden = p.grenzsteuerAlterAuto;
        }
      }

      setText(
        'summary-group-c',
        `${fmtEur(p.eigenbeitragMonat)}/M. · ${fmtEur(foerderung.zulageGesamt)} Zul.`
      );

      // Hinweis ab > 150 €/Monat (1.800 €/Jahr) ohne weitere staatliche Förderung
      const capWarningEl = document.getElementById('eigenbeitrag-cap-warning');
      const capWarningTextEl = document.getElementById('eigenbeitrag-cap-warning-text');
      const eigenbeitragHintEl = document.getElementById('eigenbeitrag-hint');
      const overCapMonth = Math.max(0, p.eigenbeitragMonat - 150);
      const isOverCap = overCapMonth > 0.001;
      if (capWarningEl && capWarningTextEl) {
        capWarningEl.hidden = !isOverCap;
        if (isOverCap) {
          const overCapYear = overCapMonth * 12;
          capWarningTextEl.textContent = `Über 150 €/M. (1.800 €/J.) gibt es keine weitere Zulage oder Steuererstattung: ${fmtEur(overCapMonth)}/M. (${fmtEur(overCapYear)}/J.) laufen ungefördert mit — fürs private ETF-Depot meist attraktiver.`;
        }
      }
      if (eigenbeitragHintEl) {
        eigenbeitragHintEl.hidden = isOverCap;
      }
      setText(
        'summary-group-d',
        p.vergleichsmodus === 'netto' ? 'Nach Steuer' : 'Gleiche Rate'
      );
      setText(
        'vergleichsmodus-hint',
        p.vergleichsmodus === 'netto'
          ? `Du investierst ${fmtEur(foerderung.effektiverNettoEinsatzMonat, 2)}/M. ins ETF-Depot — genau deine echte Monatsbelastung beim AV-Depot nach Steuererstattung.`
          : `Du investierst volle ${fmtEur(p.eigenbeitragMonat, 2)}/M. ins ETF-Depot — gleicher Einzahlbetrag wie beim AV-Depot (ohne Steuererstattung gegenzurechnen).`
      );
      setText(
        'summary-group-e',
        `${pct1Formatter.format(p.renditeAnspar)} % · ${p.kaufkraftModus === 'real' ? 'Real' : 'Nominal'}`
      );
      setText('summary-group-f', `${pct1Formatter.format(p.grenzsteuerAlter)} % GSt.`);
    }

    function renderStatusBar(res) {
      const { inputs: p, foerderung, etf } = res;
      const zulageMonat = foerderung.zulageGesamt / 12;
      setText(
        'pill-av-rate',
        `${fmtEur(p.eigenbeitragMonat)} Eigenbeitrag + ${fmtEur(zulageMonat, 2)} Zulage/M.`
      );
      const modeText =
        p.vergleichsmodus === 'netto' ? 'nach Steuererstattung' : 'gleiche Sparrate';
      setText('pill-etf-rate', `${fmtEur(etf.sparrateMonat, 2)}/M. (${modeText})`);

      setText('dash-inflation-rate', `${pct1Formatter.format(p.inflation)} %`);
      const dashRadio = document.querySelector(
        `input[name="dashKaufkraftModus"][value="${p.kaufkraftModus}"]`
      );
      if (dashRadio) dashRadio.checked = true;

      const modeBadge = document.getElementById('pill-inflation-mode');
      if (modeBadge) {
        modeBadge.textContent =
          p.kaufkraftModus === 'real'
            ? `Real · Kaufkraft heute (${pct1Formatter.format(p.inflation)} % Inflation)`
            : 'Nominalwerte';
      }
    }

    function renderKpis(res) {
      const { inputs: p, horizon, foerderung, av, etf, comparison } = res;

      // KPI 1: Netto-Endkapital
      setText('kpi-av-netto', fmtEur(av.nettoEndkapital));
      setText('kpi-etf-netto', fmtEur(etf.nettoEndkapital));
      setText(
        'kpi-netto-foot',
        p.kaufkraftModus === 'real'
          ? `Kaufkraft heute (${pct1Formatter.format(p.inflation)} % Inflation) · Alter ${p.rentenAlter}`
          : `Nominal nach Steuern · mit ${p.rentenAlter} Jahren`
      );

      // KPI 2: Netto-Vorsprung
      const diff = comparison.diffNettoEndkapital;
      const advCard = document.getElementById('kpi-advantage-card');
      const badge = document.getElementById('kpi-diff-pct');
      const winnerText = document.getElementById('kpi-winner-text');

      setText('kpi-diff-abs', fmtSignedEur(diff));

      if (advCard) {
        advCard.classList.remove('winner-av', 'winner-etf', 'winner-tie');
        if (diff > 0.5) advCard.classList.add('winner-av');
        else if (diff < -0.5) advCard.classList.add('winner-etf');
        else advCard.classList.add('winner-tie');
      }

      if (badge) {
        badge.classList.remove('is-negative', 'is-neutral');
        if (comparison.diffNettoEndkapitalPct === null) {
          badge.textContent = 'Nur AV > 0 €';
        } else if (Math.abs(diff) <= 0.5) {
          badge.textContent = '0,0 %';
          badge.classList.add('is-neutral');
        } else {
          const sign = comparison.diffNettoEndkapitalPct > 0 ? '+' : '';
          badge.textContent = `${sign}${fmtPct(comparison.diffNettoEndkapitalPct)}`;
          if (diff < 0) badge.classList.add('is-negative');
        }
      }

      if (winnerText) {
        if (diff > 0.5) winnerText.textContent = 'Vorteil AV-Depot';
        else if (diff < -0.5) winnerText.textContent = 'Vorteil Privates ETF-Depot';
        else winnerText.textContent = 'Gleichstand';
      }

      // KPI 3: Monatliche Netto-Zusatzrente
      setText('kpi-av-rente', `${fmtEur(av.monatsrenteNetto)} / M.`);
      setText('kpi-etf-rente', `${fmtEur(etf.monatsrenteNetto)} / M.`);
      const lumpNote =
        p.einmalentnahmeProzent > 0
          ? `zzgl. ${fmtEur(av.einmalentnahmeNetto)} AV-Einmalentnahme`
          : `Entnahme über ${horizon.entnahmeJahre} Jahre (bis Alter ${p.endAlter})`;
      setText('kpi-rente-foot', lumpNote);

      // KPI 4: Netto-Einsatz & Förderung
      setText('kpi-netto-einsatz', `${fmtEur(foerderung.effektiverNettoEinsatzMonat, 2)} / M.`);
      setText('kpi-foerderung-jahr', `${fmtEur(foerderung.foerderungJahr)} / J.`);
      setText(
        'kpi-foerderung-foot',
        `${fmtEur(foerderung.zulageGesamt)} Zulage + ${fmtEur(foerderung.steuererstattungJahr)} Steuererstattung (${fmtPct(foerderung.foerderquotePct)})`
      );
    }

    function renderRetirementInfo(res) {
      const { foerderung, av, retirementInfo } = res;
      setText(
        'info-grv',
        `${fmtEur(retirementInfo.gesetzlicheRenteBrutto)} / ${fmtEur(retirementInfo.grvNachKvPvMonat)} / M.`
      );
      setText(
        'info-bav',
        `${fmtEur(retirementInfo.bavMonatsrenteBrutto)} / ${fmtEur(retirementInfo.bavMonatsrenteNetto)} / M.`
      );
      setText(
        'info-zve',
        `${fmtEur(retirementInfo.zvEAlterMonat)} / M. (${fmtEur(retirementInfo.zvEAlterJahr)} / J.)`
      );
      setText('info-bav-cap', fmtEur(retirementInfo.bavBruttoEndkapital));
      setText('info-eff-tax-today', fmtPct(foerderung.steuersatzHeuteEffektiv * 100));
      setText('info-eff-tax-retire', fmtPct(av.abgabenSatz * 100));
    }

    function renderDetailTable(res) {
      const tbody = document.getElementById('detail-table-body');
      if (!tbody) return;

      const { inputs: p, horizon, foerderung, av, etf } = res;

      const rows = [
        { section: `Ansparphase (${horizon.ansparJahre} Jahre · Alter ${p.aktuellesAlter}–${p.rentenAlter})` },
        {
          label: 'Monatlicher Eigenbeitrag (brutto)',
          sub: 'Überweisung vom Girokonto vor Steuererstattung',
          avVal: p.eigenbeitragMonat,
          etfVal: etf.sparrateMonat,
          decimals: 2,
          suffix: ' / M.',
          invertDiff: true,
        },
        {
          label: 'Effektiver Netto-Einsatz pro Monat',
          sub: 'Nach Abzug der jährlichen Steuererstattung (Günstigerprüfung)',
          avVal: foerderung.effektiverNettoEinsatzMonat,
          etfVal: etf.sparrateMonat,
          decimals: 2,
          suffix: ' / M.',
          invertDiff: true,
        },
        {
          label: 'Summe eigene Einzahlungen (Ansparphase)',
          avVal: av.eigenbeitraegeGesamt,
          etfVal: etf.einzahlungenGesamt,
          invertDiff: true,
        },
        {
          label: 'Staatliche Zulagen (gesamt)',
          sub: `${fmtEur(foerderung.zulageGesamt)} pro Jahr`,
          avVal: av.zulagenGesamt,
          etfVal: 0,
        },
        {
          label: 'Steuererstattung heute (gesamt)',
          sub: p.guenstigerpruefungAktiv
            ? `${fmtEur(foerderung.steuererstattungJahr)} pro Jahr (Günstigerprüfung aktiv)`
            : 'Günstigerprüfung deaktiviert',
          avVal: av.steuererstattungGesamt,
          etfVal: 0,
        },
        {
          label: 'Effektiver Netto-Einsatz gesamt',
          avVal: av.effektiverNettoEinsatzGesamt,
          etfVal: etf.einzahlungenGesamt,
          invertDiff: true,
        },

        { section: `Renteneintritt (Alter ${p.rentenAlter})` },
        {
          label: 'Brutto-Endkapital bei Renteneintritt',
          avVal: av.bruttoEndkapital,
          etfVal: etf.bruttoEndkapital,
        },
        {
          label: 'Wertzuwachs / Kapitalertrag (brutto)',
          sub: `ETF-Gewinnanteil: ${fmtPct(etf.gewinnAnteil * 100)}`,
          avVal: av.gewinn,
          etfVal: etf.gewinn,
        },
        {
          label: 'Steuern & Abgaben im Alter (Barwert)',
          sub: `AV: ${fmtPct(av.abgabenSatz * 100)} auf 100 % · ETF: FIFO-Steuerbarwert (gesamt ${fmtEur(etf.steuerGesamtEntnahme)} über ${horizon.entnahmeJahre} J.)`,
          avVal: -av.steuerBeiRenteneintritt,
          etfVal: -etf.steuerBeiRenteneintritt,
        },
        {
          label: 'Netto-Endkapital bei Renteneintritt',
          sub: 'Entnahme-äquivalenter Barwert nach Steuern (inkl. Steuerstundung)',
          avVal: av.nettoEndkapital,
          etfVal: etf.nettoEndkapital,
          highlight: true,
        },

        { section: `Entnahmephase (${horizon.entnahmeJahre} Jahre · Alter ${p.rentenAlter}–${p.endAlter})` },
        {
          label: 'Einmalentnahme netto bei Renteneintritt',
          sub: `AV-Depot: ${p.einmalentnahmeProzent} % Einmalentnahme gewählt`,
          avVal: av.einmalentnahmeNetto,
          etfVal: 0,
        },
        {
          label: 'Monatliche Netto-Zusatzrente',
          sub: `Schrittweise FIFO-Entnahme mit Steuerstundung (${fmtPct(p.renditeAuszahlung)} Bruttorendite p.a.)`,
          avVal: av.monatsrenteNetto,
          etfVal: etf.monatsrenteNetto,
          decimals: 2,
          suffix: ' / M.',
          highlight: true,
        },
        {
          label: 'Summe aller Netto-Auszahlungen',
          sub: `AV inkl. Einmalentnahme · ETF inkl. ${fmtEur(etf.freibetragGenutztGesamt)} genutztem Pauschbetrag`,
          avVal: av.gesamtAuszahlungNetto,
          etfVal: etf.gesamtAuszahlungNetto,
        },
      ];

      tbody.innerHTML = rows
        .map((row) => {
          if (row.section) {
            return `<tr class="row-section"><td colspan="4">${escapeHtml(row.section)}</td></tr>`;
          }
          const dec = row.decimals || 0;
          const suffix = row.suffix || '';
          const diff = row.avVal - row.etfVal;
          let diffClass = 'diff-zero';
          if (Math.abs(diff) > 0.01) {
            const isFavorable = row.invertDiff ? diff < 0 : diff > 0;
            diffClass = isFavorable ? 'diff-pos' : 'diff-neg';
          }

          return `
            <tr class="${row.highlight ? 'row-highlight' : ''}">
              <td>
                ${escapeHtml(row.label)}
                ${row.sub ? `<span class="row-sub">${escapeHtml(row.sub)}</span>` : ''}
              </td>
              <td class="num">${fmtEur(row.avVal, dec)}${suffix}</td>
              <td class="num">${fmtEur(row.etfVal, dec)}${suffix}</td>
              <td class="num ${diffClass}">${fmtSignedEur(diff, dec)}${suffix}</td>
            </tr>
          `;
        })
        .join('');
    }

    /* ---------- Chart.js Integration & Offline-Fallback ---------- */

    function getChartPalette() {
      const styles = getComputedStyle(document.documentElement);
      const getVar = (name) => styles.getPropertyValue(name).trim();
      return {
        av: getVar('--av-color') || '#059669',
        etf: getVar('--etf-color') || '#2563eb',
        tax: getVar('--tax-color') || '#e11d48',
        text: getVar('--text-secondary') || '#475569',
        textStrong: getVar('--text-primary') || '#0f172a',
        grid: getVar('--border') || '#e2e8f0',
        surface: getVar('--bg-surface') || '#ffffff',
      };
    }

    const retirementMarkerPlugin = {
      id: 'retirementMarker',
      afterDatasetsDraw(chart, _args, pluginOptions) {
        const idx = pluginOptions && pluginOptions.retirementIndex;
        if (typeof idx !== 'number' || idx < 0) return;

        const { ctx, chartArea, scales } = chart;
        if (!chartArea || !scales.x) return;

        const xPos = scales.x.getPixelForValue(idx);
        if (!Number.isFinite(xPos)) return;

        ctx.save();
        ctx.beginPath();
        ctx.setLineDash([5, 5]);
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = pluginOptions.color || '#64748b';
        ctx.moveTo(xPos, chartArea.top);
        ctx.lineTo(xPos, chartArea.bottom);
        ctx.stroke();

        // Label Pill
        const label = pluginOptions.label || 'Renteneintritt';
        ctx.setLineDash([]);
        ctx.font = '600 11px Inter, sans-serif';
        const textWidth = ctx.measureText(label).width;
        const padX = 8;
        const boxW = textWidth + padX * 2;
        const boxH = 22;
        const boxX = clamp(xPos - boxW / 2, chartArea.left + 2, chartArea.right - boxW - 2);
        const boxY = chartArea.top + 6;

        ctx.fillStyle = pluginOptions.bgColor || '#ffffff';
        ctx.strokeStyle = pluginOptions.color || '#64748b';
        ctx.lineWidth = 1;
        roundRect(ctx, boxX, boxY, boxW, boxH, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = pluginOptions.textColor || '#0f172a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, boxX + boxW / 2, boxY + boxH / 2);
        ctx.restore();
      },
    };

    function roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }

    function showChartFallbacks(stateLabel) {
      const fallbacks = document.querySelectorAll('.chart-offline-fallback');
      const timelineCanvas = document.getElementById('timeline-chart');
      const breakdownCanvas = document.getElementById('breakdown-chart');
      fallbacks.forEach((el) => {
        el.hidden = false;
        if (el.parentElement) el.parentElement.dataset.chartState = stateLabel;
      });
      if (timelineCanvas) timelineCanvas.style.display = 'none';
      if (breakdownCanvas) breakdownCanvas.style.display = 'none';
    }

    function renderCharts(res) {
      const fallbacks = document.querySelectorAll('.chart-offline-fallback');
      const timelineCanvas = document.getElementById('timeline-chart');
      const breakdownCanvas = document.getElementById('breakdown-chart');

      const ChartCtor =
        typeof window.Chart === 'function'
          ? window.Chart
          : window.Chart && typeof window.Chart.Chart === 'function'
            ? window.Chart.Chart
            : null;

      if (!ChartCtor) {
        showChartFallbacks('offline');
        return;
      }

      fallbacks.forEach((el) => {
        el.hidden = true;
        if (el.parentElement) el.parentElement.dataset.chartState = 'active';
      });
      if (timelineCanvas) timelineCanvas.style.display = 'block';
      if (breakdownCanvas) breakdownCanvas.style.display = 'block';

      try {
        const palette = getChartPalette();
        renderTimelineChart(ChartCtor, timelineCanvas, res, palette);
        renderBreakdownChart(ChartCtor, breakdownCanvas, res, palette);
      } catch (err) {
        console.error('Chart.js konnte nicht initialisiert werden:', err);
        showChartFallbacks('error');
      }
    }

    function renderTimelineChart(ChartCtor, canvas, res, palette) {
      if (!canvas) return;
      const labels = res.timeline.map((pt) => `${pt.age} J.`);
      const avData = res.timeline.map((pt) =>
        Math.round(chartViewMode === 'brutto' ? pt.avBrutto : pt.avNetto)
      );
      const etfData = res.timeline.map((pt) =>
        Math.round(chartViewMode === 'brutto' ? pt.etfBrutto : pt.etfNetto)
      );
      const retirementIndex = res.timeline.findIndex((pt) => pt.age === res.inputs.rentenAlter);

      const markerConfig = {
        retirementIndex,
        label: `Renteneintritt (${res.inputs.rentenAlter} J.)`,
        color: palette.text,
        bgColor: palette.surface,
        textColor: palette.textStrong,
      };

      if (!timelineChart) {
        if (typeof ChartCtor.getChart === 'function') {
          const existing = ChartCtor.getChart(canvas);
          if (existing) existing.destroy();
        }
        timelineChart = new ChartCtor(canvas, {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'AV-Depot (2027)',
                data: avData,
                borderColor: palette.av,
                backgroundColor: hexToRgba(palette.av, 0.12),
                borderWidth: 2.5,
                pointRadius: 0,
                pointHoverRadius: 5,
                fill: true,
                tension: 0.2,
              },
              {
                label: 'Privates ETF-Depot',
                data: etfData,
                borderColor: palette.etf,
                backgroundColor: hexToRgba(palette.etf, 0.08),
                borderWidth: 2.5,
                pointRadius: 0,
                pointHoverRadius: 5,
                fill: true,
                tension: 0.2,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'top',
                align: 'end',
                labels: {
                  color: palette.text,
                  usePointStyle: true,
                  boxWidth: 8,
                  padding: 16,
                  font: { family: 'Inter, sans-serif', size: 12, weight: '600' },
                },
              },
              tooltip: {
                backgroundColor: palette.surface,
                titleColor: palette.textStrong,
                bodyColor: palette.text,
                borderColor: palette.grid,
                borderWidth: 1,
                padding: 10,
                callbacks: {
                  title: (items) => (items[0] ? `Alter ${items[0].label}` : ''),
                  label: (ctx) => ` ${ctx.dataset.label}: ${fmtEur(ctx.parsed.y)}`,
                },
              },
              retirementMarker: markerConfig,
            },
            scales: {
              x: {
                grid: { display: false },
                ticks: { color: palette.text, maxTicksLimit: 10, font: { size: 11 } },
              },
              y: {
                beginAtZero: true,
                grace: '14%',
                grid: { color: palette.grid },
                ticks: {
                  color: palette.text,
                  font: { size: 11 },
                  callback: (val) => formatCompactEur(val),
                },
              },
            },
          },
          plugins: [retirementMarkerPlugin],
        });
      } else {
        timelineChart.data.labels = labels;
        timelineChart.data.datasets[0].data = avData;
        timelineChart.data.datasets[0].borderColor = palette.av;
        timelineChart.data.datasets[0].backgroundColor = hexToRgba(palette.av, 0.12);
        timelineChart.data.datasets[1].data = etfData;
        timelineChart.data.datasets[1].borderColor = palette.etf;
        timelineChart.data.datasets[1].backgroundColor = hexToRgba(palette.etf, 0.08);

        timelineChart.options.plugins.legend.labels.color = palette.text;
        timelineChart.options.plugins.tooltip.backgroundColor = palette.surface;
        timelineChart.options.plugins.tooltip.titleColor = palette.textStrong;
        timelineChart.options.plugins.tooltip.bodyColor = palette.text;
        timelineChart.options.plugins.tooltip.borderColor = palette.grid;
        timelineChart.options.plugins.retirementMarker = markerConfig;
        timelineChart.options.scales.x.ticks.color = palette.text;
        timelineChart.options.scales.y.ticks.color = palette.text;
        timelineChart.options.scales.y.grid.color = palette.grid;

        timelineChart.update('none');
      }
    }

    function renderBreakdownChart(ChartCtor, canvas, res, palette) {
      if (!canvas) return;
      const avNettoData = [Math.round(res.av.nettoEndkapital), null];
      const etfNettoData = [null, Math.round(res.etf.nettoEndkapital)];
      const taxData = [
        Math.round(res.av.steuerBeiRenteneintritt),
        Math.round(res.etf.steuerBeiRenteneintritt),
      ];

      if (!breakdownChart) {
        if (typeof ChartCtor.getChart === 'function') {
          const existing = ChartCtor.getChart(canvas);
          if (existing) existing.destroy();
        }
        breakdownChart = new ChartCtor(canvas, {
          type: 'bar',
          data: {
            labels: ['AV-Depot (2027)', 'Privates ETF-Depot'],
            datasets: [
              {
                label: 'Netto AV-Depot',
                data: avNettoData,
                backgroundColor: palette.av,
                stack: 'capital',
                borderRadius: { bottomLeft: 6, bottomRight: 6 },
                maxBarThickness: 68,
              },
              {
                label: 'Netto ETF-Depot',
                data: etfNettoData,
                backgroundColor: palette.etf,
                stack: 'capital',
                borderRadius: { bottomLeft: 6, bottomRight: 6 },
                maxBarThickness: 68,
              },
              {
                label: 'Steuerlast im Alter',
                data: taxData,
                backgroundColor: hexToRgba(palette.tax, 0.78),
                stack: 'capital',
                borderRadius: { topLeft: 6, topRight: 6 },
                maxBarThickness: 68,
              },
            ],
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
              legend: {
                position: 'top',
                align: 'start',
                labels: {
                  color: palette.text,
                  usePointStyle: true,
                  boxWidth: 8,
                  padding: 14,
                  font: { family: 'Inter, sans-serif', size: 12, weight: '600' },
                },
              },
              tooltip: {
                backgroundColor: palette.surface,
                titleColor: palette.textStrong,
                bodyColor: palette.text,
                borderColor: palette.grid,
                borderWidth: 1,
                padding: 10,
                filter: (item) => item.raw !== null,
                callbacks: {
                  label: (ctx) => ` ${ctx.dataset.label}: ${fmtEur(ctx.parsed.y)}`,
                  footer: (items) => {
                    const total = items.reduce((acc, item) => acc + (item.parsed.y || 0), 0);
                    return `Brutto-Endkapital: ${fmtEur(total)}`;
                  },
                },
              },
            },
            scales: {
              x: {
                stacked: true,
                grid: { display: false },
                ticks: { color: palette.textStrong, font: { size: 12, weight: '600' } },
              },
              y: {
                stacked: true,
                beginAtZero: true,
                grid: { color: palette.grid },
                ticks: {
                  color: palette.text,
                  font: { size: 11 },
                  callback: (val) => formatCompactEur(val),
                },
              },
            },
          },
        });
      } else {
        breakdownChart.data.datasets[0].data = avNettoData;
        breakdownChart.data.datasets[0].backgroundColor = palette.av;
        breakdownChart.data.datasets[1].data = etfNettoData;
        breakdownChart.data.datasets[1].backgroundColor = palette.etf;
        breakdownChart.data.datasets[2].data = taxData;
        breakdownChart.data.datasets[2].backgroundColor = hexToRgba(palette.tax, 0.78);

        breakdownChart.options.plugins.legend.labels.color = palette.text;
        breakdownChart.options.plugins.tooltip.backgroundColor = palette.surface;
        breakdownChart.options.plugins.tooltip.titleColor = palette.textStrong;
        breakdownChart.options.plugins.tooltip.bodyColor = palette.text;
        breakdownChart.options.plugins.tooltip.borderColor = palette.grid;
        breakdownChart.options.scales.x.ticks.color = palette.textStrong;
        breakdownChart.options.scales.y.ticks.color = palette.text;
        breakdownChart.options.scales.y.grid.color = palette.grid;

        breakdownChart.update('none');
      }
    }

    function setText(id, text) {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    }

    function formatCompactEur(val) {
      if (Math.abs(val) >= 1000) {
        return `${Math.round(val / 1000).toLocaleString('de-DE')} T€`;
      }
      return `${Math.round(val)} €`;
    }

    function hexToRgba(color, alpha) {
      const hex = color.replace('#', '');
      if (hex.length !== 6) return color;
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }

    function escapeHtml(str) {
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
    }
  }

  // Browser-Initialisierung
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initApp);
    } else {
      initApp();
    }
  }

  // Export für automatisierte Tests (Node.js) und globale Debugging-Inspektion
  const api = {
    BASISZINS_2026,
    BUNDESLAENDER,
    DEFAULTS,
    calcESt2026,
    calcMarginalEStRate2026,
    getKirchensteuerRate,
    getAbgeltungsteuerRate,
    estimateGermanSoli2026,
    estimateGrenzsteuerHeute2026,
    estimateGrenzsteuerAlter2026,
    estimateVorabpauschaleDrag,
    sanitizeInputs,
    toRealRate,
    futureValueMonthly,
    annuityMonthly,
    presentValueMonthly,
    remainingAnnuityBalance,
    simulateEtfFifoWithdrawal,
    calculateScenario,
    encodeStateToQuery,
    decodeStateFromQuery,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else if (globalScope) {
    globalScope.AVDepotCalculator = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
