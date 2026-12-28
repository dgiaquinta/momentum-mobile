"""I valori giornalieri dei fondi per «Andamento» della mobile (28/12/2026, utente: scheda "Sì, in tutti i periodi"): con questi il telefono calcola volatilita' e drawdown di qualsiasi
strategia. Due file in dati_m/fondi:
  giorni_base.json   lo storico, circa 10 anni, scritto una volta e poi fermo;
  giorni.json        le sedute dopo la fine dello storico, riscritte ogni sera (in media 0,1 KB per seduta).
Formato: k = i fondi, g = i giorni di calendario da una seduta alla precedente, f = per fondo le variazioni del logaritmo del valore in decimillesimi (arrotondato il livello, non la variazione:
gli scarti non si sommano). giorni.json parte da «dal», che deve essere la «fine» dello storico: li' la scala e' la stessa per costruzione.
La sera (senza --riunisci) legge il file temporaneo di fondi_live.py (--giorni) e, prima di scrivere, controlla che lo storico combaci coi prezzi riscaricati adesso: per ogni fondo, sulle sedute
in comune, il valore rispetto alla fine dello storico deve essere uguale entro lo 0,3% in almeno il 98% dei giorni. Un frazionamento corretto male, un fondo simile cambiato o un prezzo sbagliato
proprio alla fine lo spostano ovunque: allora non scrive, esce con 1 e resta il file di prima. Rimedio a mano, dopo aver guardato: --riunisci.
Riunione: quando le sedute nuove sono 250 (circa una volta l'anno), se il controllo torna, lo storico si riscrive da solo con tutti i 10 anni e giorni.json riparte vuoto.
  python giorni_fondi.py --giorni TEMP.json --fondi fondi.json --cartella dati_m/fondi [--riunisci]"""
import argparse, datetime as dt, json, math, os, sys
p = argparse.ArgumentParser(); [p.add_argument("--" + x, required=True) for x in ("giorni", "fondi", "cartella")]; p.add_argument("--riunisci", action="store_true"); A = p.parse_args()
MASSIMO, SC = 250, 1e4


def esci(m): print("GIORNI NON AGGIORNATI: " + m); sys.exit(1)


def leggi(f): return json.load(open(f, encoding="utf-8"))


D = lambda s: dt.date.fromisoformat(s)


def codifica(g, f, k):
    """g = sedute, la prima e' il riferimento"""
    o = {"k": k, "g": [(D(b) - D(a)).days for a, b in zip(g, g[1:])], "f": []}
    for x in k:
        L = [round(SC * math.log(v / f[x][0])) for v in f[x]]; o["f"].append([b - a for a, b in zip(L, L[1:])])
    return o


def scrivi(nome, o):
    f = os.path.join(A.cartella, nome); t = json.dumps(o, separators=(",", ":"))
    if os.path.exists(f) and open(f, encoding="utf-8").read() == t: return "invariato"
    open(f + ".tmp", "w", encoding="utf-8").write(t); os.replace(f + ".tmp", f); return "scritto, %.1f KB" % (len(t) / 1024)


try:
    N, FO = leggi(A.giorni), leggi(A.fondi); g, f, k = N["g"], N["f"], sorted(N["f"])
    if N["fine"] != FO["fine"] or g[-1] != N["fine"]: esci("giorni al %s, fondi.json al %s" % (N["fine"], FO["fine"]))
    if k != sorted(FO["f"]): esci("i fondi non sono quelli di fondi.json")
    if any(b <= a for a, b in zip(g, g[1:])) or any(len(f[x]) != len(g) or not all(isinstance(v, (int, float)) and 0 < v < 1e6 for v in f[x]) for x in k): esci("valori mancanti o sbagliati")
    grandi = ["%s %s" % (x, g[i + 1]) for x in k for i in range(len(g) - 1) if abs(f[x][i + 1] / f[x][i] - 1) > .3]
    if grandi: esci("salti oltre il 30%: " + ", ".join(grandi[:5]))
    B = os.path.join(A.cartella, "giorni_base.json"); riunisci = A.riunisci
    if not riunisci:
        b = leggi(B)
        if b["k"] != k: esci("i fondi dello storico sono cambiati: serve --riunisci")
        if b["fine"] not in g: esci("la fine dello storico (%s) non e' fra le sedute scaricate" % b["fine"])
        d, bg = D(b["da"]), [b["da"]]
        for x in b["g"]: d += dt.timedelta(days=x); bg.append(str(d))
        if bg[-1] != b["fine"]: esci("lo storico e' rotto: le sedute finiscono il " + bg[-1])
        pos, i0 = {x: i for i, x in enumerate(g)}, g.index(b["fine"]); male = []
        for x, df in zip(k, b["f"]):
            if len(df) != len(b["g"]): esci("lo storico e' rotto: " + x)
            L, s = [0], 0
            for y in df: s += y; L.append(s)
            sc = [abs((L[i] - L[-1]) / SC - math.log(f[x][pos[q]] / f[x][i0])) for i, q in enumerate(bg) if q in pos]
            if len(sc) < 1000 or sum(y > .003 for y in sc) > .02 * len(sc): male.append("%s (%d giorni su %d, fino a %.1f%%)" % (x, sum(y > .003 for y in sc), len(sc), 100 * max(sc)))
        if male: esci("lo storico non combacia coi prezzi di oggi: " + "; ".join(male))
        riunisci = len(g) - 1 - i0 >= MASSIMO
    if riunisci:
        e1 = scrivi("giorni_base.json", {"da": g[0], "fine": g[-1], **codifica(g, f, k)}); i0 = len(g) - 1
    e2 = scrivi("giorni.json", {"dal": g[i0], "fine": g[-1], **codifica(g[i0:], {x: f[x][i0:] for x in k}, k)})
    print("giorni al %s: %s%d sedute nuove, giorni.json %s" % (g[-1], "storico riunito (%d sedute, %s), " % (len(g), e1) if riunisci else "", len(g) - 1 - i0, e2))
except SystemExit: raise
except Exception as e: esci("%s: %s" % (type(e).__name__, e))
