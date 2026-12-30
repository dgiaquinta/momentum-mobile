/* Volatilita' e drawdown dei panieri per «Andamento» della mobile (28/12/2026, utente: scheda "A ovunque: solo numeri"). Ogni sera, dopo i prezzi dei fondi, per conto suo: se
   sbaglia esce con 1, non scrive niente e resta il file della sera prima. I valori giornalieri dei fondi arrivano da un file temporaneo (fondi_live.py --giorni), fuori dal
   repository; qui escono solo i numeri finali (dati_m/fondi/rischio.json, circa 1 KB): per 1Y, 5Y e 10Y [volatilita', drawdown] in percento con un decimale, dell'S&P 500 in euro e delle cinque
   strategie pronte coi fondi di partenza (panieri.json), in euro, ribilancio annuale.
   Regole di mappaC e pesiM (etf_mX.js): pesi dai segnali di fine mese (base.js + mesi.json, motore), presi alla chiusura dell'ultimo giorno del mese prima, quando cambiano e ogni
   gennaio; un percorso solo dall'inizio dei 10 anni. Volatilita' = deviazione standard (n-1) dei rendimenti giornalieri x radice di 252; drawdown = minimo di V / massimo
   corrente - 1 alle chiusure, col massimo che parte dal primo giorno del periodo.
   Controlli prima di scrivere: «fine» uguale a fondi.json; gli inizi dei periodi uguali a fondi.json; la resa di ogni paniere uguale entro 0,05 punti a quella rifatta come la pagina,
   sui soli fine mese e sui prezzi d'inizio periodo di fondi.json; numeri finiti e nei limiti.
   v2 (30/12/2026, utente: "widget e app mostrano valori diversi"): anche l'MSCI World, per il widget: chiave «w» per l'indice e, in ogni strategia, i fondi con «_w» (azionario
   sull'MSCI World, panieri.json «mondo»). Si calcola dai valori gia' pubblicati per il telefono (giorni_base.json e giorni.json accanto a USCITA), arrotondati: cosi' il widget mostra gli
   stessi numeri della pagina, che per l'MSCI World fa il conto da quei file. Se non arrivano alla seduta di stasera valgono i valori interi. Se l'MSCI World sbaglia, il resto esce lo stesso.
     node rischio.js MOTORE.js BASE.js MESI.json FONDI.json GIORNI.json PANIERI.json USCITA.json   (live_v1.js accanto allo script) */
"use strict";
const fs = require("fs"), path = require("path"), [MOT, BASE, MESI, FONDI, GIORNI, PAN, USC] = process.argv.slice(2);
const esci = (m) => { console.log("RISCHIO NON AGGIORNATO: " + m); process.exit(1); };
try {
  if (!USC) esci("mancano gli argomenti");
  const leggi = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
  const M = global.Motore = require(path.resolve(MOT)).Motore, Live = require(path.join(__dirname, "live_v1.js")).Live;
  const bt = fs.readFileSync(BASE, "utf8"), B = M.base(JSON.parse(bt.slice(bt.indexOf("=") + 1).trim().replace(/;$/, "")));
  const MC = leggi(MESI), F = leggi(FONDI), D = leggi(GIORNI), P = leggi(PAN), PER = ["1Y", "5Y", "10Y"], PZ = ["az", "mom", "val", "sta", "sal", "uti", "tf", "oro", "com", "bond", "cash"];
  const g = D.g, N = g.length, q = Object.keys(F.da), som = (a) => a.reduce((x, y) => x + y, 0);
  if (D.fine !== F.fine || g[N - 1] !== F.fine) esci("giorni al " + D.fine + ", fondi.json al " + F.fine);
  if (g[0] !== F.da["10Y"] || PER.some((p) => !g.includes(F.da[p]))) esci("le date dei periodi non tornano");
  if (N < 2300 || g.some((d, i) => i && !(d > g[i - 1]))) esci("sedute: " + N);
  const BL = Live.base(B, { i0: B.date.length, base_fine: MC.base_fine, coda: MC.coda, grezzi: { CPI: [] } });
  const pezzi = (v) => ({ az: v[0], mom: v[4], val: v[5], sta: v[6] / 3, sal: v[6] / 3, uti: v[6] / 3, tf: v[8], oro: v[3], com: v[7], bond: v[1], cash: v[2] });
  function pesi(w) {
    const p = (k) => +(w[k] || 0), S = !!p("S");
    const a = M.alloca(BL, M.cfgNuvola({ tf: p("tf"), oro: p("oro"), com: p("com"), bond: p("bond"), tbill: p("cash"), fat: p("fat"), set: p("set"), pav: S ? p("pav") : 0, S, G: !!(p("G") && p("oro")), C: !!(p("C") && p("com")), R: 1 }), BL.i1872, BL.i_fine), T = {};
    for (let i = BL.date.findIndex((d) => String(d).startsWith(g[0].slice(0, 7))); i <= BL.i_fine; i++) { const h = (i - BL.i1872) * 9, z = pezzi(Array.from(a.A.subarray(h, h + 9))), t = som(PZ.map((k) => z[k])); T[String(BL.date[i]).slice(0, 7)] = PZ.map((k) => z[k] / t); }
    const K = Object.keys(T).sort(); return (m) => T[m] || T[K.filter((x) => x <= m).pop()];
  }
  // il valore del paniere sui giorni dati; pr(j, i) = prezzo del pezzo j nel giorno i
  // v2: i valori giornalieri come li legge la pagina
  function pubblicati() { try {
    const [b, u] = ["giorni_base.json", "giorni.json"].map((x) => leggi(path.join(path.dirname(USC), x))), gg = [b.da], f = {}; let t = Date.parse(b.da);
    if (u.dal !== b.fine || String(u.k) !== String(b.k) || u.fine !== F.fine) return null;
    for (const z of [b, u]) for (const x of z.g) { t += x * 864e5; gg.push(new Date(t).toISOString().slice(0, 10)); }
    const a = gg.indexOf(F.da["10Y"]); if (a < 0 || gg[gg.length - 1] !== F.fine || PER.some((p) => !gg.includes(F.da[p]))) return null;
    b.k.forEach((k, j) => { const v = [1]; let l = 0; for (const z of [b, u]) for (const x of z.f[j]) { l += x; v.push(Math.exp(l / 1e4)); } if (v.length !== gg.length || !v.every((y) => y > 0 && isFinite(y))) throw 0; f[k] = v.slice(a); });
    return [gg.slice(a), f];
  } catch (e) { return null; } }
  function percorso(giorni, pr, di) {
    let x = null, wp = null, mp = "", V = [1];
    for (let i = 0; i < giorni.length - 1; i++) {
      const m = giorni[i + 1].slice(0, 7);
      if (m !== mp) { const w = di(m); if (!x || w.some((y, j) => Math.abs(y - wp[j]) > 1e-9) || m.endsWith("-01")) x = w.map((y) => V[i] * y); wp = w; mp = m; }
      x = x.map((y, j) => (y ? y * pr(j, i + 1) / pr(j, i) : 0)); V.push(som(x));
    }
    return V;
  }
  const r1 = (x) => Math.round(10 * x) / 10;   // un decimale, come si legge: con due, la pagina arrotonderebbe due volte (-17,6475 -> -17,65 -> -17,7)
  const misura = (V, da, gg = g) => { const v = V.slice(gg.indexOf(da)), r = v.slice(1).map((x, i) => x / v[i] - 1), m = som(r) / r.length; let pk = 0, dd = 0; for (const x of v) { pk = Math.max(pk, x); dd = Math.min(dd, x / pk - 1); }
    const y = [r1(100 * Math.sqrt(som(r.map((z) => (z - m) ** 2)) / (r.length - 1) * 252)), r1(100 * dd)];
    if (!y.every(Number.isFinite) || y[0] < 1 || y[0] > 60 || y[1] < -70 || y[1] >= 0) throw new Error("numeri fuori dai limiti: " + y); return y; };
  const fine_ = g.filter((d, i) => i === N - 1 || g[i + 1].slice(0, 7) !== d.slice(0, 7)), O = { fine: F.fine, per: PER, sp: PER.map((p) => misura(D.f[P.sp], F.da[p])), p: {} }; let scarto = 0;
  for (const [n, w] of Object.entries(P.strategie)) {
    const di = pesi(w); O.p[n] = {};
    for (const [b, fo] of Object.entries(P.fondi)) {
      const f = PZ.map((k) => fo[k]); if (f.some((k) => !D.f[k] || !F.f[k])) esci("fondi mancanti per " + b);
      const V = percorso(g, (j, i) => D.f[f[j]][i], di); O.p[n][b] = PER.map((p) => misura(V, F.da[p]));
      for (const p of PER) {   // la stessa resa come la fa la pagina: fine mese, piu' l'inizio dei 10 anni e del periodo coi prezzi di fondi.json
        const gr = [...new Set([g[0], ...fine_, F.da[p]])].sort(), ix = gr.map((d) => g.indexOf(d)), s = (k, d, i) => (d === g[0] ? F.f[k].s[q.indexOf("10Y")] : d === F.da[p] ? F.f[k].s[q.indexOf(p)] : D.f[k][i]);
        const U = percorso(gr, (j, i) => s(f[j], gr[i], ix[i]), di), e = Math.abs(100 * (U[U.length - 1] / U[gr.indexOf(F.da[p])] - V[N - 1] / V[g.indexOf(F.da[p])])); scarto = Math.max(scarto, e);
        if (!(e <= 0.05)) esci(n + " " + b + " " + p + ": resa diversa di " + e.toFixed(3) + " punti");
      }
    }
  }
  let mondo = "";
  if (P.mondo) try {   // v2
    const pu = pubblicati(), [gp, fp] = pu || [g, D.f], w = PER.map((p) => misura(fp[P.mondo.sp], F.da[p], gp)), X = {};
    for (const [n, q_] of Object.entries(P.strategie)) { const di = pesi(q_); X[n] = {};
      for (const [b, az] of Object.entries(P.mondo.az)) { const f = PZ.map((k) => (k === "az" ? az : P.fondi[b][k])), V = percorso(gp, (j, i) => fp[f[j]][i], di); X[n][b + "_w"] = PER.map((p) => misura(V, F.da[p], gp)); } }
    for (const n in X) Object.assign(O.p[n], X[n]); O.w = w; mondo = ", MSCI World " + (pu ? "dai valori pubblicati" : "dai valori di stasera");
  } catch (e) { mondo = ", MSCI World NON calcolato: " + (e && e.message || e); }
  const t = JSON.stringify(O); let prima = ""; try { prima = fs.readFileSync(USC, "utf8"); } catch (e) { /* il primo giro */ }
  if (prima) { let z = null; try { z = JSON.parse(prima); } catch (e) { /* rotto: si riscrive */ } if (z && z.fine > O.fine) esci("la data torna indietro, dal " + z.fine + " al " + O.fine); }
  if (t !== prima) { fs.mkdirSync(path.dirname(path.resolve(USC)), { recursive: true }); fs.writeFileSync(USC + ".tmp", t); fs.renameSync(USC + ".tmp", USC); }
  console.log("rischio al " + O.fine + ": " + N + " sedute, scarto massimo delle rese " + scarto.toFixed(4) + " punti, " + (t === prima ? "invariato" : "scritto") + ", " + (t.length / 1024).toFixed(1) + " KB" + mondo);
} catch (e) { esci(String(e && e.message || e)); }
