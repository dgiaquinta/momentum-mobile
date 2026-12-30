"""v6 (30/12/2026, utente: "Oggi invece non si è aggiornata al 29"): la mattina del 30/12 Yahoo aveva vuota la barra del 29/12 di tutti i fondi europei, col prezzo di chiusura gia' nei
metadati della stessa risposta. Ora, se la barra dell'ultima seduta e' vuota o manca, vale quel prezzo (regularMarketPrice), ma solo se l'ultimo scambio (regularMarketTime) e' di quel
giorno, la borsa e' chiusa (la regola 2) e la valuta e' quella giusta; poi passa per gli stessi filtri degli altri. Quando la barra si riempie vale la barra. Il cambio resta com'era.
Prima, v5 (28/12/2026): i prezzi sbagliati di Yahoo nei giorni senza scambi. XDWD.MI fra il 2016 e l'estate 2017 ha, a volume zero, prezzi del 4-7% troppo alti: anche il 23/12/2016, inizio dei
10 anni, e la resa dell'MSCI World a 10 anni usciva troppo bassa. Ora, per i fondi azionari e prima degli ultimi 60 giorni, un prezzo a volume zero lontano piu' del 2,5% da quello che
direbbero l'ultimo scambio vero e la mediana degli altri fondi azionari si sostituisce con questa stima. UETW vale dal 2021 (fondi_linee_v4.json): prima aveva settimane di prezzi fermi.
Prima, v4 (28/12/2026, utente: volatilita' e drawdown in Andamento, "A ovunque: solo numeri"): con --giorni FILE scrive anche, FUORI dal repository, i valori giornalieri dei fondi dall'inizio
dei 10 anni, gia' uniti coi fondi simili: li legge rischio_v1.js e poi spariscono con la macchina dell'Action. fondi.json e' identico alla v3; se quel file non viene, fondi.json resta buono.
Prima, v3: I prezzi serali dei fondi della pagina ETF e di «Andamento» della mobile, v3 (26/12/2026, utente: "non dobbiamo salvare tutto lo storico di questi fondi [...] basta
aggiornare i valori singolari dei diversi selettori 1D, 1W, 1M ecc, cosi' i file rimangono leggeri"). Passo a parte dell'Action, dopo la Live: se sbaglia, la Live e' gia' pubblicata e
resta il file della sera prima. Solo libreria standard di Python. Ogni sera scarica da Yahoo dieci anni di prezzi, li usa in memoria e li butta; scrive un file solo, fondi.json:
  fine, da {periodo: giorno d'inizio}, eurusd, prezzi {linea: chiusura, o [chiusura, giorno] se e' di un'altra sera}, anc = l'ultimo fine mese gia' dentro le pagine, me = i fine mese
  chiusi dopo; per fondo s = il prezzo all'inizio di ogni periodo, a = quello del giorno anc, m = quelli di me, tutti divisi per l'ultimo prezzo e coi proventi: la resa e' 1/s - 1.
Regole (le stesse della v1): (1) l'ultima seduta e' l'ultima in cui TUTTI i fondi hanno una chiusura buona; (2) la barra di oggi non vale prima delle 18 della sua borsa; (3) i prezzi
sbagliati non entrano: un salto oltre il 6% che rientra, o l'ultimo prezzo se salta oltre il 6% da solo (si aspetta la sera dopo: se resta e' vero), o due borse dello stesso fondo lontane
oltre il 2,5% negli ultimi 60 giorni; (4) 1D solo se fra le ultime due sedute non ne manca una; (5) controlli finali: se uno non torna non si scrive niente e si esce con 1.
Prima della nascita di un fondo: la chiusura del fondo simile in quel giorno (scaricata anche lei e buttata), agganciata con una costante a un giorno fisso (fondi_linee.json,
"simili"); se il simile non arriva, riserva: un suo valore al mese ("prima"), uniti colla forma della linea gemella dove c'e', se no in linea retta.
  python fondi_live.py --linee live/fondi_linee.json --uscita dati_m/fondi/fondi.json [--cartella DIR (risposte salvate, per le prove)] [--adesso ISO UTC]"""
import argparse, calendar, datetime as dt, json, math, os, sys, time, urllib.parse, urllib.request
from bisect import bisect_right
from concurrent.futures import ThreadPoolExecutor
from statistics import median

A = argparse.ArgumentParser(); [A.add_argument("--" + x, required=True) for x in ("linee", "uscita")]; [A.add_argument("--" + x) for x in ("cartella", "adesso", "salva", "giorni")]
A = A.parse_args(); ORA = dt.datetime.fromisoformat(A.adesso) if A.adesso else dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
G = dt.date.fromisoformat; FX = "EURUSD=X"; GG = dt.timedelta


def esci(m): print("FONDI NON AGGIORNATI: " + m); sys.exit(1)


VOL = {}   # i giorni con scambi, per linea
META = {}   # v6: le linee col prezzo dell'ultima seduta preso dai metadati


def scarica(sim, dal):
    """[(giorno, chiusura coi proventi, chiusura)] e i giorni in cui la borsa ha una barra, anche vuota (Yahoo a volte ha la seduta senza prezzo)"""
    err = ""
    for giro in range(1 if A.cartella else 4):
        try:
            if A.cartella: b = open(os.path.join(A.cartella, sim.replace("=", "_") + ".json"), encoding="utf-8").read()
            else:
                u = "https://query%d.finance.yahoo.com/v8/finance/chart/%s?period1=%d&period2=%d&interval=1d&includeAdjustedClose=true" % (2 - giro % 2, urllib.parse.quote(sim), calendar.timegm(dal.timetuple()), int(time.time()))
                b = urllib.request.urlopen(urllib.request.Request(u, headers={"User-Agent": "Mozilla/5.0"}), timeout=20).read().decode()
                if A.salva: open(os.path.join(A.salva, sim.replace("=", "_") + ".json"), "w", encoding="utf-8").write(b)
            j = json.loads(b)["chart"]["result"][0]; m = j["meta"]; off = m.get("gmtoffset", 0); q = j["indicators"]["quote"][0]["close"]; VOL[sim] = set(); vo = j["indicators"]["quote"][0].get("volume") or []; a = (j["indicators"].get("adjclose") or [{}])[0].get("adjclose") or q
            if sim != FX and m["currency"] != VAL.get(sim, "EUR"): raise ValueError("valuta " + m["currency"])
            loc = ORA + dt.timedelta(seconds=off); R, B = {}, set()
            for i, (t, x, c) in enumerate(zip(j["timestamp"], a, q)):
                g = (dt.datetime(1970, 1, 1) + dt.timedelta(seconds=t + off)).date()
                if g > loc.date() or g == loc.date() and loc.hour < 18: continue
                B.add(g)
                if x and c and x > 0 and c > 0:
                    R[g] = (x, c)
                    if i < len(vo) and vo[i]: VOL[sim].add(g)
            if not R: raise ValueError("nessun prezzo")
            tm, pm = m.get("regularMarketTime"), m.get("regularMarketPrice")   # v6: la barra dell'ultima seduta e' vuota o manca
            if sim != FX and tm and pm and pm > 0:
                g = (dt.datetime(1970, 1, 1) + dt.timedelta(seconds=tm + off)).date()
                if g > max(R) and (g < loc.date() or g == loc.date() and loc.hour >= 18): R[g] = (pm, pm); B.add(g); META[sim] = g
            return R, B
        except Exception as e: err = str(e)[:90]; time.sleep(0 if A.cartella else 1 + giro)
    print("  %s non scaricato: %s" % (sim, err)); return {}, set()


L = json.load(open(A.linee, encoding="utf-8")); FO = L["fondi"]; ANC = G(L["anc"]); K = sorted(FO)
prima = json.load(open(A.uscita, encoding="utf-8")) if os.path.exists(A.uscita) else None
VAL = {z["s"]: z["v"] for x in FO.values() for z in x.get("simili", [])}; SIM = sorted({x["linea"] for x in FO.values()} | set(L["prezzi"]) | {L["cal"]} | {z["s"] for x in FO.values() for z in x.get("simili", [])}) + [FX]; DAL = dt.date(ORA.year - 10, ORA.month, 1) - GG(days=45)
with ThreadPoolExecutor(4) as E: Y = dict(zip(SIM, E.map(lambda s: scarica(s, DAL), SIM)))
print("scaricate %d linee su %d" % (sum(bool(r) for r, _ in Y.values()), len(SIM)))
if not any(r for r, _ in Y.values()): esci("Yahoo non risponde")
for g in sorted(set(META.values())): print("  %s: barra vuota, prezzo dai metadati per %s" % (g, ", ".join(s for s in SIM if META.get(s) == g)))

# ---- (3) i prezzi sbagliati ----
gemelle = {}
for a, b in L["coppie"]: gemelle[a], gemelle[b] = b, a
AZ = [x["linea"] for x in FO.values() if x["az"]]; RE = ORA.date() - GG(days=60); q = {}
for s in AZ:
    r = Y[s][0]; dd = sorted(r)
    for a, b in zip(dd, dd[1:]): q.setdefault(b, []).append(r[b][0] / r[a][0] - 1)
med = {d: median(x) for d, x in q.items() if len(x) >= 5}; C = {}
# v5: a volume zero, il prezzo atteso dall'ultimo scambio (o dal primo dopo) e dalla mediana dei fondi azionari
q2, cum, t = {}, {}, 0.   # mediana dei soli fondi con scambi veri quel giorno e il giorno prima (nelle feste di Francoforte Yahoo ha prezzi finti per tutti i fondi di Xetra)
for s in AZ:
    r = Y[s][0]; dd = sorted(r); V = VOL.get(s, ())
    for a, b in zip(dd, dd[1:]):
        if a in V and b in V: q2.setdefault(b, []).append(math.log(r[b][0] / r[a][0]))
for d in sorted(q2):
    if len(q2[d]) >= 3: t += median(q2[d]); cum[d] = t
for s in AZ:
    r = Y[s][0]; tr = [d for d in sorted(r) if d in VOL.get(s, ()) and d in cum]; n = 0
    if not tr: continue
    for d in sorted(r):
        if d in VOL[s] or d >= RE or d not in cum: continue
        i = bisect_right(tr, d) - 1; z = tr[max(i, 0)]; f = r[z][0] * math.exp(cum[d] - cum[z]) / r[d][0]
        if abs(math.log(f)) > .025: r[d] = (r[d][0] * f, r[d][1] * f); n += 1
    if n: print("  %s: %d prezzi senza scambi rifatti" % (s, n))
for s, (r, _) in Y.items():
    ok, dd, a = {}, sorted(r), None
    for i, d in enumerate(dd):
        x = r[d][0]; b = r[dd[i + 1]][0] if i + 1 < len(dd) else None; no = ""
        if a and abs(x / a - 1) > .06 and abs(x / a - 1 - med.get(d, 0)) > .04:
            if b and abs(x / b - 1) > .06 and abs(b / a - 1) < .03: no = "salto che rientra"
            elif not b: no = "salto da confermare"
        g = gemelle.get(s); y = Y[g][0].get(d) if g and d >= RE else None
        if not no and y and abs(r[d][1] / y[1] - 1) > .025: no = "lontano dall'altra borsa (%s)" % g
        if no: d >= RE and print("  scartato %s %s %.2f: %s" % (s, d, r[d][1], no))
        else: ok[d] = r[d]; a = x
    C[s] = ok
F = {k: C[FO[k]["linea"]] for k in K}
if not all(F.values()): esci("senza prezzi: " + ", ".join(k for k in K if not F[k]))

# ---- (1) le sedute: negli ultimi 60 giorni quelle di tutti, prima quelle di Xetra ----
CAL = sorted({d for d in C[L["cal"]] if d < RE} | {d for d in set.intersection(*map(set, F.values())) if d >= RE}); fine = CAL[-1]; su = lambda d: CAL[bisect_right(CAL, d) - 1]
if fine < RE: esci("nessuna seduta comune negli ultimi 60 giorni")
ultima = max(d for r in F.values() for d in r)
if ultima > fine: print("  il %s manca a: %s" % (ultima, ", ".join(k for k in K if ultima not in F[k])))
if prima and str(fine) < prima["fine"]: esci("la data torna indietro, dal %s al %s" % (prima["fine"], fine))
ORD = {s: sorted(r) for s, r in C.items()}


def pr(s, d, largo=7):
    """il prezzo coi proventi della linea quel giorno, o l'ultimo prima (al massimo una settimana)"""
    v = ORD[s]; i = bisect_right(v, d) - 1
    return C[s][v[i]][0] if i >= 0 and (d - v[i]).days <= largo else None


RIS = set()   # i fondi per cui e' servita la riserva mensile


def val(k, d):
    x = FO[k]; s = x["linea"]
    if "dal" not in x or d >= G(x["dal"]): return pr(s, d)
    for z in x.get("simili", []):
        if d >= G(z["dal"]):
            q = lambda y: (pr(z["s"], y) or 0) / ((pr(FX, y) or 1e9) if z["fx"] else 1); a, b, f0 = q(d), q(G(z["g"])), pr(s, G(x["da0"]))
            if a and b and f0: return f0 * z["c"] * a / b
            RIS.add((k, z["s"])); break
    P = x["prima"]; A0 = G(x["da0"]); N = sorted([(G(z), y) for z, y in P.items()] + [(A0, 1.)]); f0 = pr(s, A0); i = bisect_right([z for z, _ in N], d) - 1
    if i < 0 or not f0: return None
    (d0, v0) = N[i]
    if d0 == d: return f0 * v0
    d1, v1 = N[i + 1]; g = x.get("gemella", ""); q = (lambda z: (pr(g.rstrip("$"), z) or 0) * (pr(FX, z) or 0 if g[-1] == "$" else 1)) if g else (lambda z: 1.)
    g0, gd, g1 = q(d0), q(d), q(d1)
    if not (g0 and gd and g1): g0 = gd = g1 = 1.
    t = (d - d0).days / (d1 - d0).days; return f0 * gd / g0 * v0 * (v1 / v0 * g0 / g1) ** t


def meno(d, mesi):
    m = d.year * 12 + d.month - 1 - mesi; a, m = divmod(m, 12); return dt.date(a, m + 1, min(d.day, calendar.monthrange(a, m + 1)[1]))


ap = {d for d in set().union(*(Y[FO[k]["linea"]][1] for k in K)) if d > CAL[-2] and 2 * sum(d in Y[FO[k]["linea"]][1] for k in K) >= len(K)}
uno = not [d for d in ap if d < fine] and (fine - CAL[-2]).days <= 6
da = {"1W": su(fine - GG(days=7)), "1M": su(meno(fine, 1)), "YTD": su(dt.date(fine.year - 1, 12, 31)), "1Y": su(meno(fine, 12)), "5Y": su(meno(fine, 60)), "10Y": su(meno(fine, 120))}
if uno: da = {"1D": CAL[-2], **da}
me, m = [], (ANC.year + ANC.month // 12, ANC.month % 12 + 1)
while m < (fine.year, fine.month): me.append(su(dt.date(m[0], m[1], calendar.monthrange(*m)[1]))); m = (m[0] + m[1] // 12, m[1] % 12 + 1)
O = {"fine": str(fine), "da": {q: str(d) for q, d in da.items()}, "anc": str(ANC), "me": [str(d) for d in me], "f": {}}
for k in K:
    u = val(k, fine); x = [val(k, d) for d in (*da.values(), ANC, *me)]
    if not u or not all(x): esci("%s: manca un prezzo del passato" % k)
    x = [round(y / u, 6) for y in x]; n = len(da); O["f"][k] = {"s": x[:n], "a": x[n], "m": x[n + 1:]}

if RIS: print("  riserva mensile per", ", ".join("%s (manca %s)" % x for x in sorted(RIS)))

# ---- le chiusure per «Cosa comprare» ----
O["prezzi"] = {}
for s in L["prezzi"]:
    c = C[s].get(fine); g = gemelle.get(s); y = ((prima or {}).get("prezzi") or {}).get(s)
    if not c and prima and prima["fine"] == str(fine) and y: O["prezzi"][s] = y; continue
    c = c or (C[g].get(fine) if g else None)   # l'altra borsa dello stesso fondo
    if c: O["prezzi"][s] = round(c[1], 3)
    elif y: O["prezzi"][s] = y if isinstance(y, list) else [y, prima["fine"]]
    else: esci("%s: nessuna chiusura del %s" % (s, fine))
fxd = [d for d in C[FX] if d <= fine]; O["eurusd"] = round(C[FX][max(fxd)][1], 4) if fxd else (prima or {}).get("eurusd")

# ---- (5) i controlli ----
if not O["eurusd"] or not .8 < O["eurusd"] < 1.6: esci("cambio %s" % O["eurusd"])
if da["10Y"] < DAL or (fine - da["1W"]).days > 14: esci("date dei periodi")
iw = list(da).index("1W")
for k, x in O["f"].items():
    if not all(.05 < y < 20 for y in (*x["s"], x["a"], *x["m"])) or uno and abs(1 / x["s"][0] - 1) > .15 or abs(1 / x["s"][iw] - 1) > .3: esci("%s fuori dai limiti" % k)
    if prima and prima["anc"] == O["anc"] and k in prima["f"]:   # le rese di ieri sera devono tornare: se Yahoo riscrive il passato di oltre il 2% ci si ferma
        z = val(k, ANC) / val(k, G(prima["fine"])) / prima["f"][k]["a"] - 1
        if abs(z) > .02: esci("%s: Yahoo ha cambiato il passato del %+.1f%%" % (k, 100 * z))
nu = lambda y: y[0] if isinstance(y, list) else y
for s, y in O["prezzi"].items():
    v = ((prima or {}).get("prezzi") or {}).get(s)
    if nu(y) <= 0 or v and (fine - G(prima["fine"])).days < 10 and abs(nu(y) / nu(v) - 1) > .3: esci("prezzo di %s: %s" % (s, y))


def uguale(a, b):
    """la stessa chiusura: arrotondamenti e ultimi decimali di Yahoo non fanno una versione nuova"""
    if isinstance(a, dict): return isinstance(b, dict) and list(a) == list(b) and all(uguale(a[k], b[k]) for k in a)
    if isinstance(a, list): return isinstance(b, list) and len(a) == len(b) and all(map(uguale, a, b))
    return a == b or isinstance(a, (int, float)) and isinstance(b, (int, float)) and abs(a / b - 1) < 2e-5


if prima and prima["fine"] == O["fine"]:
    if "1D" in prima["da"] and not uno or prima["da"].get("1D") == O["da"].get("1D") and uguale({k: v for k, v in O.items() if k != "eurusd"}, {k: v for k, v in prima.items() if k != "eurusd"}): O = prima
if O is not prima:
    os.makedirs(os.path.dirname(os.path.abspath(A.uscita)), exist_ok=True); open(A.uscita + ".tmp", "w", encoding="utf-8").write(json.dumps(O, separators=(",", ":"))); os.replace(A.uscita + ".tmp", A.uscita)
print("fondi al %s, 1D %s, fondi.json %s, %.1f KB" % (O["fine"], "dal " + O["da"]["1D"] if "1D" in O["da"] else "spento", "invariato" if O is prima else "scritto", os.path.getsize(A.uscita) / 1024))

# ---- v4: i valori giornalieri per volatilita' e drawdown, in un file temporaneo ----
if A.giorni:
    try:
        if O["fine"] != str(fine): raise ValueError("fine %s, prezzi al %s" % (O["fine"], fine))
        gg = [d for d in CAL if d >= G(O["da"]["10Y"])]; f = {k: [val(k, d) for d in gg] for k in K}
        vuoti = [k for k in K if not all(f[k])]
        if RIS: raise ValueError("manca un fondo simile (la riserva mensile non ha i giorni): " + ", ".join("%s (%s)" % x for x in sorted(RIS)))
        if vuoti: raise ValueError("giorni senza prezzo: " + ", ".join(vuoti))
        open(A.giorni, "w", encoding="utf-8").write(json.dumps({"fine": O["fine"], "g": [str(d) for d in gg], "f": {k: [float("%.7g" % (x / v[-1])) for x in v] for k, v in f.items()}}, separators=(",", ":")))
        print("valori giornalieri: %d sedute, %d fondi (file temporaneo)" % (len(gg), len(f)))
    except Exception as e: print("VALORI GIORNALIERI NON SCRITTI: " + str(e))
