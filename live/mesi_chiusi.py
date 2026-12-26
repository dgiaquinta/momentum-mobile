"""I mesi chiusi per «Andamento» (26/12/2026): la strategia decide a fine mese e il mese chiuso non cambia piu'. La Live invece rifa' ogni sera gli ultimi dieci anni a partire dal
giorno dell'ultima chiusura (mesi ad ancora mobile), e la resa a 5Y e 10Y del paniere si spostava anche a prezzi fermi. Qui le righe di base.js dei mesi di calendario dopo la fine
dello storico, con le stesse formule di aggiorna_live.py, piu' quella del mese in corso coi soli segnali. Usa le serie che la Live ha appena salvato (live/serie): non scarica niente.
Una riga scritta non si riscrive: di un mese chiuso si completano i rendimenti, i segnali restano quelli decisi alla fine del mese prima. Un mese e' chiuso quando l'S&P 500 ha una
seduta del mese dopo. Se mancano dati si esce con 1 e resta il file di prima.
  python mesi_chiusi.py --live live/aggiorna_live.py --storico live/market_US_close_v3.csv --base dati/base.js --uscita dati_m/live/mesi.json [--fino AAAA-MM-GG, per le prove]"""
import argparse, contextlib, importlib.util, io, json, os, sys
import pandas as pd

A = argparse.ArgumentParser(); [A.add_argument("--" + x, required=True) for x in ("live", "storico", "base", "uscita")]; A.add_argument("--fino"); A = A.parse_args()
sp_ = importlib.util.spec_from_file_location("al", A.live); al = importlib.util.module_from_spec(sp_); sp_.loader.exec_module(al)
al.GUASTI.update({"yahoo:*", "fred:*"})   # solo le serie salvate
DECISI = ("gate_q", "gate_cash", "oro_on", "div_s_com")   # i segnali del mese, decisi alla fine del mese prima


def esci(m): print("MESI CHIUSI NON AGGIORNATI: " + m); sys.exit(1)


def mesi_fissi(storico, sp, d10, d3, cpi, oggi, oro=None):
    """al posto di aggiorna_live.mesi_mobili: lo storico intero e i mesi di calendario che lo seguono, fino a oggi (fine mese)"""
    righe, idx, bordi, mesi, mc = [], [], [], [], []
    for p in pd.period_range(storico.index[-1].to_period("M") + 1, oggi.to_period("M"), freq="M"):
        a0, a1, m = (p - 1).end_time.normalize(), p.end_time.normalize(), p.to_timestamp(); w = sp[(sp.index > a0) & (sp.index <= a1)]; h = storico.iloc[-1]
        if len(w) < 15: esci("poche sedute in %s (%d)" % (p, len(w)))
        righe.append({"Price": float(w.iloc[-1]), "Dividend": h["Dividend"], "Earnings": h["Earnings"], "CPI": float(cpi.loc[:m].iloc[-1]), "Interest Rates 10Y": float(d10.loc[:a1].iloc[-1]),
                      "Interest Rates 3M": float(d3.loc[:a1].iloc[-1]), "Gold": float(oro.loc[:a1].iloc[-1])})
        idx.append(a1); bordi.append((a0, a1)); mesi.append(m); mc.append(cpi.loc[:m].index[-1])
    return pd.concat([storico, pd.DataFrame(righe, index=pd.DatetimeIndex(idx, name=storico.index.name))[storico.columns]]), bordi, mesi, mc


al.mesi_mobili = mesi_fissi; serie = os.path.join(os.path.dirname(os.path.abspath(A.storico)), "serie")
sp = al.leggi_salvata(serie, "sp"); ult = min(sp.index[-1], pd.Timestamp(A.fino)) if A.fino else sp.index[-1]; M = ult.to_period("M") - 1   # l'ultimo mese chiuso
out = io.StringIO()
with contextlib.redirect_stdout(out):
    r = al.costruisci(argparse.Namespace(storico=A.storico, base=A.base, oggi=str(M.end_time.date()), cache=None, oro_lbma=None, com_storico=False, serie=serie))
c = r["coda"]; c["date"] = [str(p) for p in pd.period_range(pd.Period(r["base_fine"], "M") + 1, M + 1, freq="M")]; n = len(c["date"])
if any(len(v) != n for v in c.values()): esci("righe diverse fra le colonne")
if any(x["livello"] > 2 for x in r["salute"]["serie"].values()) or any("spento" in x or "resta l'ultimo" in x for x in r["avvisi"]): esci("manca una serie: " + "; ".join(r["avvisi"])[:300])
if any(x is None for k, v in c.items() for x in v): esci("valori vuoti: " + ", ".join(k for k, v in c.items() if None in v))
R = lambda x: x if isinstance(x, str) else float("%.8g" % x)
c = {k: [R(x) for x in v] for k, v in c.items()}
try: prima = json.load(open(A.uscita, encoding="utf-8"))
except (OSError, ValueError): prima = None
if prima and prima["base_fine"] == r["base_fine"]:
    P = prima["coda"]; k0 = len(P["date"])
    if k0 >= n: print("mesi chiusi fino a %s: invariati" % P["date"][-2]); sys.exit(0)
    for k in c: c[k][:k0 - 1] = P[k][:-1]            # i mesi gia' chiusi
    for k in DECISI: c[k][k0 - 1] = P[k][-1]         # e i segnali del mese appena chiuso, decisi un mese fa
O = {"base_fine": r["base_fine"], "coda": c}
os.makedirs(os.path.dirname(os.path.abspath(A.uscita)), exist_ok=True); open(A.uscita + ".tmp", "w", encoding="utf-8").write(json.dumps(O, separators=(",", ":"), allow_nan=False)); os.replace(A.uscita + ".tmp", A.uscita)
print("mesi chiusi fino a %s, segnali di %s, %.1f KB" % (c["date"][-2], c["date"][-1], os.path.getsize(A.uscita) / 1024))
