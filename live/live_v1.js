/* La Live sui dati serali (11/12/2026, tappa 2). Legge dati/live.json, scritto ogni sera da aggiorna_live_v2.py, e lo
   attacca a base.js: le righe da i0 in poi diventano i mesi AD ANCORA MOBILE che finiscono all'ultima chiusura, piu' la
   riga del mese che comincia oggi. Sopra ci gira il motore della dashboard (Motore.alloca), qualunque sia la strategia.
   Porting di stato_live e previsione_live(oggi=True) della v5.76, con lv_livello_dopo: lo stato del mese in corso e di
   quello che comincia oggi, gli indicatori del segnale e i livelli di prezzo dell'S&P 500 ai quali cambierebbe la
   decisione. Oro e commodities arrivano gia' decisi nella coda (oro_on, div_s_com), gate e rifugio anche.
   Verifica: test_livelli_v1.py contro la dashboard Python sugli stessi mesi mobili.
   Nel browser e in node (ES2017, niente dipendenze oltre al Motore). */
"use strict";
(function (radice) {
  // il Motore: nel browser quello della pagina, in node quello messo in global (le prove) o MOTORE_JS
  const M = radice.Motore || (typeof Motore !== "undefined" ? Motore : null) ||
    (typeof require !== "undefined" && typeof process !== "undefined" && process.env.MOTORE_JS ? require(process.env.MOTORE_JS).Motore : null);
  const isn = (x) => x !== x;

  /* base.js (gia' passata da Motore.base) + la coda di live.json: le righe dello storico fino a i0, poi le mobili */
  function base(B, L) {
    const i0 = L.i0, c = L.coda, m = c.date.length, n = i0 + m;
    if (B.date[B.date.length - 1] !== L.base_fine) throw new Error("live.json e' fatto su un'altra base.js");
    const BL = { date: B.date.slice(0, i0).concat(c.date), i1872: B.i1872, i_fine: n - 1, i_oggi: n - 2,
                 COSTI_C: B.COSTI_C, Q_SET: B.Q_SET, oggi: L.oggi, i0 };
    for (const k in B) {
      if (!(B[k] instanceof Float64Array)) continue;
      const v = c[k];
      if (!v) throw new Error("nella coda manca la colonna " + k);
      const a = new Float64Array(n);
      a.set(B[k].subarray(0, i0));
      for (let i = 0; i < m; i++) a[i0 + i] = v[i] == null ? NaN : v[i];
      BL[k] = a;
    }
    // CPI delle righe mobili: serve ai livelli (il rendimento reale del mese a un prezzo diverso da quello di oggi)
    BL.CPI = new Float64Array(n).fill(NaN);
    L.grezzi.CPI.forEach((x, i) => { BL.CPI[i0 + i] = x == null ? NaN : x; });
    return BL;
  }

  /* stato_live: la strategia sulla storia intera dal 1872; la riga i_oggi e' il mese mobile che finisce oggi (deciso un
     mese mobile fa), l'ultima il mese che comincia oggi (deciso con gli indicatori di oggi) */
  function stato(BL, cfg) {
    const a = M.alloca(BL, cfg, BL.i1872, BL.i_fine), K = a.K, io = a.n - 2;
    const riga = (i) => Array.from(a.A.subarray(i * K, (i + 1) * K));
    let mesi = 1;
    while (mesi < io && a.AFlag[io - mesi] === a.AFlag[io]) mesi++;
    const I = a.I, o = BL.i1872;
    return { K, ora: riga(io), prox: riga(io + 1), dif: a.AFlag[io] === 1, dif_prox: a.AFlag[io + 1] === 1, mesi,
             ind: I ? { mom: I.MS[io], dd: I.DDD[io], rsi: I.RSI[io] } : null,
             oro: { ora: BL.oro_on[o + io] > 0, prox: BL.oro_on[o + io + 1] > 0 },
             com: { ora: BL.div_s_com[o + io] > 0, prox: BL.div_s_com[o + io + 1] > 0 },
             gate_q: BL.gate_q[o + io + 1], cash: BL.gate_cash[o + io + 1] > 0, a };
  }

  /* gli indicatori del segnale (compute_momentum) sulle righe del 1872 in poi, con prezzo e rendimento dell'ultima
     riga dati da fuori: il drawdown si rifa' dal rendimento totale reale, come _indicatori di previsione_live */
  function indicatoriA(P, R, s) {
    const n = P.length, D = new Float64Array(n);
    let cum = 1, cmax = -Infinity;
    for (let i = 0; i < n; i++) {
      cum = i === 0 ? 1 + R[0] : cum * (1 + R[i]);
      if (cum > cmax || isn(cmax)) cmax = cum;
      D[i] = (cum - cmax) / cmax;
    }
    const I = M.indicatori({ Price: P, Drawdown: D }, 0, n - 1, s.pm, s.pr, 1, s.psm);
    return [I.MS[n - 1], I.DDD[n - 1], NaN, I.RSI[n - 1]];
  }

  /* lv_livello_dopo della v5.76: la chiusura del mese DOPO quello in corso (che chiude a pe) alla quale varrebbero
     insieme le tre condizioni: rientro (valgono sopra, conta la piu' alta) o uscita (valgono sotto, la piu' bassa) */
  function livelloDopo(P, pe, divq, pm, pr, psmam, sMom, sRsi, rientro) {
    const Pe = new Float64Array(P.length + 1); Pe.set(P); Pe[P.length] = pe;
    const n1 = Pe.length, bs = []; let mai = false;
    if (pm >= 2) {
      const alt = [];
      for (let t = n1 - 1; t > n1 - psmam; t--) alt.push(Pe[t] / Pe[t - (pm - 1)] - 1);
      const qm = (1 + sMom * psmam - M.npSum(Float64Array.from(alt))) * Pe[n1 - (pm - 1)];
      if (qm > 0) bs.push(qm); else if (!rientro) mai = true;
    }
    bs.push(pe * (1.0 - divq));
    const X = new Float64Array(n1 + 1); X.set(Pe);
    const fr = (q) => { X[n1] = q; const r = M.rsi(X, pr); return r[n1]; };
    let a = 0.3 * pe, b = 3.0 * pe, fa = fr(a) - sRsi;
    const fb = fr(b) - sRsi;
    if (fa * fb > 0) mai = mai || (rientro ? fa <= 0 : fa >= 0);
    else {
      for (let k = 0; k < 50; k++) {
        const m = 0.5 * (a + b), fm = fr(m) - sRsi;
        if (fa * fm <= 0) b = m; else { a = m; fa = fm; }
      }
      bs.push(0.5 * (a + b));
    }
    return mai || !bs.length ? null : (rientro ? Math.max(...bs) : Math.min(...bs));
  }

  /* previsione_live(oggi=True): a che prezzo di oggi cambierebbe la decisione del mese che comincia oggi. s = il segnale
     {pm, pr, psm, ri, ro, ti, to}; dif = stato del mese che finisce oggi (stato().dif). Moltiplicatori sul prezzo p0 */
  function livelli(BL, s, dif) {
    const o = BL.i1872, io = BL.i_oggi, P = BL.Price.subarray(o, io + 1), R = BL.RPL.subarray(o, io + 1), n = P.length;
    const p0 = P[n - 1], cpi = BL.CPI[io], cpiPrev = BL.CPI[io - 1];
    const divq = R[n - 1] - ((p0 / P[n - 2]) * (cpiPrev / cpi) - 1.0);
    const Pb = P.subarray(0, n - 1), pPrev = P[n - 2], cpiR = cpiPrev / cpi;
    const Pe = Float64Array.from(P), Re = Float64Array.from(R);
    const ind = (Lp) => { Pe[n - 1] = Lp; Re[n - 1] = (Lp / pPrev) * cpiR - 1.0 + divq; return indicatoriA(Pe, Re, s); };

    // momentum: nella media mobile solo il rapporto del mese in corso contiene il prezzo di oggi (forma chiusa)
    const sogliaM = dif ? s.ti : s.to;
    let pMom = null;
    if (s.pm >= 2) {
      const noti = [];
      for (let k = 1; k < s.psm; k++) noti.push(Pb[Pb.length - k] / Pb[Pb.length - k - (s.pm - 1)] - 1);
      const rStar = sogliaM * s.psm - M.npSum(Float64Array.from(noti));
      pMom = (1 + rStar) > 0 ? (1 + rStar) * Pb[Pb.length - (s.pm - 1)] : null;
    }
    const base0 = ind(p0);
    const momT = dif ? (x) => x[0] > s.ti : (x) => x[0] < s.to;
    const momOk = momT(base0);
    const prove = [];
    if (dif) for (let k = 0; k <= 240; k++) { const q = k * 0.0025; prove.push([1 + q, ind(p0 * (1 + q))]); }
    else for (let k = 0; k <= 200; k++) { const q = k * -0.0025; prove.push([1 + q, ind(p0 * (1 + q))]); }
    const primo = (t) => { for (const [g, x] of prove) if (t(x)) return g; return null; };
    const ddT = dif ? (x) => x[1] > 0 : (x) => x[1] < 0;
    const rsiT = dif ? (x) => x[3] > s.ri : (x) => x[3] < s.ro;
    const cond = {
      mom: { val: base0[0], soglia: sogliaM, vale: momOk, livello: pMom == null ? null : pMom / p0 },
      dd: { val: base0[1], soglia: 0, vale: ddT(base0), livello: primo(ddT) },
      rsi: { val: base0[3], soglia: dif ? s.ri : s.ro, vale: rsiT(base0), livello: primo(rsiT) } };

    // il livello congiunto: tutte e tre insieme (in uscita conta la piu' bassa, in rientro la piu' alta)
    const X = new Float64Array(Pb.length + 1); X.set(Pb);
    const rsiL = (Lp) => { X[Pb.length] = Lp; return M.rsi(X, s.pr)[Pb.length]; };
    const confine = (f, obiettivo) => {
      let a = 0.3 * p0, b = 3.0 * p0, fa = f(a) - obiettivo;
      const fb = f(b) - obiettivo;
      if (fa * fb > 0) return null;
      for (let k = 0; k < 50; k++) {
        const m = 0.5 * (a + b), fm = f(m) - obiettivo;
        if (fa * fm <= 0) b = m; else { a = m; fa = fm; }
      }
      return 0.5 * (a + b);
    };
    const bDd = pPrev * (1.0 - divq) / cpiR;
    const sDd = ind(bDd * (dif ? 1.002 : 0.998))[1];
    const conf = [[pMom, momOk], [(dif ? sDd > 0 : sDd < 0) ? bDd : null, ddT(base0)],
                  [confine(rsiL, dif ? s.ri : s.ro), rsiT(base0)]];
    const lv = []; let mai = false;
    for (const [p, ok] of conf) { if (p == null) mai = mai || !ok; else lv.push(p); }
    const pCong = mai || !lv.length ? null : (dif ? Math.max(...lv) : Math.min(...lv));
    let rientro = null, uscitaDopo = null;
    if (pCong != null) {
      if (!dif) { const l = livelloDopo(Pb, Math.min(p0, pCong), divq, s.pm, s.pr, s.psm, s.ti, s.ri, true); rientro = l == null ? null : l / p0; }
      else { const l = livelloDopo(Pb, Math.max(p0, pCong), divq, s.pm, s.pr, s.psm, s.to, s.ro, false); uscitaDopo = l == null ? null : l / p0; }
    }
    const tutte = primo((x) => momT(x) && ddT(x) && rsiT(x));
    return { p0, dif, cond, tutte, congiunta: pCong == null ? null : pCong / p0, rientro, uscita_dopo: uscitaDopo,
             ind: { mom: base0[0], dd: base0[1], rsi: base0[3] } };
  }

  radice.Live = { base, stato, livelli, livelloDopo };
})(typeof module !== "undefined" ? module.exports : self);
