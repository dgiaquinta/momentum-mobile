/* I segnali della Live della mobile, ogni sera nel job di GitHub (12/12/2026, utente: "sistema il job serale"). Dopo
   aggiorna_live.py: dalle stesse base.js e live.json scrive in USCITA/segnali.json le schede dei segnali, uguali per ogni
   strategia, e copia live.json accanto (USCITA/live.json), cosi' la pagina legge sempre una coppia della stessa chiusura;
   l'allocazione della strategia la rifa' il telefono. Porting di anteprime/live/segnale_dati_v3.js (azionario) e
   live_dati_v3.js (oro e commodities), generalizzati:
   - la prima riga del 2021 qualunque sia il giorno dei mesi mobili (prima "2021-01-10" fisso);
   - da investiti si guarda l'uscita, in difesa il rientro: soglie in prezzo, incroci giorno per giorno e percorsi storici
     con le soglie di quella direzione (prima solo l'uscita); "cambia" e "msT" al posto di "esce" e "ms6";
   - il percorso giorno per giorno fino alla fine dei sei mesi (prima fino all'agosto 2027 fisso);
   - l'oro dall'ultima chiusura giornaliera disponibile, anche se non e' di oggi.
   Controlli: gli indicatori di oggi dell'oro e la soglia congiunta dell'azionario contro live.json e live_v1.js, il
   percorso giornaliero contro la riga di oggi. Se un controllo non torna lo script si ferma e resta la coppia di prima.
     node segnali_live.js MOTORE.js BASE.js LIVE.json USCITA   (live_v1.js accanto allo script) */
"use strict";
const fs = require("fs"), path = require("path");
const [MOTORE, BASE, LIVE, USCITA] = process.argv.slice(2);
if (!USCITA) throw new Error("uso: node segnali_live.js MOTORE.js BASE.js LIVE.json USCITA");
let src = fs.readFileSync(MOTORE, "utf8");
const a_ = '  const statiNuvola = new Map();\n  function statoNuvola(B, i0, cfg) {\n    const k = i0 + "|" + JSON.stringify(cfg.slice(2, 12));';
if (src.indexOf(a_) < 0) throw new Error("motore.js: statoNuvola non e' piu' quella attesa");
src = src.replace(a_, '  const statiB = new WeakMap();\n  function statoNuvola(B, i0, cfg) {\n    if (!statiB.has(B)) statiB.set(B, new Map());\n' +
  '    const statiNuvola = statiB.get(B), k = i0 + "|" + JSON.stringify(cfg.slice(2, 12));');
const mod = { exports: {} }; new Function("module", "self", src)(mod, {}); global.Motore = mod.exports.Motore;
const M = Motore, Live = require(path.join(__dirname, "live_v1.js")).Live;
const bt = fs.readFileSync(BASE, "utf8");
const J = JSON.parse(bt.slice(bt.indexOf("=") + 1).trim().replace(/;$/, "")), B = M.base(J);
const L = JSON.parse(fs.readFileSync(LIVE, "utf8"));
const BL = Live.base(B, L), io = BL.i_oggi, nR = io + 1, o = BL.i1872;
const r4 = (x) => (x == null || x !== x ? null : Math.round(x * 1e6) / 1e6);
const tms = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const [aO, mO, dO] = L.oggi.split("-").map(Number);
const dopo = (k) => new Date(Date.UTC(aO, mO - 1 + k, dO)).toISOString().slice(0, 10);   // le chiusure dopo oggi
const menoMesi = (t, k) => { const d = new Date(t); const g = d.getUTCDate(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - k);
  const fine = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate(); d.setUTCDate(Math.min(g, fine)); return d.toISOString().slice(0, 10); };
const j2021 = BL.date.findIndex((d) => d >= "2021-01");               // la prima riga del 2021, qualunque sia il giorno
const infl = Math.pow(BL.CPI[io] / BL.CPI[io - 12], 1 / 12);         // ritmo degli ultimi 12 mesi
const qtl = (v, q) => { const s = v.slice().sort((a, b) => a - b), x = q * (s.length - 1), i = Math.floor(x); return s[i] + (x - i) * (s[Math.min(i + 1, s.length - 1)] - s[i]); };
const Q = [0.1, 0.25, 0.5, 0.75, 0.9], col = (V, k) => V.map((r) => r[k]), K = 6;
const cambiaDi = (R) => { const k = R.findIndex((x) => x.af1 !== R[0].af); return k < 0 ? null : k; };

/* ======================= l'azionario: ROB10 col motore della dashboard ======================= */
const SIG = { pm: 10, pr: 3, psm: 6, ri: 70, ro: 50, ti: -0.28, to: 0.06 };
const CFG = [[1, 0, 0, 0], [0, 1, 0, 0], 70, 50, 10, 3, 1, 6, -0.28, 0.06, true, true];   // ROB10
const p0 = BL.Price[io];
const divq = BL.RPL[io] - ((p0 / BL.Price[io - 1]) * (BL.CPI[io - 1] / BL.CPI[io]) - 1);   // dividendo del mese, ~costante
/* una base estesa: righe fino a oggi, poi i prezzi PP dei mesi mobili seguenti (le altre colonne copiate dall'ultima) */
function estesa(PP) {
  const n = io + 1 + PP.length, X = { date: BL.date.slice(0, io + 1), i1872: o, i_fine: n - 1, COSTI_C: BL.COSTI_C, Q_SET: BL.Q_SET };
  for (let k = 1; k <= PP.length; k++) X.date.push(dopo(k));
  for (const c in BL) {
    if (!(BL[c] instanceof Float64Array)) continue;
    const v = new Float64Array(n); v.set(BL[c].subarray(0, io + 1));
    for (let k = 1; k <= PP.length; k++) v[io + k] = v[io];
    X[c] = v;
  }
  for (let k = 1; k <= PP.length; k++) {
    const j = io + k;
    X.Price[j] = PP[k - 1]; X.CPI[j] = X.CPI[j - 1] * infl;
    X.RPL[j] = (X.Price[j] / X.Price[j - 1]) * (X.CPI[j - 1] / X.CPI[j]) - 1 + divq;
    X.Drawdown[j] = Math.min(0, (1 + X.Drawdown[j - 1]) * (1 + X.RPL[j]) - 1);   // drawdown del rendimento totale reale
  }
  return X;
}
function righe(X, j0, j1) {
  const a = M.alloca(X, CFG, o, X.i_fine), I = a.I, P = X.Price, out = [];
  for (let j = j0; j <= j1; j++) {
    const i = j - o, pr = P[j] / P[j - 1] - 1, inf = X.CPI[j] / X.CPI[j - 1] - 1;
    out.push({ d: X.date[j], P: r4(P[j]), m: r4(P[j] / P[j - (SIG.pm - 1)] - 1), MS: r4(I.MS[i]), RSI: r4(I.RSI[i]), DDD: r4(I.DDD[i]), D: r4(X.Drawdown[j]),
               pr: r4(pr), inf: r4(inf), div: r4(X.RPL[j] - ((1 + pr) / (1 + inf) - 1)), r: r4(X.RPL[j]),
               fl: a.Flag[i], af: a.AFlag[i], af1: i + 1 < a.n ? a.AFlag[i + 1] : null });
  }
  return out;
}
/* le tre soglie in prezzo della decisione alla chiusura della riga j: d = 0 uscita (valgono sotto, conta la piu' bassa),
   1 rientro (valgono sopra, la piu' alta). Momentum e drawdown in forma chiusa, l'RSI per bisezione */
function soglie(X, j, d) {
  const P = X.Price, pPrev = P[j - 1], cpiR = X.CPI[j - 1] / X.CPI[j], sM = d ? SIG.ti : SIG.to, sR = d ? SIG.ri : SIG.ro;
  const dq = X.RPL[j] - ((P[j] / pPrev) * cpiR - 1);
  let noti = 0; for (let k = 1; k < SIG.psm; k++) noti += P[j - k] / P[j - k - (SIG.pm - 1)] - 1;
  const fm = 1 + sM * SIG.psm - noti, mom = fm > 0 ? fm * P[j - (SIG.pm - 1)] : null;
  const dd = pPrev * (1 - dq) / cpiR;
  const Xr = Float64Array.from(P.subarray(o, j + 1)), last = Xr.length - 1;
  const f = (q) => { Xr[last] = q; return M.rsi(Xr, SIG.pr)[last] - sR; };
  let a = 0.3 * P[j], b = 3 * P[j], fa = f(a), rsi = null;
  if (fa * f(b) <= 0) { for (let k = 0; k < 60; k++) { const mm = 0.5 * (a + b), fmm = f(mm); if (fa * fmm <= 0) b = mm; else { a = mm; fa = fmm; } } rsi = 0.5 * (a + b); }
  const lv = [mom, dd, rsi].filter((x) => x != null);
  return { mom: r4(mom), dd: r4(dd), rsi: r4(rsi), cong: lv.length === 3 ? r4(d ? Math.max(...lv) : Math.min(...lv)) : null };
}
const sp = { oggi: L.oggi, p0, ath: L.nastro.ath, ath_data: L.nastro.ath_data, infl: infl - 1, divq, sig: SIG };
sp.storia = righe(estesa([p0]), j2021, io);
{
  const X = estesa(Array(7).fill(p0)), R = righe(X, io, io + K), d = R[0].af;           // a prezzo fermo
  sp.fermo = { righe: R, cambia: cambiaDi(R), soglie: [soglie(X, io, d)] };
  const lv = Live.livelli(BL, SIG, d === 1), c0 = sp.fermo.soglie[0].cong;
  if (lv.congiunta != null && c0 != null && Math.abs(lv.congiunta * p0 - c0) > 0.5)
    console.warn("azionario: soglia congiunta %s, live_v1.js %s", c0.toFixed(1), (lv.congiunta * p0).toFixed(1));
}
/* giorno per giorno a prezzo fermo: mesi mobili ancorati a ogni giorno, l'ultima chiusura entro la data, poi fermo */
const gd = L.giorni.sp.d, gc = L.giorni.sp.c;
const prezzoSp = (s) => { if (s > L.oggi) return p0; let lo = 0, hi = gd.length - 1; while (lo < hi) { const mm = (lo + hi + 1) >> 1; if (gd[mm] <= s) lo = mm; else hi = mm - 1; } return gc[lo]; };
/* su = in difesa: i passaggi verso l'alto (rientro, soglia ti), se no verso il basso (uscita, soglia to) */
function incroci(valore, n, pm, psm, su, sT, fine) {
  const inc = { m0: null, ms0: null, msT: null }, gg = [], oltre = (x, s) => (su ? x > s : x < s);
  for (let t = tms(L.oggi); t <= tms(fine); t += 864e5) {
    const dw = new Date(t).getUTCDay(); if (dw === 0 || dw === 6) continue;
    const s = new Date(t).toISOString().slice(0, 10), P = [];
    for (let j = 0; j < n; j++) P.push(valore(menoMesi(t, j)));
    const mm = P[0] / P[pm - 1] - 1; let ms = 0; for (let j = 0; j < psm; j++) ms += P[j] / P[j + pm - 1] - 1; ms /= psm;
    gg.push([s, r4(mm), r4(ms)]);
    if (s === L.oggi) continue;
    if (!inc.m0 && oltre(mm, 0)) inc.m0 = s; if (!inc.ms0 && oltre(ms, 0)) inc.ms0 = s; if (!inc.msT && oltre(ms, sT)) inc.msT = s;
  }
  inc.giorni = gg;
  return inc;
}
{
  const su = sp.fermo.righe[0].af1 === 1;
  sp.incroci = { fermo: incroci(prezzoSp, SIG.pm + SIG.psm - 1, SIG.pm, SIG.psm, su, su ? SIG.ti : SIG.to, sp.fermo.righe[K].d) };
  const a = sp.incroci.fermo.giorni[0], f = sp.fermo.righe[0];
  if (Math.abs(a[1] - f.m) > 1e-6 || Math.abs(a[2] - f.MS) > 1e-6) throw new Error("azionario: il percorso giornaliero non parte dalla riga di oggi");
  // i percorsi storici di 6 mesi (chiusure mensili dal 1929) dal prezzo di oggi
  const D = J.date, Pb = J.Price, h0 = D.indexOf("1928-01") + 15, h1 = J.i_fine - K, VM = [], VS = [], VC = [];
  for (let j = h0; j <= h1; j++) {
    const R = righe(estesa(Array.from({ length: K + 1 }, (_, i) => p0 * Pb[j + Math.min(i + 1, K)] / Pb[j])), io, io + K);
    VM.push(R.map((r) => r.m)); VS.push(R.map((r) => r.MS)); VC.push(cambiaDi(R));
  }
  const sT = su ? SIG.ti : SIG.to, oltre = (x) => (su ? x > sT : x < sT);
  sp.ventaglio = { n: VM.length, da: D[h0], a: D[h1], q: Q,
    m: Q.map((q) => Array.from({ length: K + 1 }, (_, k) => r4(qtl(col(VM, k), q)))),
    MS: Q.map((q) => Array.from({ length: K + 1 }, (_, k) => r4(qtl(col(VS, k), q)))),
    cambia: Array.from({ length: K + 1 }, (_, k) => r4(VC.filter((e) => e != null && e <= k).length / VC.length)),
    msT: Array.from({ length: K + 1 }, (_, k) => r4(VS.filter((r) => r.slice(0, k + 1).some(oltre)).length / VS.length)) };
}

/* ======================= l'oro tattico: tattica() di aggiorna_live.py sull'indice reale ======================= */
const SO = { pm: 12, pr: 3, psm: 3, ri: 50, ro: 50, ti: 0.0, to: 0.03 };
function tattica(Lr) {
  const n = Lr.length, rsi = M.rsi(Lr, SO.pr), mom = new Float64Array(n).fill(NaN), ms = new Float64Array(n).fill(NaN);
  for (let i = SO.pm - 1; i < n; i++) mom[i] = Lr[i] / Lr[i - (SO.pm - 1)] - 1;
  for (let i = SO.pm + 1; i < n; i++) ms[i] = (mom[i] + mom[i - 1] + mom[i - 2]) / 3;
  const sig = Array.from(ms, (x) => (x > 0 ? 1 : 0)), dd = new Float64Array(n), ddd = new Float64Array(n).fill(NaN);
  let mx = -Infinity;
  for (let i = 0; i < n; i++) { mx = Math.max(mx, Lr[i]); dd[i] = Lr[i] / mx - 1; if (i) ddd[i] = dd[i] - dd[i - 1]; }
  const off = new Uint8Array(n), fl = new Uint8Array(n); sig[0] = 1;
  const passo = (j, prima) => {
    if (sig[j] === 1 && fl[j] !== 1 && fl[j] !== 2) return [0, 0];
    if (ms[j] < SO.to && ddd[j] < 0 && rsi[j] < SO.ro) return [1, 1];
    if (fl[j] === 1 && ms[j] > SO.ti && ddd[j] > 0 && rsi[j] > SO.ri) return [0, 2];
    return prima;
  };
  for (let i = 1; i < n; i++) [off[i], fl[i]] = passo(i - 1, [off[i - 1], fl[i - 1]]);
  return { mom, ms, rsi, dd, ddd, off, offNx: passo(n - 1, [off[n - 1], fl[n - 1]])[0] };
}
const Lo = new Float64Array(nR);
{ let c = 1; for (let i = 0; i < nR; i++) { const g = BL.RGold[i]; c *= 1 + (g === g ? g : 0); Lo[i] = c; } }
const T0 = tattica(Lo), IO = L.ind.oro;
{
  const d = [Math.abs(T0.ms[io] - IO.ms), Math.abs(T0.ddd[io] - IO.ddd), Math.abs(T0.rsi[io] - IO.rsi)];
  if (Math.max(...d) > 1e-6) throw new Error("oro: indicatori di oggi diversi da live.json " + d);
  if ((T0.off[io] ? 0 : 1) !== IO.ora || (T0.offNx ? 0 : 1) !== IO.prox) throw new Error("oro: stato diverso da live.json");
}
function righeOro(Lr, T, j0, j1, date) {
  const out = [];
  for (let j = j0; j <= j1; j++) out.push({ d: date(j), m: r4(T.mom[j]), MS: r4(T.ms[j]), RSI: r4(T.rsi[j]), DDD: r4(T.ddd[j]), D: r4(T.dd[j]),
    r: r4(Lr[j] / Lr[j - 1] - 1), af: T.off[j], af1: j + 1 < Lr.length ? T.off[j + 1] : T.offNx });
  return out;
}
const gdO = L.giorni.oro.d, gcO = L.giorni.oro.c, lvO = IO.livelli || null;
const pxO = lvO && lvO.px ? lvO.px : gcO[gcO.length - 1];               // il future di oggi (o l'ultima chiusura)
const oro = { oggi: L.oggi, p0: pxO, infl: infl - 1, divq: 0, sig: SO, stato: { spento: !!T0.off[io], prox_spento: !!T0.offNx, mesi: IO.mesi } };
oro.storia = righeOro(Lo, T0, j2021, io, (j) => BL.date[j]);
{
  const X = new Float64Array(nR + K); X.set(Lo); for (let k = 1; k <= K; k++) X[io + k] = Lo[io] / Math.pow(infl, k);
  const T = tattica(X), R = righeOro(X, T, io, io + K, (j) => (j <= io ? BL.date[j] : dopo(j - io))), c = lvO ? lvO.cond : null;
  oro.fermo = { righe: R, cambia: cambiaDi(R),
    soglie: [c ? { mom: r4(c.mom.livello), dd: r4(c.dd.livello), rsi: r4(c.rsi.livello), cong: r4(lvO.congiunta), esci: lvO.esci } : { mom: null, dd: null, rsi: null, cong: null }] };
}
/* giorno per giorno: il future dell'oro diviso il CPI del mese mobile che contiene la data (dopo oggi il CPI al ritmo) */
const ANC = []; for (let r = BL.i0; r <= io; r++) ANC.push([tms(BL.date[r]), BL.CPI[r]]);
const FUT = Array.from({ length: K + 1 }, (_, k) => tms(dopo(k)));
function cpiDi(t) {
  if (t <= FUT[0]) { let lo = 0, hi = ANC.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (ANC[m][0] >= t) hi = m; else lo = m + 1; } return ANC[lo][1]; }
  let k = 1; while (k < FUT.length - 1 && FUT[k] < t) k++; return BL.CPI[io] * Math.pow(infl, k);
}
const oroDi = (s) => { if (s > L.oggi) return pxO; let lo = 0, hi = gdO.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (gdO[m] <= s) lo = m; else hi = m - 1; } return gcO[lo]; };
{
  const su = oro.fermo.righe[0].af1 === 1;
  oro.incroci = { fermo: incroci((s) => oroDi(s) / cpiDi(tms(s)), SO.pm + SO.psm - 1, SO.pm, SO.psm, su, su ? SO.ti : SO.to, oro.fermo.righe[K].d) };
  const a = oro.incroci.fermo.giorni[0], f = oro.fermo.righe[0];
  if (Math.abs(a[1] - f.m) > 1e-5 || Math.abs(a[2] - f.MS) > 1e-5) throw new Error("oro: il percorso giornaliero non parte dalla riga di oggi");
  // i percorsi storici di 6 mesi dell'oro dal 1971 (mesi di calendario della base), dal livello di oggi
  const Rg = B.RGold, Lh = new Float64Array(Rg.length); let c = 1;
  for (let i = 0; i < Rg.length; i++) { const g = Rg[i]; c *= 1 + (g === g ? g : 0); Lh[i] = c; }
  const h0 = B.date.indexOf("1971-01"), h1 = B.date.length - 1 - K, VM = [], VS = [], VC = [];
  const sT = su ? SO.ti : SO.to, oltre = (x) => (su ? x > sT : x < sT);
  for (let h = h0; h <= h1; h++) {
    const X = new Float64Array(nR + K); X.set(Lo);
    for (let k = 1; k <= K; k++) X[io + k] = Lo[io] * Lh[h + k] / Lh[h];
    const R = righeOro(X, tattica(X), io, io + K, () => "");
    VM.push(R.map((r) => r.m)); VS.push(R.map((r) => r.MS)); VC.push(cambiaDi(R));
  }
  oro.ventaglio = { n: VM.length, da: B.date[h0], a: B.date[h1], q: Q,
    m: Q.map((q) => Array.from({ length: K + 1 }, (_, k) => r4(qtl(col(VM, k), q)))),
    MS: Q.map((q) => Array.from({ length: K + 1 }, (_, k) => r4(qtl(col(VS, k), q)))),
    cambia: Array.from({ length: K + 1 }, (_, k) => r4(VC.filter((e) => e != null && e <= k).length / VC.length)),
    msT: Array.from({ length: K + 1 }, (_, k) => r4(VS.filter((r) => r.slice(0, k + 1).some(oltre)).length / VS.length)) };
}

/* ======================= le commodities: la parte alta della scheda, da live.json ======================= */
const com = Object.assign({ oggi: L.oggi, sig: SO, infl: infl - 1 }, L.ind.com);

fs.mkdirSync(USCITA, { recursive: true });
fs.writeFileSync(path.join(USCITA, "segnali.json"), JSON.stringify({ oggi: L.oggi, creato: L.creato, sp, oro, com }));
fs.copyFileSync(LIVE, path.join(USCITA, "live.json"));
console.log("segnali della Live, chiusura del %s: azionario %s (cambia %s), oro %s (cambia %s)", L.oggi,
  sp.fermo.righe[0].af1 ? "in difesa" : "investito", sp.fermo.cambia == null ? "-" : sp.fermo.righe[sp.fermo.cambia].d,
  oro.fermo.righe[0].af1 ? "spento" : "acceso", oro.fermo.cambia == null ? "-" : oro.fermo.righe[oro.fermo.cambia].d);
