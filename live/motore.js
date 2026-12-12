/* Motore della dashboard in JavaScript (23/11/2026, analisi della migrazione; v0.06 del 24/11: misure estese per la catena).
   Porting riga per riga di dashboard_v5.75.py: compute_momentum (RSI di Wilder e medie mobili con gli algoritmi di
   pandas), allocation_target_v8 (segnale, gate, regola cash, oro tattico), allocazione_div (diversificatori),
   alloca_statica, strategy_momentum_prorata (tasse pro quota, spread, ribilancio forzato), strategy_stats (IRR,
   drawdown sul NAV, Sharpe, Sortino), finestre, frontiera e involucro iso, metriche_attiva.
   Le somme seguono numpy (pairwise_sum), le medie mobili pandas (roll_mean con Kahan, ewm adjust=True), l'iso
   np.interp: cosi' i numeri escono uguali al bit o quasi. Unica fonte di scarto: Math.pow contro il pow di C.
   Gira nel browser e in node (ES2017, niente dipendenze). Verifica: test_golden.js contro i file del Python. */
"use strict";
(function (radice) {
  const isn = (x) => x !== x;

  /* somma di numpy (pairwise_sum): fino a 8 in fila, fino a 128 con 8 accumulatori, oltre meta' e meta' */
  function pw(a, i0, n) {
    if (n < 8) {
      let r = -0.0;
      for (let i = 0; i < n; i++) r += a[i0 + i];
      return r;
    }
    if (n <= 128) {
      let r0 = a[i0], r1 = a[i0 + 1], r2 = a[i0 + 2], r3 = a[i0 + 3];
      let r4 = a[i0 + 4], r5 = a[i0 + 5], r6 = a[i0 + 6], r7 = a[i0 + 7];
      let i = 8;
      for (const m = n - (n % 8); i < m; i += 8) {
        const j = i0 + i;
        r0 += a[j]; r1 += a[j + 1]; r2 += a[j + 2]; r3 += a[j + 3];
        r4 += a[j + 4]; r5 += a[j + 5]; r6 += a[j + 6]; r7 += a[j + 7];
      }
      let res = ((r0 + r1) + (r2 + r3)) + ((r4 + r5) + (r6 + r7));
      for (; i < n; i++) res += a[i0 + i];
      return res;
    }
    let n2 = Math.floor(n / 2); n2 -= n2 % 8;
    return pw(a, i0, n2) + pw(a, i0 + n2, n - n2);
  }
  const npSum = (a, i0, n) => 0.0 + pw(a, i0 || 0, n === undefined ? a.length : n);   // la riduzione parte da 0.0
  const npMean = (a) => npSum(a, 0, a.length) / a.length;
  function npNanmean(a) {                         // np.nanmean: i NaN diventano 0 nella somma, il conto li esclude
    const b = Float64Array.from(a); let c = 0;
    for (let i = 0; i < b.length; i++) { if (isn(b[i])) b[i] = 0; else c++; }
    return npSum(b) / c;
  }
  const quota = (conto, n) => 100.0 * (conto / n);   // 100 * np.mean(maschera booleana)
  function mediana(a) {                           // np.median: media dei due centrali
    const s = Float64Array.from(a).sort(), n = s.length, h = n >> 1;
    return n % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  }

  /* rolling(window=w, min_periods=w).mean() di pandas: roll_mean, somma di Kahan e i due correttivi */
  function rollingMean(v, w) {
    const n = v.length, out = new Float64Array(n);
    let sum = 0, cAdd = 0, cRem = 0, nobs = 0, neg = 0, same = 0, prev = NaN;
    const segno = (x) => x < 0 || (x === 0 && 1 / x < 0);
    const add = (x) => {
      if (x === x) {
        nobs++; const y = x - cAdd, t = sum + y; cAdd = t - sum - y; sum = t;
        if (segno(x)) neg++;
        if (x === prev) same++; else same = 1;
        prev = x;
      }
    };
    const rem = (x) => {
      if (x === x) {
        nobs--; const y = -x - cRem, t = sum + y; cRem = t - sum - y; sum = t;
        if (segno(x)) neg--;
      }
    };
    for (let i = 0; i < n; i++) {
      const s = Math.max(0, i - w + 1), e = i + 1;
      if (i === 0 || s >= i) {                    // end[i-1] = i
        sum = 0; cAdd = 0; cRem = 0; nobs = 0; neg = 0; prev = v[s]; same = 0;
        for (let j = s; j < e; j++) add(v[j]);
      } else {
        for (let j = Math.max(0, i - w); j < s; j++) rem(v[j]);
        add(v[i]);
      }
      let r = NaN;
      if (nobs >= w && nobs > 0) {
        r = sum / nobs;
        if (same >= nobs) r = prev;
        else if (neg === 0 && r < 0) r = 0;
        else if (neg === nobs && r > 0) r = 0;
      }
      out[i] = r;
    }
    return out;
  }

  /* ewm(alpha=a, min_periods=m).mean() di pandas, adjust=True, ignore_na=False (window_aggregations.ewm) */
  function ewmMean(v, alpha, minp) {
    const n = v.length, out = new Float64Array(n);
    const com = (1 - alpha) / alpha, a = 1 / (1 + com), owf = 1 - a, nw = 1;
    let wtd = v[0], nobs = wtd === wtd ? 1 : 0, ow = 1;
    out[0] = nobs >= minp ? wtd : NaN;
    for (let i = 1; i < n; i++) {
      const cur = v[i], obs = cur === cur;
      if (obs) nobs++;
      if (wtd === wtd) {
        ow *= owf;
        if (obs) {
          if (wtd !== cur) { wtd = ow * wtd + nw * cur; wtd /= (ow + nw); }
          ow += nw;
        }
      } else if (obs) wtd = cur;
      out[i] = nobs >= minp ? wtd : NaN;
    }
    return out;
  }

  function rsi(price, p) {
    const n = price.length, g = new Float64Array(n), l = new Float64Array(n);
    g[0] = NaN; l[0] = NaN;
    for (let i = 1; i < n; i++) {
      const d = price[i] - price[i - 1];
      g[i] = isn(d) ? NaN : (d > 0 ? d : 0);
      l[i] = isn(d) ? NaN : -(d < 0 ? d : 0);
    }
    const ag = ewmMean(g, 1 / p, p), al = ewmMean(l, 1 / p, p), out = new Float64Array(n);
    for (let i = 0; i < n; i++) out[i] = 100 - (100 / (1 + ag[i] / al[i]));
    return out;
  }

  /* compute_momentum: gli indicatori che legge la macchina del segnale, sulle righe [i0, i1] della base */
  function indicatori(B, i0, i1, pm, pr, psma, psm) {
    const n = i1 - i0 + 1, P = B.Price.subarray(i0, i1 + 1), D = B.Drawdown.subarray(i0, i1 + 1);
    const modo = Math.floor(psma / 100), tetto = ((Math.floor(psma / 10) % 10) * 5 || 20) / 100.0;
    const ps = (psma % 10) || 1;
    const mom = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if (pm >= 2) { const j = i - (pm - 1); mom[i] = j >= 0 ? P[i] / P[j] - 1 : NaN; }
      else { const j0 = i - pm; mom[i] = (i >= 1 && j0 >= 0) ? P[i - 1] / P[j0] - 1 : NaN; }
    }
    const ms = rollingMean(mom, psm), sig = new Float64Array(n);
    for (let i = 0; i < n; i++) sig[i] = ms[i] > 0 ? 1 : 0;
    const dds = rollingMean(D, ps), ddd = new Float64Array(n);
    ddd[0] = NaN;
    for (let i = 1; i < n; i++) ddd[i] = dds[i] - dds[i - 1];
    let oro = null;
    if (modo === 1 || modo === 3) {
      oro = new Float64Array(n);
      for (let i = 0; i < n; i++) oro[i] = B.oro_on[i0 + i] * tetto;
    }
    return { n, i0, RSI: rsi(P, pr), MS: ms, DDD: ddd, Signal: sig, oro };
  }

  /* allocation_target_v8, la macchina a stati: segnale, gate (latch all'uscita), regola cash a senso unico */
  function macchina(B, I, bsl, dfp, ri, ro, ti, to, gt, cs) {
    const n = I.n, A = new Float64Array(n * 4), fl = new Float64Array(n), af = new Float64Array(n);
    const q = B.gate_q, c = B.gate_cash, o = I.i0;
    const ms = I.MS, dd = I.DDD, rs = I.RSI, sig = I.Signal;
    let cur = dfp.slice(), inDef = false, inCash = false;
    const set = (i, w) => { A[i * 4] = w[0]; A[i * 4 + 1] = w[1]; A[i * 4 + 2] = w[2]; A[i * 4 + 3] = w[3]; };
    const aCash = (w) => { const x = w.slice(); x[2] += x[1]; x[1] = 0.0; return x; };
    set(0, bsl);
    for (let i = 1; i < n; i++) {
      const s1 = i === 1 ? 1 : sig[i - 1], f1 = fl[i - 1];     // la prima riga ha Signal 1
      if (s1 === 1 && f1 !== 1 && f1 !== 2) {
        set(i, bsl); af[i] = 0; fl[i] = 0; inDef = false; inCash = false;
      } else if (ms[i - 1] < to && dd[i - 1] < 0 && rs[i - 1] < ro) {
        if (!inDef) {
          const qq = gt ? (isn(q[o + i]) ? 0.0 : q[o + i]) : 0.0;
          cur = [0, 1, 2, 3].map((k) => dfp[k] + qq * (bsl[k] - dfp[k]));
          inDef = true; inCash = false;
        }
        if (cs && !inCash && c[o + i] > 0) { cur = aCash(cur); inCash = true; }
        set(i, cur); af[i] = 1; fl[i] = 1;
      } else if (f1 === 1 && ms[i - 1] > ti && dd[i - 1] > 0 && rs[i - 1] > ri) {
        set(i, bsl); af[i] = 0; fl[i] = 2; inDef = false; inCash = false;
      } else {
        for (let k = 0; k < 4; k++) A[i * 4 + k] = A[(i - 1) * 4 + k];
        af[i] = af[i - 1]; fl[i] = fl[i - 1];
        if (inDef && fl[i] === 1 && cs && !inCash && c[o + i] > 0) { cur = aCash(cur); inCash = true; set(i, cur); }
      }
    }
    return { n, K: 4, A, Flag: fl, AFlag: af };
  }

  /* l'oro tattico sopra la macchina: da investiti dall'S&P 500 (poi bond, cash), in difesa dal rifugio */
  function oroTattico(a, oro) {
    const A = a.A;
    for (let i = 0; i < a.n; i++) {
      const off = a.AFlag[i] === 1;
      let resto = oro[i];
      for (let h = 0; h < 3; h++) {
        const k = off ? [1, 2, 0][h] : h, x = A[i * 4 + k], t = Math.min(x, resto);
        A[i * 4 + k] = x - t; resto = resto - t;
      }
      A[i * 4 + 3] = A[i * 4 + 3] + (oro[i] - resto);
    }
  }

  const costo = (r, f) => (1 + r) * f - 1;      // costo_mensile, f = (1 - sc/100)^(1/12) calcolato una volta

  /* _div_rendimenti: i rendimenti dei diversificatori al netto dei costi C, sulle righe della base */
  function rendimentiDiv(B, i0, n) {
    const C = B.COSTI_C, F = {};
    for (const k in C) F[k] = Math.pow(1 - C[k] / 100.0, 1 / 12);
    const out = { MOM: new Float64Array(n), VAL: new Float64Array(n), SET: new Float64Array(n),
      COM: new Float64Array(n), TF: new Float64Array(n) };
    for (let i = 0; i < n; i++) {
      const j = i0 + i;
      out.MOM[i] = costo(B.div_mom[j], F.fac); out.VAL[i] = costo(B.div_val[j], F.fac);
      out.SET[i] = B.div_ok_set[j] > 0 ? costo(B.div_set[j], F.set) : 0.0;
      out.COM[i] = B.div_has_com[j] > 0 ? costo(B.div_com[j], F.com) : (B.div_coda[j] > 0 ? B.div_com_coda[j] : 0.0);
      out.TF[i] = B.div_has_tf[j] > 0 ? costo(B.div_tf[j], F.tf) : 0.0;
    }
    return out;
  }

  /* allocazione_div: fattori, settori, trend following e commodities sopra l'allocazione del segnale */
  function allocazioneDiv(B, I, a, A0, park, fac, tf, cm, pc) {
    const n = a.n, o = I.i0, A = new Float64Array(n * 9), eff = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 4; k++) A[i * 9 + k] = a.A[i * 4 + k];
      eff[i] = a.AFlag[i] === 1 && (A0[i * 4 + 1] + A0[i * 4 + 2]) > park + 1e-9 ? 1 : 0;
    }
    const st = new Uint8Array(n), on = (nome, i) => B[nome][o + i] > 0;
    for (const [nome, acceso] of [["div_ok_f", fac], ["div_has_tf", tf], ["div_ok_set", pc & 1], ["div_has_com", cm]]) {
      if (acceso) for (let i = 0; i < n; i++) if (on(nome, i) && !(i > 0 && on(nome, i - 1))) st[i] = 1;
    }
    const fermo = new Uint8Array(n);
    for (let i = 1; i < n; i++) {
      let ok = 1;
      for (let k = 0; k < 4; k++) if (!(Math.abs(A[i * 9 + k] - A[(i - 1) * 9 + k]) <= 1e-12)) { ok = 0; break; }
      fermo[i] = ok;
    }
    if (fac) {                                   // fattori: dall'S&P 500, da investiti (codice 2: anche in difesa)
      for (let i = 0; i < n; i++) {
        let w = fac / 100.0 * (on("div_ok_f", i) ? 1 : 0);
        if (!(pc & 2)) w = w * (eff[i] ? 0 : 1);
        w = Math.min(w, A[i * 9]);
        A[i * 9] -= w; A[i * 9 + 4] = w / 2; A[i * 9 + 5] = w / 2;
      }
    }
    if (pc & 1) {                                // settori difensivi, sempre
      for (let i = 0; i < n; i++) {
        const w = Math.min(B.Q_SET / 100.0 * (on("div_ok_set", i) ? 1 : 0), A[i * 9]);
        A[i * 9] -= w; A[i * 9 + 6] = w;
      }
    }
    const prendi = (col, peso) => {               // _prendi
      for (let i = 0; i < n; i++) {
        let resto = peso(i);
        for (let h = 0; h < 3; h++) {
          const k = eff[i] ? [1, 2, 0][h] : h, x = A[i * 9 + k], t = Math.min(x, resto);
          A[i * 9 + k] = x - t; A[i * 9 + col] += t; resto = resto - t;
        }
      }
    };
    if (tf) prendi(8, (i) => tf / 100.0 * (on("div_has_tf", i) ? 1 : 0));
    if (cm) prendi(7, (i) => cm / 100.0 * B.div_s_com[o + i]);
    const avvio = new Uint8Array(n);
    for (let i = 0; i < n; i++) avvio[i] = st[i] & fermo[i];
    return { n, K: 9, A, Flag: a.Flag, AFlag: a.AFlag, eff, avvio, rib: null, Rdiv: rendimentiDiv(B, o, n) };
  }

  /* v0.20 (29/11/2026, utente): il ribilanciamento. Oltre ai cambi d'allocazione (segnali, arrivo dei dati), che
     riportano sempre tutto al bersaglio: ogni gennaio (rib), o a bande come Tinky, quando una quota si allontana dal
     bersaglio di oltre 10 punti (banda, controllata in prorata) */
  const BANDA = 0.10;
  const gennai = (B, i0, n) => { const r = new Uint8Array(n); for (let i = 0; i < n; i++) r[i] = B.date[i0 + i].slice(5, 7) === "01" ? 1 : 0; return r; };

  /* alloca_statica (v5.74): il portafoglio fisso del marcatore, oro solo dal 1970, ribilancio ogni gennaio.
     v0.20: rb, il ribilanciamento: assente = ogni gennaio; "mai"; "bande"; ["segnale", cfg] = nei mesi in cui la
     strategia coi segnali cfg cambia allocazione (la statica si ribilancia insieme a lei) */
  /* v0.21 (29/11/2026, utente): una regola sola per i dati mancanti, quella della nuvola (allocaNuvola). La quota di un
     asset senza dati (oro prima del 1970, trend following prima del 1876, commodities senza serie) va all'azionario, che
     tiene la sua composizione: S&P 500, fattori e settori nelle proporzioni del marcatore; fattori o settori senza dati
     vanno all'S&P 500. Fino alla v0.20 andava tutto al solo S&P 500 (cambiava solo l'oro del 1928-69 coi fattori) */
  function allocaStatica(B, i0, n, w, rb) {
    const usa = [4, 5, 6, 7, 8].filter((j) => w[j] > 0), K = usa.length ? 9 : 4, A = new Float64Array(n * K);
    const az = w[0] + (K === 9 ? w[4] + w[5] + w[6] : 0);
    let pre = false;
    for (let i = 0; i < n; i++) {
      const j = i0 + i, pre70 = B.date[j] < "1970-01", h = i * K;
      pre = pre || pre70;
      for (let k = 0; k < K; k++) A[h + k] = w[k];
      let resto = 0;                               // le quote senza dati fuori dall'azionario
      if (pre70 && w[3] > 0) { resto += w[3]; A[h + 3] = 0.0; }
      if (K === 9) {
        if (w[7] > 0 && B.div_has_com[j] <= 0 && B.div_coda[j] <= 0) { resto += w[7]; A[h + 7] = 0.0; }
        if (w[8] > 0 && B.div_has_tf[j] <= 0) { resto += w[8]; A[h + 8] = 0.0; }
        const f = az > 0 ? (az + resto) / az : 0, fOk = B.div_ok_f[j] > 0, sOk = B.div_ok_set[j] > 0;
        A[h + 4] = fOk ? w[4] * f : 0.0; A[h + 5] = fOk ? w[5] * f : 0.0; A[h + 6] = sOk ? w[6] * f : 0.0;
        A[h] = az + resto - A[h + 4] - A[h + 5] - A[h + 6];
      } else A[h] = w[0] + resto;
    }
    let avvio = null;
    if (usa.length || (w[3] > 0 && pre)) {
      avvio = new Uint8Array(n);
      for (let i = 1; i < n; i++) {
        for (let k = 0; k < K; k++) if (Math.abs(A[i * K + k] - A[(i - 1) * K + k]) > 1e-12) { avvio[i] = 1; break; }
      }
    }
    let rib = null;
    if (rb == null) rib = gennai(B, i0, n);
    else if (Array.isArray(rb) && rb[0] === "segnale") {
      const d = alloca(B, rb[1], i0, i0 + n - 1), Kd = d.K;
      rib = new Uint8Array(n);
      for (let i = 1; i < n; i++) for (let k = 0; k < Kd; k++) if (Math.abs(d.A[i * Kd + k] - d.A[(i - 1) * Kd + k]) > 1e-12) { rib[i] = 1; break; }
    }
    return { n, K, A, Flag: new Float64Array(n), AFlag: new Float64Array(n), eff: null, avvio, rib, banda: rb === "bande" ? BANDA : 0,
             Rdiv: K === 9 ? rendimentiDiv(B, i0, n) : null };
  }

  /* alloca: una configurazione (la chiave Python a 12 o 13 campi) sulle righe [i0, i1] della base */
  /* v0.10 (26/11/2026): la nuvola grande (passo 198, catena/compiti/nuvola_grande.js). Una strategia della nuvola e' una
     configurazione col contrassegno ["NUVOLA", tf, oro, com, Treasury, T-bill, fattori %az, settori %az, pavimento, S, G, C]
     al posto dei diversificatori: le prime 12 voci restano il segnale (ROB10 o quello della sidebar).
     Regole: da investiti TF, Treasury e T-bill alle loro quote, oro e commodities alle loro quote se il segnale e' acceso
     (senza segnale: oro dal 1970, commodities coi dati), spenti all'azionario; azionario = S&P 500 + fattori (meta' MOM,
     meta' VAL) + settori in % dell'azionario. In difesa (S): azionario al pavimento, Treasury e T-bill nel rifugio (tutto
     T-bill con la regola cash), TF fisso, oro e commodities accesi fissi, spenti nel rifugio; gate parziale q:
     q x investiti + (1 - q) x difesa. Statica senza ribilanciamento forzato. Uguale al compito della catena a 0. */
  const statiNuvola = new Map();
  function statoNuvola(B, i0, cfg) {
    const k = i0 + "|" + JSON.stringify(cfg.slice(2, 12));
    if (statiNuvola.has(k)) return statiNuvola.get(k);
    const [, , ri, ro, pm, pr, , psm, ti, to, gt, cs] = cfg, iF = B.i_fine, n = iF - i0 + 1;
    const I = indicatori(B, i0, iF, pm, pr, 1, psm);
    const a = macchina(B, I, [0.5, 0.5, 0, 0], [0, 1, 0, 0], ri, ro, ti, to, gt, cs);
    const def = new Uint8Array(n), qq = new Float64Array(n), cash = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      def[i] = a.AFlag[i] === 1 ? 1 : 0; qq[i] = def[i] ? 2 * a.A[i * 4] : 1; cash[i] = def[i] && a.A[i * 4 + 2] > 0 ? 1 : 0;
    }
    const st = { i0, n, def, qq, cash, Flag: a.Flag, AFlag: a.AFlag, I, Rdiv: rendimentiDiv(B, i0, n) };
    if (statiNuvola.size > 24) statiNuvola.delete(statiNuvola.keys().next().value);
    statiNuvola.set(k, st);
    return st;
  }
  function allocaNuvola(B, cfg, i0, i1) {
    const nv = cfg[12], st = statoNuvola(B, i0, cfg), n = i1 - i0 + 1, i1970 = B.date.indexOf("1970-01");
    const tf = nv[1] / 100, o = nv[2] / 100, c = nv[3] / 100, b = nv[4] / 100, t = nv[5] / 100, fe = nv[6] / 100, se = nv[7] / 100, pav = nv[8] / 100;
    const fS = !!nv[9], fG = !!nv[10], fC = !!nv[11];
    const A = new Float64Array(n * 9), avvio = new Uint8Array(n), eff = new Float64Array(n), Flag = new Float64Array(n), AFlag = new Float64Array(n);
    let p0 = -1, p1 = -1, p2 = -1, p3 = -1, p4 = -1, d0 = -1, d1 = -1, d2 = -1, d3 = -1, d4 = -1;
    for (let i = 0; i < n; i++) {
      const j = i0 + i;
      const gOn = o > 0 ? (fG ? (B.oro_on[j] > 0 ? 1 : 0) : (j >= i1970 ? 1 : 0)) : 0;
      const cOn = c > 0 ? (fC ? (B.div_s_com[j] > 0 ? 1 : 0) : (B.div_has_com[j] > 0 || B.div_coda[j] > 0 ? 1 : 0)) : 0;
      const tOn = tf > 0 && B.div_has_tf[j] > 0 ? 1 : 0, fOk = B.div_ok_f[j] > 0 ? 1 : 0, sOk = B.div_ok_set[j] > 0 ? 1 : 0;
      const gold = o * gOn, com = c * cOn, tfw = tf * tOn, Einv = 1 - b - t - gold - com - tfw;
      let E = Einv, bond = b, bill = t;
      const dif = fS && st.def[i];
      if (dif) {
        const q = st.qq[i], rif = 1 - pav - gold - com - tfw;
        E = q * Einv + (1 - q) * pav; bond = q * b + (1 - q) * rif; bill = q * t;
        if (st.cash[i]) { bill += bond; bond = 0; }
        eff[i] = 1 - q;
      }
      if (fS) { Flag[i] = st.Flag[i]; AFlag[i] = st.AFlag[i]; }
      const mom = E * fe / 2 * fOk, set = E * se * sOk, h = i * 9;
      A[h] = E - 2 * mom - set; A[h + 1] = bond; A[h + 2] = bill; A[h + 3] = gold;
      A[h + 4] = mom; A[h + 5] = mom; A[h + 6] = set; A[h + 7] = com; A[h + 8] = tfw;
      // avvio dei dati: stesso stato dei segnali, cambia solo una disponibilita' -> non e' uno switch
      const s0 = dif ? 1 : 0, s1 = dif ? st.qq[i] : 1, s2 = dif ? st.cash[i] : 0, s3 = fG ? gOn : 0, s4 = fC ? cOn : 0;
      const e0 = o > 0 && !fG ? gOn : 0, e1 = c > 0 && !fC ? cOn : 0, e2 = tOn, e3 = fe > 0 ? fOk : 0, e4 = se > 0 ? sOk : 0;
      if (i > 0 && s0 === p0 && s1 === p1 && s2 === p2 && s3 === p3 && s4 === p4 &&
          (e0 !== d0 || e1 !== d1 || e2 !== d2 || e3 !== d3 || e4 !== d4)) avvio[i] = 1;
      p0 = s0; p1 = s1; p2 = s2; p3 = s3; p4 = s4; d0 = e0; d1 = e1; d2 = e2; d3 = e3; d4 = e4;
    }
    const Rdiv = {}; for (const k in st.Rdiv) Rdiv[k] = st.Rdiv[k].subarray(0, n);
    const R = nv[12] | 0;                         // v0.20: 1 = anche ogni gennaio, 2 = anche a bande; senza, solo ai cambi
    return { n, K: 9, A, Flag, AFlag, avvio, rib: R === 1 ? gennai(B, i0, n) : null, banda: R === 2 ? BANDA : 0, eff, Rdiv, I: st.I, nuvola: true };
  }
  /* la configurazione di una strategia della nuvola: par = {tf, oro, com, bond, tbill, fat, set, pav, S, G, C, R}, sig = il
     segnale (default ROB10: {ri, ro, pm, pr, psm, ti, to, gate, cash}). v0.20: R, il ribilanciamento (1 gennaio, 2 bande),
     in coda al marcatore solo se c'e': senza, la chiave resta quella di prima */
  function cfgNuvola(par, sig) {
    const g = Object.assign({ ri: 70, ro: 50, pm: 10, pr: 3, psm: 6, ti: -0.28, to: 0.06, gate: true, cash: true }, sig || {});
    const nv = ["NUVOLA", par.tf | 0, par.oro | 0, par.com | 0, par.bond | 0, par.tbill | 0, par.fat | 0, par.set | 0, par.S ? par.pav | 0 : 0,
                par.S ? 1 : 0, par.G && par.oro > 0 ? 1 : 0, par.C && par.com > 0 ? 1 : 0];
    if (par.R | 0) nv.push(par.R | 0);
    return [[1, 0, 0, 0], [0, 1, 0, 0], g.ri, g.ro, g.pm, g.pr, 1, g.psm, g.ti, g.to, !!g.gate, !!g.gate && !!g.cash, nv];
  }
  const eNuvola = (cfg) => !!(cfg && cfg.length > 12 && cfg[12] && cfg[12][0] === "NUVOLA");

  function alloca(B, cfg, i0, i1) {
    const [bsl, dfp, ri, ro, pm, pr, psma, psm, ti, to, gt, cs] = cfg;
    const div = cfg.length > 12 ? cfg[12] : null, n = i1 - i0 + 1;
    if (div && div[0] === "STATICA") return allocaStatica(B, i0, n, div.slice(1, 10), div[10]);
    if (div && div[0] === "NUVOLA") return allocaNuvola(B, cfg, i0, i1);
    const I = indicatori(B, i0, i1, pm, pr, psma, psm);
    const a = macchina(B, I, bsl, dfp, ri, ro, ti, to, gt, cs);
    const conDiv = div && div.some((x) => x), A0 = conDiv ? a.A.slice() : null;   // a0: la stessa senza oro
    if (I.oro) oroTattico(a, I.oro);
    a.I = I;
    if (conDiv) {
      const r = allocazioneDiv(B, I, a, A0, bsl[1] + bsl[2], div[0] | 0, div[1] | 0, div[2] | 0, div[3] | 0);
      r.I = I; return r;
    }
    return a;
  }

  /* v0.38 (utente 08/12/2026): R, il ribilanciamento dei mix (0 mai, 1 ogni gennaio dalla riga i0 di B, 2 bande del 10%) */
  function statica4(n, w, R, B, i0) {
    const A = new Float64Array(n * 4);
    for (let i = 0; i < n; i++) for (let k = 0; k < 4; k++) A[i * 4 + k] = w[k];
    return { n, K: 4, A, avvio: null, rib: R === 1 && B ? gennai(B, i0, n) : null, banda: R === 2 ? BANDA : 0, Rdiv: null };
  }

  function sottoAllocazione(a, s) {
    if (!s) return a;
    const sub = (x) => (x ? x.subarray(s) : x);
    let Rdiv = null;
    if (a.Rdiv) { Rdiv = {}; for (const k in a.Rdiv) Rdiv[k] = a.Rdiv[k].subarray(s); }
    return { n: a.n - s, K: a.K, A: a.A.subarray(s * a.K), Flag: sub(a.Flag), AFlag: sub(a.AFlag),
             avvio: sub(a.avvio), rib: sub(a.rib), banda: a.banda, eff: sub(a.eff), Rdiv };
  }

  /* strategy_momentum_prorata ('onchange'): le righe [s, s+len) dell'allocazione `a`, che parte dalla riga iB */
  function prorata(B, a, s, len, L, M, tax, spread, iB) {
    const K = a.K, n = len, eps = 1e-9, AA = a.A, base = s * K;
    const R = new Float64Array(n * K);
    for (let i = 0; i < n; i++) {
      const j = iB + s + i;
      R[i * K] = B.RPL[j]; R[i * K + 1] = B.R10[j] / 100.0; R[i * K + 2] = B.R3[j] / 100.0; R[i * K + 3] = B.RGold[j];
      if (K === 9) {
        const D = a.Rdiv, t = s + i;
        R[i * K + 4] = D.MOM[t]; R[i * K + 5] = D.VAL[t]; R[i * K + 6] = D.SET[t]; R[i * K + 7] = D.COM[t];
        R[i * K + 8] = D.TF[t];
      }
    }
    const rate = new Float64Array(K);
    for (let k = 0; k < K; k++) rate[k] = k < 4 ? tax[k] : tax[0];
    const St = new Float64Array(n), Nt = new Float64Array(n), tot = new Float64Array(n), sret = new Float64Array(n);
    const ach = new Float64Array(n), rbl = new Float64Array(n);   // v0.21: i cambi dei segnali e, a parte, i ribilanciamenti
    const v = new Float64Array(K), b = new Float64Array(K), tmp = new Float64Array(K), tgt = new Float64Array(K);
    const f = new Float64Array(K), sell = new Uint8Array(K);
    for (let k = 0; k < K; k++) { v[k] = L * AA[base + k]; b[k] = v[k]; }
    St[0] = L; Nt[0] = L;
    const forza = a.rib, banda = a.banda || 0;
    for (let i = 1; i < n; i++) {
      const ri = base + i * K, rp = ri - K;
      for (let k = 0; k < K; k++) v[k] = v[k] * (1.0 + R[(i - 1) * K + k]);
      const vt = npSum(v, 0, K); Nt[i] = Nt[i - 1] + M;
      const totalPre = vt + M;
      for (let k = 0; k < K; k++) tmp[k] = Math.abs(AA[ri + k] - (vt > 0 ? v[k] / vt : 0.0));
      const turn = 0.5 * npSum(tmp, 0, K);
      let changed = false;
      for (let k = 0; k < K; k++) if (Math.abs(AA[ri + k] - AA[rp + k]) > eps) { changed = true; break; }
      const fin = i === n - 1;
      let fare = changed || fin;
      let rib = forza != null && !!forza[s + i] && !fare;
      // v0.20: le bande (come Tinky): una quota a oltre `banda` dal bersaglio, misurata prima del versamento
      if (banda > 0 && vt > 0 && !fare && !rib) for (let k = 0; k < K; k++) if (tmp[k] > banda) { rib = true; break; }
      fare = fare || rib;
      if (fin) {
        for (let k = 0; k < K; k++) tmp[k] = Math.max(0.0, v[k] - b[k]) * rate[k];
        const T = npSum(tmp, 0, K); tot[i] = T; St[i] = totalPre - T;
        for (let k = 0; k < K; k++) { v[k] = AA[ri + k] * St[i]; b[k] = v[k]; }
        // v0.21 (utente): la vendita finale serve a calcolare le tasse, non e' uno switch (fino alla v0.20 contava 1)
      } else if (fare) {
        for (let k = 0; k < K; k++) {
          tgt[k] = AA[ri + k] * totalPre; sell[k] = v[k] > tgt[k] + eps ? 1 : 0;
          f[k] = sell[k] ? (v[k] - tgt[k]) / (v[k] > eps ? v[k] : 1.0) : 0.0;
          tmp[k] = Math.max(0.0, f[k] * (v[k] - b[k])) * rate[k];
        }
        const T = npSum(tmp, 0, K);
        for (let k = 0; k < K; k++) if (sell[k]) { b[k] = b[k] * (1.0 - f[k]); v[k] = tgt[k]; }
        const sc = (changed || rib) ? spread * turn * totalPre : 0.0;
        St[i] = totalPre - T - sc;
        for (let k = 0; k < K; k++) {
          const vf = AA[ri + k] * St[i], ch = vf - v[k];
          b[k] = ch >= 0 ? b[k] + ch : (v[k] > eps ? b[k] * (vf / (v[k] > eps ? v[k] : 1.0)) : b[k]);
          v[k] = vf;
        }
        tot[i] = T; ach[i] = rib ? 0.0 : 1.0; rbl[i] = rib && turn > eps ? 1.0 : 0.0;   // un ribilanciamento senza scambi non conta
      } else {
        for (let k = 0; k < K; k++) { const buy = AA[ri + k] * M; v[k] = v[k] + buy; b[k] = b[k] + buy; }
        St[i] = npSum(v, 0, K);
      }
      sret[i] = St[i - 1] > 0 ? (vt - tot[i]) / St[i - 1] - 1.0 : 0.0;   // v0.20: senza capitale iniziale il primo mese non rende
    }
    if (a.avvio) for (let i = 0; i < n - 1; i++) if (a.avvio[s + i]) ach[i] = 0.0;
    return { St, Nt, tot, sret, ach, rbl, n, s, iB };
  }

  /* _fast_irr: bisezione con le stesse forbici mensili, Newton come ripiego. Quando il punto medio coincide con un
     estremo (due double contigui, ~58 giri su 80) lo stato non cambia piu': si esce, col risultato identico */
  function fastIrr(cf) {
    const n = cf.length, buf = new Float64Array(n);
    const npv = (x) => { const b = 1.0 + x; for (let t = 0; t < n; t++) buf[t] = cf[t] / Math.pow(b, t); return npSum(buf, 0, n); };
    for (const [lo0, hi0] of [[-0.05, 0.10], [-0.08, 0.15], [-0.02, 0.03]]) {
      let lo = lo0, hi = hi0, flo = npv(lo);
      const fhi = npv(hi);
      if (!(isFinite(flo) && isFinite(fhi)) || flo * fhi > 0) continue;
      for (let it = 0; it < 80; it++) {
        const mid = 0.5 * (lo + hi), fm = npv(mid);
        if (!isFinite(fm)) break;
        const fermo = mid === lo || mid === hi;
        if (flo * fm <= 0) hi = mid; else { lo = mid; flo = fm; }
        if (fermo) break;
      }
      return 0.5 * (lo + hi);
    }
    let r = 0.02;
    const de = new Float64Array(n);
    for (let it = 0; it < 60; it++) {
      const base = 1.0 + r;
      if (base <= 0.01) break;
      for (let t = 0; t < n; t++) { const disc = Math.pow(base, t); buf[t] = cf[t] / disc; de[t] = -t * cf[t] / (disc * base); }
      const nv = npSum(buf, 0, n), dv = npSum(de, 0, n);
      if (dv === 0 || !isFinite(nv) || !isFinite(dv)) break;
      let rn = r - nv / dv;
      if (!isFinite(rn)) break;
      rn = Math.max(Math.min(rn, 1.0), -0.9);
      if (Math.abs(rn - r) < 1e-12) { r = rn; break; }
      r = rn;
    }
    return r;
  }

  /* strategy_stats: IRR, drawdown sul NAV (ultimo mese al lordo della tassa finale), Sharpe, Sortino, cambi */
  function stats(B, p, M) {
    const n = p.n, cf = new Float64Array(n);
    for (let i = 0; i < n; i++) cf[i] = -M;
    cf[0] = -p.Nt[0]; cf[n - 1] = p.St[n - 1];
    const irr = (Math.pow(1 + fastIrr(cf), 12) - 1) * 100;
    const r = Float64Array.from(p.sret);
    if (n > 1 && p.St[n - 2] > 0) r[n - 1] += p.tot[n - 1] / p.St[n - 2];
    const e = new Float64Array(n - 1);
    let ne = 0, nav = 1.0, mx = 1.0, dd = 0.0;
    for (let i = 1; i < n; i++) {
      const ex = r[i] - B.R3[p.iB + p.s + i] / 100.0;
      if (isFinite(ex)) e[ne++] = ex;
      nav = nav * (1.0 + (isn(r[i]) ? 0.0 : r[i]));
      if (nav > mx) mx = nav;
      const x = nav / mx - 1.0;
      if (x < dd) dd = x;
    }
    const E = e.subarray(0, ne);
    let sh = NaN, so = NaN;
    if (ne) {
      const m = npMean(E), d2 = new Float64Array(ne), ng = new Float64Array(ne);
      for (let i = 0; i < ne; i++) { const x = E[i] - m; d2[i] = x * x; const y = Math.min(E[i], 0.0); ng[i] = y * y; }
      const sd = ne > 1 ? Math.sqrt(npSum(d2) / (ne - 1)) : NaN, dsd = Math.sqrt(npMean(ng));
      sh = sd && sd > 0 ? m / sd * Math.sqrt(12) : NaN;
      so = dsd && dsd > 0 ? m / dsd * Math.sqrt(12) : NaN;
    }
    return { irr, dd: dd * 100, sharpe: sh, sortino: so, sw: npSum(p.ach), rib: p.rbl ? npSum(p.rbl) : 0 };
  }

  /* v0.06 (catena JS, 24/11/2026): strategy_stats per intero, come le nuvole (p63 riga + aggregate_metrics):
     Final Sum, CAGR, IRR, drawdown sul NAV e del conto, drawdown e Ulcer sui rendimenti, mesi sott'acqua, % in difesa,
     deviazione standard, Sharpe, Sortino, Ulcer, cambi. flag = la colonna Flag dell'allocazione (o null) */
  function statsEstese(B, p, M, flag) {
    const x = stats(B, p, M), n = p.n, St = p.St;
    let mx = St[0], ddc = 0;
    const dds = new Float64Array(n), spl = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      if (St[i] > mx) mx = St[i];
      const d = (St[i] - mx) / mx; dds[i] = (d * 100) * (d * 100);
      if (d < ddc) ddc = d;
      if (i) spl[i] = (St[i] - St[i - 1]) / St[i - 1];
    }
    let nav = 1.0, mxr = 1.0, ddr = 0, uw = 0, uwMax = 0;
    const ddq = new Float64Array(n);
    for (let i = 0; i < n; i++) {                 // (1 + sret.fillna(0)).cumprod(): sret[0] = 0
      nav = nav * (1 + (isn(p.sret[i]) ? 0 : p.sret[i]));
      if (nav > mxr) mxr = nav;
      const d = (nav - mxr) / mxr; ddq[i] = (d * 100) * (d * 100);
      if (d < ddr) ddr = d;
      if (nav < mxr - 1e-9) { uw++; if (uw > uwMax) uwMax = uw; } else uw = 0;
    }
    let dif = 0;
    if (flag) for (let i = 0; i < n; i++) if (flag[p.s + i] === 1) dif++;
    const m = npMean(spl);
    const sq = new Float64Array(n);
    for (let i = 0; i < n; i++) { const y = spl[i] - m; sq[i] = y * y; }
    return Object.assign(x, {
      fin: St[n - 1], cagr: (Math.pow(St[n - 1] / St[0], 12 / n) - 1) * 100, dd_conto: ddc * 100, dd_ret: ddr * 100,
      underwater: uwMax, difesa: flag ? 100 * (dif / n) : 0.0, std: Math.sqrt(npSum(sq) / (n - 1)) * Math.sqrt(12) * 100,
      ulcer: Math.sqrt(npMean(dds)), ulcer_ret: Math.sqrt(npMean(ddq)),
    });
  }

  /* np.percentile(v, 100*q) con la regola 'linear' di numpy 2 (indice virtuale e _lerp), sui soli valori finiti come
     Series.quantile di pandas (che passa q*100 e numpy lo riporta a q) */
  function npQuantile(v, q) {
    const a = Array.from(v).filter((x) => !isn(x)).sort((x, y) => x - y), n = a.length;
    if (!n) return NaN;
    const qq = (q * 100) / 100, vi = n * qq + (1 + qq * (1 - 1 - 1)) - 1;
    let lo = Math.floor(vi), hi = lo + 1;
    if (vi >= n - 1) { lo = n - 1; hi = n - 1; } else if (vi < 0) { lo = 0; hi = 0; }
    const g = vi - Math.floor(vi), A = a[lo], Bv = a[hi], d = Bv - A;
    return g >= 0.5 ? Bv - d * (1 - g) : A + d * g;
  }
  /* aggregate_metrics: Mean, Min, Max, p10, p50, p90 di una metrica sulle finestre (i NaN si saltano, come pandas) */
  function aggrega(v) {
    const f = Array.from(v).filter((x) => !isn(x));
    if (!f.length) return { Mean: NaN, Min: NaN, Max: NaN, p10: NaN, p50: NaN, p90: NaN };
    return { Mean: npMean(Float64Array.from(f)), Min: Math.min(...f), Max: Math.max(...f),
             p10: npQuantile(f, 0.10), p50: npQuantile(f, 0.50), p90: npQuantile(f, 0.90) };
  }
  /* le finestre come compute_windowed_dist ma con tutte le misure: per ogni finestra l'oggetto di statsEstese */
  function finestreEstese(B, a, iB, L, M, tax, spread) {
    const out = [];
    for (let s = 0; s + 120 < a.n; s += 40) {
      const x = statsEstese(B, prorata(B, a, s, 121, L, M, tax, spread, iB), M, a.Flag || null);
      x.start = B.date[iB + s]; out.push(x);
    }
    return out;
  }

  /* compute_windowed_dist: 121 righe ogni 40 mesi, dall'allocazione che parte alla riga iB della base */
  function finestre(B, a, iB, L, M, tax, spread) {
    const out = { irr: [], dd: [], sh: [], so: [], sw: [], rb: [], start: [] };
    for (let s = 0; s + 120 < a.n; s += 40) {
      const x = stats(B, prorata(B, a, s, 121, L, M, tax, spread, iB), M);
      out.irr.push(x.irr); out.dd.push(x.dd); out.sh.push(x.sharpe); out.so.push(x.sortino); out.sw.push(x.sw); out.rb.push(x.rib);
      out.start.push(B.date[iB + s]);
    }
    return out;
  }

  /* v0.21 (29/11/2026, utente): la FOMO sulle finestre di 10 anni (121 righe ogni 40 mesi dalla riga iB, al massimo nw),
     ognuna con un versamento solo: i mesi in cui la strategia e' oltre 10 punti dietro l'S&P 500 comprato e tenuto nella
     stessa finestra, sui 12 mesi precedenti; l'ultimo mese al lordo della tassa finale, come il drawdown. Fino alla v0.20
     un percorso solo dal 1872, che senza ribilanciamento derivava per 154 anni */
  const lordo = (p) => { const v = Float64Array.from(p.St); v[p.n - 1] += p.tot[p.n - 1]; return v; };
  function fomoFinestre(B, a, iB, nw, tax, spread) {
    const S = statica4(a.n, [1, 0, 0, 0]);
    let c = 0, t = 0;
    const fc = [], ft = [];                         // v0.30: anche finestra per finestra, per le medie sui quarti del CAPE
    for (let s = 0, k = 0; s + 120 < a.n && k < nw; s += 40, k++) {
      const v = lordo(prorata(B, a, s, 121, LUMP, 0, tax, spread, iB)), vb = lordo(prorata(B, S, s, 121, LUMP, 0, tax, spread, iB));
      let c1 = 0, t1 = 0;
      for (let i = 12; i < 121; i++) { t1++; if (v[i] / v[i - 12] - vb[i] / vb[i - 12] < -0.10) c1++; }
      c += c1; t += t1; fc.push(c1); ft.push(t1);
    }
    return { fomo: quota(c, t), n: c, tot: t, fc, ft };
  }

  /* compute_frontier_windowed: gli 11 mix S&P 500 / bond sulle stesse finestre -> [finestra][mix] */
  const MIX = [[1, 0, 0, 0], [0.9, 0.1, 0, 0], [0.8, 0.2, 0, 0], [0.7, 0.3, 0, 0], [0.6, 0.4, 0, 0],
               [0.5, 0.5, 0, 0], [0.4, 0.6, 0, 0], [0.3, 0.7, 0, 0], [0.2, 0.8, 0, 0], [0.1, 0.9, 0, 0], [0, 1, 0, 0]];
  /* v0.38 (utente 08/12/2026, p206-p207): la frontiera segue il ribilanciamento della strategia, come in Tinky: R 0 mix
     mai ribilanciati (comprati e tenuti, la frontiera di prima), 1 ogni gennaio, 2 bande del 10% */
  function frontiera(B, iB, iF, L, M, tax, spread, R) {
    const n = iF - iB + 1, cols = MIX.map((w) => finestre(B, statica4(n, w, R | 0, B, iB), iB, L, M, tax, spread));
    const BDD = [], BIRR = [], BSH = [];            // v0.20: anche lo Sharpe, per la frontiera Sharpe fuori dal capitale di base
    for (let k = 0; k < cols[0].irr.length; k++) { BDD.push(cols.map((c) => c.dd[k])); BIRR.push(cols.map((c) => c.irr[k])); BSH.push(cols.map((c) => c.sh[k])); }
    return { BDD, BIRR, BSH };
  }

  /* inviluppo + iso_irr: l'involucro efficiente della frontiera e np.interp sopra */
  function inviluppo(dmix, rmix) {
    const o = dmix.map((x, i) => i).sort((p, q) => (dmix[q] - dmix[p]) || (p - q));   // argsort(-dd), stabile
    const d = o.map((i) => dmix[i]), r = o.map((i) => rmix[i]), k = [0];
    for (let j = 1; j < d.length; j++) if (r[j] > r[k[k.length - 1]]) k.push(j);
    return [k.map((i) => d[i]).reverse(), k.map((i) => r[i]).reverse()];
  }
  function interp(x, xp, fp) {                    // np.interp (compiled_base.c), senza le pendenze precalcolate
    const m = xp.length;
    if (isn(x)) return x;
    if (m === 1) return fp[0];
    if (x > xp[m - 1]) return fp[m - 1];
    if (x < xp[0]) return fp[0];
    let lo = 0, hi = m;                            // xp[j] <= x < xp[j+1]
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xp[mid] <= x) lo = mid; else hi = mid; }
    const j = lo;
    if (j === m - 1 || xp[j] === x) return fp[j];
    const slope = (fp[j + 1] - fp[j]) / (xp[j + 1] - xp[j]);
    let r = slope * (x - xp[j]) + fp[j];
    if (isn(r)) { r = slope * (x - xp[j + 1]) + fp[j + 1]; if (isn(r) && fp[j] === fp[j + 1]) r = fp[j]; }
    return r;
  }
  function isoIrr(dd, dmix, rmix) { const [d, r] = inviluppo(dmix, rmix); return interp(dd, d, r); }

  const TAX = [0.26, 0.125, 0.125, 0.26], SPREAD = 0.001, LUMP = 100000, MESE = 2000;
  /* v0.20: capitale, tasse e spread della barra laterale. La chiave e' vuota col capitale di base (100.000 + 2.000 al
     mese, tasse e spread 0,1%), cosi' cache e frontiere di prima restano le stesse */
  const chiaveParam = (L, M, tx, sp) => (L === LUMP && M === MESE && Math.abs(sp - SPREAD) < 1e-12 && tx.length === 4 && tx.every((x, i) => x === TAX[i])
    ? "" : "|" + [L, M, tx.join(","), sp].join("|"));
  /* v5.76: una finestra vinta e' migliore di oltre PARI: le parita' esatte (ultima cifra) non contano */
  const PARI = 1e-9;
  /* v0.38: il ribilanciamento in coda alla chiave della frontiera ("|R1", "|R2"); vuoto senza (la chiave di prima) */
  const chiaveR = (R) => (R | 0 ? "|R" + (R | 0) : "");
  const daFinestre = (psma) => ([1, 2].indexOf(Math.floor(psma / 100)) >= 0 ? "1970-01" : "1872-01");

  /* metriche_attiva: 44 finestre, eccesso iso, H1/H2, success rate, FOMO a 12 mesi (v0.21: sulle stesse finestre) */
  function metriche(B, cfg, opz) {
    return metricheAlloc(B, alloca(B, cfg, B.i1872, B.i_fine), daFinestre(cfg[6]), null, opz);
  }
  /* v0.06: le stesse metriche su un'allocazione gia' fatta (a dal 1872, da = inizio delle finestre), per le varianti che
     alloca non sa costruire (catena: settori al posto dei fattori). fF, la stessa allocazione dalla riga 0 per la FOMO sul
     percorso unico, dalla v0.21 non si usa (resta nella firma per la catena) */
  function metricheAlloc(B, a, da, fF, opz) {
    opz = opz || {};
    const i1872 = B.i1872, iF = B.i_fine;
    const sDa = Math.max(0, B.date.indexOf(da) - i1872), iB = i1872 + sDa;
    const aw = sottoAllocazione(a, sDa);
    // v0.20: opz.L, opz.M, opz.tasse, opz.spread (la barra laterale); la frontiera in cache per inizio e parametri
    const L = opz.L != null ? opz.L : LUMP, M = opz.M != null ? opz.M : MESE, tx = opz.tasse || TAX, sp = opz.spread != null ? opz.spread : SPREAD;
    const R = opz.R | 0, kf = da + chiaveParam(L, M, tx, sp) + chiaveR(R);   // v0.38: e il ribilanciamento
    const w = finestre(B, aw, iB, L, M, tx, sp);
    const fr = (opz.frontiere && opz.frontiere[kf]) || frontiera(B, iB, iF, L, M, tx, sp, R);
    if (opz.frontiere) opz.frontiere[kf] = fr;
    const stk = { irr: fr.BIRR.map((r) => r[0]) };   // l'S&P 500 delle finestre e' il primo mix della frontiera
    const n = Math.min(w.irr.length, fr.BDD.length);
    const irr = w.irr.slice(0, n), dd = w.dd.slice(0, n), iso = [], ex = [];
    for (let k = 0; k < n; k++) { iso.push(isoIrr(dd[k], fr.BDD[k], fr.BIRR[k])); ex.push(irr[k] - iso[k]); }
    const anni = w.start.slice(0, n).map((x) => +x.slice(0, 4));
    const h1 = ex.filter((x, k) => anni[k] < 1950), h2 = ex.filter((x, k) => anni[k] >= 1950);
    // v0.21: la FOMO sulle stesse finestre (fomoFinestre); fF, l'allocazione dalla riga 0 per il percorso unico, non serve piu'
    const F = opz.senzaFomo ? { fomo: NaN, n: 0, tot: 0, fc: null, ft: null } : fomoFinestre(B, aw, iB, n, tx, sp);
    const mi = npMean(irr), md = npMean(dd);
    return { irr: mi, dd: md, calmar: mi / Math.abs(md), irr_med: mediana(irr), dd_med: mediana(dd),
             sr_sp: quota(irr.filter((x, k) => x > stk.irr[k] + PARI).length, n), sr_iso: quota(ex.filter((x) => x > PARI).length, n),
             ecc_iso: npMean(ex), delta_ecc: Math.abs(npMean(h1) - npMean(h2)), switch: npMean(w.sw.slice(0, n)), ribil: npMean(w.rb.slice(0, n)),
             fomo12: F.fomo, fomo_n: F.n, fomo_tot: F.tot, sharpe: npNanmean(w.sh.slice(0, n)), sortino: npNanmean(w.so.slice(0, n)),
             f_irr: irr, f_dd: dd, f_ecc: ex, f_iso: iso, f_sw: w.sw.slice(0, n), f_rb: w.rb.slice(0, n), f_sh: w.sh.slice(0, n),
             f_so: w.so.slice(0, n), f_fomo_c: F.fc, f_fomo_t: F.ft, start: w.start.slice(0, n), stk: stk.irr.slice(0, n), frontiera: fr, a };
  }

  /* v0.30 (utente 07/12/2026, "cape su tutto come Tinky"): le metriche di metricheAlloc solo sulle finestre di una
     maschera (i quarti del CAPE alla partenza). Restano fuori Δ eccesso H1-H2 e le metriche non per finestra */
  function suFinestre(m, mk) {
    const sel = (x) => (x ? Array.from(x).filter((_, k) => mk[k]) : null);
    const irr = sel(m.f_irr), dd = sel(m.f_dd), ex = sel(m.f_ecc), stk = sel(m.stk), n = irr.length;
    if (!n) return null;
    const mi = npMean(irr), md = npMean(dd), fc = sel(m.f_fomo_c), ft = sel(m.f_fomo_t);
    const c = fc ? fc.reduce((a, b) => a + b, 0) : 0, t = ft ? ft.reduce((a, b) => a + b, 0) : 0;
    return { irr: mi, dd: md, calmar: mi / Math.abs(md), irr_med: mediana(irr), dd_med: mediana(dd),
             sr_sp: quota(irr.filter((x, k) => x > stk[k] + PARI).length, n), sr_iso: quota(ex.filter((x) => x > PARI).length, n),
             ecc_iso: npMean(ex), switch: npMean(sel(m.f_sw)), ribil: npMean(sel(m.f_rb)),
             fomo12: fc ? quota(c, t) : NaN, fomo_n: c, fomo_tot: t, sharpe: npNanmean(sel(m.f_sh)), sortino: npNanmean(sel(m.f_so)), n_finestre: n };
  }

  /* cfg_variante + div_di: la chiave di una variante della griglia (ROB10: gate_cash, pm 10, RSI 70/50, SMA 6,
     thr -0,28/0,06), parcheggio in T-bill o bond, pavimento in difesa, oro tattico, diversificatori */
  const ROB10 = { pm: 10, ri: 70, ro: 50, psm: 6, ti: -0.28, to: 0.06, cash: true };
  function cfgVariante(v) {
    const pk = v.parcheggio | 0, pv = v.pavimento | 0, o = v.oro | 0, bond = String(v.tipo_parcheggio || "").toLowerCase() === "bond";
    const norm = (x) => { const t = x[0] + x[1] + x[2] + x[3]; return t > 0 ? x.map((y) => y / t) : [1, 0, 0, 0]; };
    const ps = o > 0 ? 300 + 10 * Math.floor(o / 5) + 1 : 1;
    const k = [norm([100 - pk, bond ? pk : 0, bond ? 0 : pk, 0]), norm([pv, 100 - pv, 0, 0]), ROB10.ri, ROB10.ro, ROB10.pm, 3,
               ps, ROB10.psm, ROB10.ti, ROB10.to, true, ROB10.cash];
    const dv = [v.fac | 0, v.tf | 0, v.commodities | 0].concat(v.pav_comp ? [v.pav_comp | 0] : []);
    if (dv.some((x) => x)) k.push(dv);
    return k;
  }

  /* media_fissa_quote + mesi_dati_div: le quote medie reali della strategia dal 1872, sui mesi in cui esistono i dati di
     tutti i suoi diversificatori; soloInv = solo i mesi da investiti. Ordine di _FIX_COLS (S&P 500, bond, cash, oro,
     MOM, VAL, settori, commodities, TF) */
  function quoteMedie(B, cfg, soloInv) {
    const div = cfg.length > 12 ? cfg[12] : null;
    if (div && div[0] === "STATICA") return div.slice(1, 10);
    if (div && div[0] === "NUVOLA") {          // v0.10: i mesi coi dati di tutte le sue quote (l'oro dal 1970)
      const a = alloca(B, cfg, B.i1872, B.i_fine), n = a.n, o = B.i1872, i70 = B.date.indexOf("1970-01"), w = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      const ok = (i) => (!div[1] || B.div_has_tf[o + i] > 0) && (!div[2] || o + i >= i70) && (!div[3] || B.div_has_com[o + i] > 0 || B.div_coda[o + i] > 0) &&
        (!div[6] || B.div_ok_f[o + i] > 0) && (!div[7] || B.div_ok_set[o + i] > 0) && !(soloInv && a.AFlag[i] === 1);
      let c = 0;
      for (let i = 0; i < n; i++) if (ok(i)) { c++; for (let k = 0; k < 9; k++) w[k] += a.A[i * 9 + k]; }
      return w.map((x) => (c ? x / c : NaN));
    }
    const a = alloca(B, cfg, B.i1872, B.i_fine), n = a.n, o = B.i1872;
    const d = div && div.some((x) => x) ? [div[0] | 0, div[1] | 0, div[2] | 0, div[3] | 0] : [0, 0, 0, 0];
    const ok = new Uint8Array(n).fill(1);
    for (const [nome, on] of [["div_ok_f", d[0]], ["div_has_tf", d[1]], ["div_ok_set", d[3] & 1], ["div_has_com", d[2]]]) {
      if (!on) continue;
      for (let i = 0; i < n; i++) {
        const c = B[nome][o + i] > 0 || (nome === "div_has_com" && B.div_coda[o + i] > 0);
        if (!c) ok[i] = 0;
      }
    }
    if (soloInv) for (let i = 0; i < n; i++) if (a.AFlag[i] === 1) ok[i] = 0;
    const w = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    for (let k = 0; k < a.K; k++) {
      const v = [];
      for (let i = 0; i < n; i++) if (ok[i]) v.push(a.A[i * a.K + k]);
      w[k] = npMean(v);
    }
    return w;
  }
  /* cfg_statica: la stessa chiave col marcatore dell'allocazione statica (segnale tenuto, conta solo per psma).
     v0.20: rb, il ribilanciamento della statica (vedi allocaStatica), in coda al marcatore solo se non e' gennaio */
  function cfgStatica(cfg, w, rb) {
    const k = cfg.slice(0, 12);
    k[0] = [1, 0, 0, 0]; k[1] = [1, 0, 0, 0];
    return k.concat([["STATICA"].concat(w.slice(0, 9), rb == null ? [] : [rb])]);
  }

  /* la base: dal JSON del Python (null -> NaN) a Float64Array */
  function base(J) {
    const B = { date: J.date, i1872: J.i1872, i_fine: J.i_fine, COSTI_C: J.COSTI_C, Q_SET: J.Q_SET };
    for (const k in J) if (Array.isArray(J[k]) && k !== "date") B[k] = Float64Array.from(J[k], (x) => (x == null ? NaN : x));
    return B;
  }

  radice.Motore = { base, alloca, indicatori, macchina, prorata, stats, finestre, frontiera, inviluppo, interp, isoIrr, chiaveR,
                    metriche, rollingMean, ewmMean, rsi, npSum, npMean, fastIrr, statica4, sottoAllocazione, daFinestre,
                    cfgVariante, quoteMedie, cfgStatica, TAX, SPREAD, LUMP, MESE, PARI,
                    statsEstese, finestreEstese, npQuantile, aggrega, mediana, rendimentiDiv, metricheAlloc, oroTattico, fomoFinestre, suFinestre,
                    cfgNuvola, eNuvola, allocaNuvola, statoNuvola, chiaveParam, BANDA, MIX };
})(typeof module !== "undefined" ? module.exports : self);
