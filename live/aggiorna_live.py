#!/usr/bin/env python3
"""I DATI DELLA LIVE, ogni sera dopo la chiusura di Wall Street (11/12/2026, tappa 1; v2 per la GitHub Action).

v9 (19/12/2026): nelle serie salvate un valore fresco della prima fonte prende il posto di quello salvato solo se ne
differisce di piu' di una parte su un milione. Al primo giro su GitHub i prezzi aggiustati di PDBC (adjclose di Yahoo,
calcolati in precisione singola) erano diversi da quelli scaricati la mattina in 1329 righe su 2771, al massimo di 2,4e-6:
rumore, che avrebbe riscritto meta' di pdbc.csv a ogni giro. Le revisioni vere (un dividendo nuovo, FRED che rivede un
mese) cambiano molto di piu' e passano. Il calcolo usa sempre i valori freschi, come prima.
v8 (19/12/2026, utente: "procedi" sul workflow a riserve chiesto cosi': "se i dati non sono disponibili su yahoo, li
prendiamo su fred, o viceversa, se non li troviamo da nessuna parte, usiamo quelli precedenti, e se non li aggiorniamo
per piu' di una settimana e qualcosa e' rotto a diversi livelli, dobbiamo poterlo vedere dall'app"). Ogni serie dalla
prima fonte, poi dalla seconda, poi dalla nostra serie salvata (--serie, di partenza serie/ accanto allo storico, un CSV
per serie, valori a piena precisione):
  S&P 500, 10Y, 3M      Yahoo, poi FRED SP500, DGS10, DTB3 (solo chiusure, in coda alla serie salvata), poi la salvata
  oro, PDBC             Yahoo, poi la salvata (FRED non ha piu' l'oro dal 2022, ne' niente come PDBC)
  CPI, core, PPI, produzione, Fed funds
                        FRED con la chiave (API), poi fredgraph.csv, poi la salvata
Una fonte che risponde con dati piu' vecchi della serie salvata conta come caduta (il caso del 16/12). Con la prima fonte
la serie salvata prende i valori freschi dal loro primo giorno in poi (Yahoo ricalcola i prezzi aggiustati di PDBC a ogni
dividendo, FRED rivede PPI e produzione); con la seconda si aggiungono solo i giorni dopo l'ultimo salvato; non si
cancella niente. Il calcolo usa i dati freschi della prima fonte come prima (stessi numeri); con la seconda o la salvata,
la serie salvata nella finestra che avrebbe dato Yahoo (11 anni). Le serie salvate si scrivono solo a calcolo riuscito.
Nel file, "salute": per ogni serie (sp, y10, y3, oro, com, cpi, core, ppi, indpro, fed) livello (0 prima fonte, 1 seconda,
2 salvata, 3 assente: il calcolo va avanti senza, come prima), fonte, ultimo giorno ed eventuale nota (perche' le fonti
prima sono cadute), e il livello peggiore; la mobile lo mostra con una pastiglia. La copia di riserva della v6
(fred_riserva.json, --riserva) non serve piu': le serie di FRED salvate partono da quella. --guasti simula le cadute per le prove: yahoo:TICKER, yahoo:*, fred:api, fred:csv, fred:*, vecchia:TICKER
(Yahoo senza l'ultima seduta).
v7 (19/12/2026, utente: "Ti ho detto che ho la chiave, prepara B!", poi "procedi" sul workflow a riserve): con la chiave
dell'API di FRED nella variabile d'ambiente FRED_API_KEY (nella GitHub Action dal secret FRED_API_KEY del repository) le
serie di FRED arrivano dall'API ufficiale, fred/series/observations in JSON (fred.stlouisfed.org/docs/api/fred/
series_observations.html), con gli stessi numeri di fredgraph.csv; senza chiave da fredgraph.csv come prima (dal 18/12
Akamai la blocca agli script, 403). La chiave non finisce mai nei messaggi: gli errori mostrano l'indirizzo senza la parte
dopo "?". Se FRED non risponde resta la copia di riserva della v6. E' la prova del secret, prima del workflow a riserve
(Yahoo e FRED l'una di riserva all'altra, serie salvate, stato delle serie nell'app).
v6 (19/12/2026, utente: "Sì, procedi col ripiego sul CPI e fai il push"): dal 18/12 sera FRED risponde 403 agli
scaricamenti di fredgraph.csv, anche dalla GitHub Action, e senza il CPI lo script si fermava. Ora una serie di FRED che
non arriva (o arriva vuota, senza date o piu' corta della copia) si prende dalla copia di riserva, con un avviso: --riserva,
di partenza fred_riserva.json nella cartella dello storico (le sei serie scaricate il 16/12: gli stessi numeri della
chiusura del 17/12). CPI, core, PPI e produzione industriale sono mensili e restano quelli fino alle uscite di meta'
gennaio, il target dei Fed funds fino alla riunione di fine gennaio: fino ad allora i numeri non cambiano. Lo script la
copia non la riscrive: si rifa' con riserva_fred_v1.py da CSV di FRED scaricati.
v5 (16/12): nel nastro anche l'ATH dell'oro (ath_oro, ath_oro_data).
v4 (16/12): mai tornare indietro (se una serie finisce prima che nel file pubblicato, il file resta quello di prima) e,
quando Yahoo prima dell'apertura non ha la barra della seduta precedente, la si prende dalla sua testata (regularMarketTime/
Price): il 16/12 le corse delle 5 di New York avevano riportato la Live dal 15 al 14/12.
v3 (11/12): anche i LIVELLI DI PREZZO di oro e commodities (non dipendono dalla strategia): a che prezzo di oggi
cambierebbe la regola per il mese che comincia oggi e, una volta cambiata, a che prezzo del mese dopo tornerebbe
indietro (_tattico_calcolo della v5.76 sui mesi mobili); e da quanti mesi mobili dura lo stato. Il resto come la v2.

v2 (11/12): se il risultato e' uguale al file che c'e' gia' (a parte l'ora di creazione) il file non si riscrive, cosi'
la GitHub Action non fa commit nei giorni senza chiusure nuove (festivi, lanci ripetuti). Il calcolo e' quello della v1.

L'utente (11/12): "prima ci servono i dati, quindi dobbiamo creare la parte che ci porta al presente e ogni sera a
chiusura aggiorna i dati per i segnali". Decisioni dello stesso giorno: una GitHub Action ogni sera; MESI MOBILI ("gia'
1 settimana di ritardo sul segnale pesa, un mese pesa molto"); Studio e Info restano sullo storico fermo a maggio 2026.

Cosa fa
- Scarica le serie (sotto) e ricostruisce i MESI AD ANCORA MOBILE che finiscono all'ultima chiusura completa: il mese k
  va da oggi-(k+1) mesi a oggi-k mesi, come serie_live della v5.76 (lettura "chiusura"), sugli ultimi 10 anni; prima
  resta lo storico mensile. Una riga = ultima chiusura del mese mobile per S&P 500, 10Y, 3M, oro e PDBC; CPI, dividendi
  e utili del mese di calendario che contiene la meta' del mese mobile.
- Calcola le colonne di base.js con le formule della dashboard (copiate dalla v5.76, sotto): compute_market_stats,
  gate_su, la regola dell'oro (segnale_oro_full) e quella delle commodities (_tattico_calcolo + filtro PPI/produzione).
- In coda una riga in piu', il mese mobile che comincia oggi (copia dell'ultima, come stato_live): le sue colonne di
  gate, rifugio, oro e commodities leggono gli indicatori di oggi. La sua allocazione e' quella "con le cose come stanno
  ad oggi"; quella della riga prima e' l'allocazione in corso.
- Scrive un JSON: la pagina sostituisce le righe di base.js da i0 in poi con queste e lascia fare al suo motore il resto
  (segnale dell'S&P 500 coi parametri della strategia, allocazione, livelli di prezzo).

Fonti (le stesse dello storico dove si puo')
  S&P 500, 10Y, 3M   Yahoo ^GSPC, ^TNX, ^IRX: lo storico usa le loro chiusure di fine mese, scritte a 4 decimali (passi
                     62 e 86); di riserva FRED SP500, DGS10, DTB3 (un giorno dopo)
  oro                Yahoo GC=F (il future) sulla scala del fixing LBMA dello storico, con la mediana dei rapporti di
                     fine mese, come la Live della v5.76: LBMA rifiuta gli scaricamenti automatici (403)
  commodities        Yahoo PDBC (chiusure aggiustate per i dividendi) sulla scala dell'indice dello storico (AQR, poi
                     PDBC), mediana sui mesi della coda PDBC, come com_live della v5.76
  CPI, PPI, prod.    FRED CPIAUCNS, PPIACO, INDPRO; per il nastro CPILFESL e il target dei Fed funds (DFEDTARU/L); se
                     FRED non risponde, la copia di riserva (v6); con FRED_API_KEY dall'API ufficiale (v7); dalla v8
                     ogni serie con la sua riserva e la serie salvata (vedi v8)
  dividendi, utili   lo storico (Shiller): dopo l'ultimo mese restano fermi, come in serie_live

Uso (Python con numpy e pandas; in locale quello di dashvenv):
  python aggiorna_live_v1.py --storico market_US_close_v3.csv --base base.js --uscita live.json
  --oggi AAAA-MM-GG   ancora dei mesi mobili (di partenza l'ultima chiusura completa dell'S&P 500)
  --cache CARTELLA    salva gli scaricamenti e li riusa (prove in locale senza riscaricare)
  FRED_API_KEY        variabile d'ambiente con la chiave dell'API di FRED (v7); senza, fredgraph.csv
  --serie CARTELLA    le serie salvate (v8; di partenza serie/ nella cartella dello storico)
  --guasti LISTA      cadute simulate per le prove (v8), per esempio "yahoo:GC=F,fred:*"
  --oro-lbma FILE     l'oro dal fixing LBMA di un file locale invece che da Yahoo (solo per le verifiche)
  --com-storico       le commodities dall'indice dello storico invece che da PDBC (solo per le verifiche, ancora a
                      fine mese)
"""
import argparse, io, json, math, os, sys, time, urllib.parse, urllib.request
import numpy as np
import pandas as pd

VER = "v3"
ACC_CASH = 1.75          # soglia dell'accelerazione dell'inflazione della regola cash (v2.277)
ULTIMO = {}              # per le prove (test_tattici_v1.py): gli oggetti intermedi dell'ultimo calcolo
ANNI_MOBILI = 10         # i mesi mobili coprono gli ultimi 10 anni, come i dati giornalieri di FRED nella Streamlit
UA = {"User-Agent": "Mozilla/5.0"}
NY = "America/New_York"
# ora di New York (decimale) dopo la quale la barra del giorno e' definitiva; il future sull'oro chiude alle 17
AVVISI_Y = []          # v4: sedute ricostruite dalla testata di Yahoo, finiscono negli avvisi
CHIUSURA_NY = {"^GSPC": 16.25, "^TNX": 16.25, "^IRX": 16.25, "PDBC": 16.25, "GC=F": 17.25}
GUASTI = set()           # v8: cadute simulate per le prove (--guasti)
DA_SALVARE = {}          # v8: le serie salvate da riscrivere a calcolo riuscito, {nome del file: DataFrame}
SERIE_FRED = ("CPIAUCNS", "PPIACO", "INDPRO", "CPILFESL", "DFEDTARU", "DFEDTARL")
RISERVA_FRED = {"^GSPC": "SP500", "^TNX": "DGS10", "^IRX": "DTB3"}     # v8: la seconda fonte dei titoli di Yahoo
COL_Y = ["open", "high", "low", "close", "adj"]


# ── scaricamenti ─────────────────────────────────────────────────────────────────────────────────────────────────────
def guasto(chi):
    """v8: per le prove, --guasti fa cadere una fonte ("yahoo:GC=F", "yahoo:*", "fred:api", "fred:csv", "fred:*")."""
    if chi in GUASTI or chi.split(":")[0] + ":*" in GUASTI:
        raise RuntimeError("guasto simulato (%s)" % chi)


def scarica(url, cache=None, nome=None, tentativi=3, ua=True, attesa=30):
    """(contenuto, ora dello scaricamento). Con la cache rilegge il file se c'e' (ora = quella del file).
    ua: Yahoo vuole un User-Agent da browser; FRED invece risponde solo senza (con quello resta appeso)."""
    p = os.path.join(cache, nome) if (cache and nome) else None
    if p and os.path.exists(p):
        return open(p, "rb").read(), pd.Timestamp(os.path.getmtime(p), unit="s", tz="UTC")
    err = None
    for t in range(tentativi):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA if ua else {}), timeout=attesa) as r:
                b = r.read()
            if p:
                os.makedirs(cache, exist_ok=True)
                open(p, "wb").write(b)
            return b, pd.Timestamp.now(tz="UTC")
        except Exception as e:
            err = e
            time.sleep(3 * (t + 1))
    raise RuntimeError("%s non risponde (%s)" % (url.split("?")[0], str(err)[:90]))


def yahoo(ticker, cache=None):
    """Barre giornaliere degli ultimi 11 anni (open, high, low, close, adj). Date nel fuso della borsa; la barra di
    oggi si toglie se la seduta non e' ancora chiusa."""
    guasto("yahoo:" + ticker)
    p2 = int(time.time())
    url = ("https://query1.finance.yahoo.com/v8/finance/chart/%s?interval=1d&period1=%d&period2=%d"
           % (urllib.parse.quote(ticker), p2 - 11 * 366 * 86400, p2))
    b, quando = scarica(url, cache, "yahoo_%s.json" % ticker.replace("^", "").replace("=", ""))
    r = json.loads(b)["chart"]["result"][0]
    tz = r["meta"].get("exchangeTimezoneName") or NY
    ix = pd.to_datetime(r["timestamp"], unit="s", utc=True).tz_convert(tz).tz_localize(None).normalize()
    q = r["indicators"]["quote"][0]
    df = pd.DataFrame({k: q.get(k) for k in ("open", "high", "low", "close")}, index=ix, dtype=float)
    adj = ((r["indicators"].get("adjclose") or [{}])[0] or {}).get("adjclose")
    df["adj"] = pd.Series(adj, index=ix, dtype=float) if adj else df["close"]
    df = df[df["close"].notna()]
    df = df[~df.index.duplicated(keep="last")].sort_index()
    ora = quando.tz_convert(NY)
    if len(df) and df.index[-1] >= ora.tz_localize(None).normalize() and \
            ora.hour + ora.minute / 60 < CHIUSURA_NY.get(ticker, 16.25):
        df = df.iloc[:-1]                                    # seduta in corso: la barra non e' una chiusura
    # v4 (16/12/2026): prima dell'apertura Yahoo a volte da' la barra di oggi (che si toglie qui sopra) SENZA quella della
    # seduta precedente: il 16/12 alle 5 di New York mancava il 15/12 in tutte le serie e la Live era tornata al 14. Se
    # l'ultima seduta chiusa che Yahoo riporta in testa (regularMarketTime/Price) e' piu' recente dell'ultima barra, la si
    # aggiunge con quei valori (massimo e minimo del giorno se ci sono)
    m = r["meta"]; t, px = m.get("regularMarketTime"), m.get("regularMarketPrice")
    if t and px:
        tm = pd.Timestamp(t, unit="s", tz="UTC").tz_convert(tz); g = tm.tz_localize(None).normalize()
        chiusa = g < ora.tz_convert(tz).tz_localize(None).normalize() or \
            tm.tz_convert(NY).hour + tm.tz_convert(NY).minute / 60 >= CHIUSURA_NY.get(ticker, 16.25)
        if chiusa and (not len(df) or g > df.index[-1]) and g.weekday() < 5:
            hi, lo = m.get("regularMarketDayHigh") or px, m.get("regularMarketDayLow") or px
            df.loc[g] = dict(open=df["close"].iloc[-1] if len(df) else px, high=hi, low=lo, close=px, adj=px)
            AVVISI_Y.append("%s: seduta del %s presa dalla testata di Yahoo (mancava fra le barre)" % (ticker, g.date()))
    if "vecchia:" + ticker in GUASTI:                        # v8: prova di Yahoo senza l'ultima seduta
        df = df.iloc[:-1]
    return df


def fred(serie, cache=None, da="1999-01-01", via=None):
    """Una serie di FRED (indice observation_date, valori mancanti tolti). v7: con la chiave in FRED_API_KEY dall'API
    ufficiale, senza da fredgraph.csv. v8: via="api" o "csv" sceglie la strada."""
    chiave = os.environ.get("FRED_API_KEY", "").strip()
    if via is None:
        via = "api" if chiave else "csv"
    if via == "api":
        if not chiave:
            raise RuntimeError("manca la chiave FRED_API_KEY")
        guasto("fred:api")
        url = ("https://api.stlouisfed.org/fred/series/observations?series_id=%s&observation_start=%s&file_type=json"
               "&api_key=%s" % (serie, da, chiave))
        b, _ = scarica(url, cache, "fredapi_%s.json" % serie, ua=False, attesa=60)
        return fred_da_api(b, serie)
    guasto("fred:csv")
    url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=%s&cosd=%s" % (serie, da)
    b, _ = scarica(url, cache, "fred_%s.csv" % serie, ua=False, attesa=60)
    d = pd.read_csv(io.BytesIO(b), parse_dates=[0], index_col=0)
    return pd.to_numeric(d.iloc[:, 0], errors="coerce").dropna()


def fred_da_api(b, serie):
    """v7: la risposta JSON di fred/series/observations ({"observations": [{"date", "value"}, ...]}, valori in stringa)
    come la Series di fredgraph.csv; i valori non numerici (i mancanti) si tolgono."""
    oss = json.loads(b)["observations"]
    ix = pd.DatetimeIndex(pd.to_datetime([o["date"] for o in oss]), name="observation_date")
    return pd.to_numeric(pd.Series([o["value"] for o in oss], index=ix, name=serie), errors="coerce").dropna()


def fred_tre(serie, cache=None, S=None):
    """v8: (Series come fred(), livello, nota) di una serie di FRED: l'API con la chiave (livello 0), fredgraph.csv (1), la
    serie salvata S (2; DataFrame con la colonna "valore"). Una risposta vuota o piu' vecchia di S conta come caduta; la
    nota dice perche' le fonti prima sono cadute. Senza niente, l'eccezione."""
    errori = []
    for liv, via in enumerate(("api", "csv")):
        try:
            x = fred(serie, cache, via=via)
            if not len(x) or not isinstance(x.index, pd.DatetimeIndex):
                raise ValueError("serie vuota o senza date")
            if S is not None and x.index[-1] < S.index[-1]:
                raise ValueError("finisce il %s, la serie salvata il %s" % (x.index[-1].date(), S.index[-1].date()))
            return x, liv, "; ".join(errori)
        except Exception as e:
            errori.append("%s: %s" % (via, str(e)[:90]))
    if S is not None:
        x = S["valore"].rename(serie)
        x.index.name = "observation_date"
        return x, 2, "; ".join(errori)
    raise RuntimeError("FRED %s non risponde e non c'e' la serie salvata (%s)" % (serie, "; ".join(errori)))


def fred_insieme(serie, cache=None, salvate=None):
    """Le serie di FRED tutte insieme (ognuna ~10 s): {nome: Series o l'eccezione}. v8: {nome: (Series, livello, nota) o
    l'eccezione} con fred_tre e le serie salvate {nome: DataFrame o None}."""
    from concurrent.futures import ThreadPoolExecutor
    salvate = salvate or {}

    def una(k):
        try:
            return k, fred_tre(k, cache, salvate.get(k))
        except Exception as e:
            return k, e
    with ThreadPoolExecutor(max_workers=len(serie)) as ex:
        return dict(ex.map(una, serie))


# ── v8: le serie salvate ─────────────────────────────────────────────────────────────────────────────────────────────
# le serie di mercato col nome del file e le colonne che il calcolo usa (candele dell'S&P 500 e di PDBC, chiusure aggiustate
# di PDBC); quelle di FRED col loro codice e la colonna "valore"
SALVATE_Y = {"^GSPC": ("sp", ["open", "high", "low", "close"]), "^TNX": ("y10", ["close"]), "^IRX": ("y3", ["close"]),
             "GC=F": ("oro", ["close"]), "PDBC": ("pdbc", ["open", "high", "low", "close", "adj"])}
MERCATO = {v[0] for v in SALVATE_Y.values()}


def leggi_salvata(cartella, nome):
    """v8: una serie salvata (DataFrame con indice di date, valori come scritti), None se non c'e'."""
    p = os.path.join(cartella, nome + ".csv") if cartella else None
    if not p or not os.path.exists(p):
        return None
    d = pd.read_csv(p, index_col=0, parse_dates=[0], float_precision="round_trip")
    d.index.name = None
    return d if len(d) else None


def testo_salvata(d):
    """v8: il CSV di una serie salvata: date AAAA-MM-GG, valori a piena precisione (repr), vuoti dove mancano."""
    r = ["data," + ",".join(d.columns)]
    for t, v in zip(d.index, d.itertuples(index=False)):
        r.append(t.strftime("%Y-%m-%d") + "," + ",".join("" if x != x else repr(float(x)) for x in v))
    return "\n".join(r) + "\n"


def unisci(S, F, sostituisci, tolleranza=1e-6):
    """v8: la serie salvata S con la fresca F. sostituisci: dal primo giorno di F valgono i valori freschi (la fonte del
    calcolo); se no di F solo i giorni dopo l'ultimo di S (un'altra fonte non riscrive la nostra). Prima di F non si
    toglie niente. v9: dove il valore fresco e quello salvato differiscono al piu' di tolleranza (relativa), resta quello
    salvato: il rumore di Yahoo non riscrive il file."""
    if S is None or not len(S):
        return F
    if sostituisci:
        V = S.reindex(index=F.index, columns=F.columns)
        uguali = ((F - V).abs() <= tolleranza * F.abs()) | (F.isna() & V.isna())
        return pd.concat([S[S.index < F.index[0]], F.where(~uguali, V)])
    return pd.concat([S, F[F.index > S.index[-1]]])


def finestra(d):
    """v8: la parte che Yahoo darebbe (yahoo(): gli ultimi 11 anni)."""
    return d[d.index >= (pd.Timestamp.now() - pd.Timedelta(days=11 * 366)).normalize()]


def come_yahoo(d):
    """v8: una serie salvata (o allungata con FRED) con le colonne di yahoo(); quelle che mancano dalla chiusura."""
    d = d.copy()
    for c in COL_Y:
        if c not in d.columns:
            d[c] = d["close"]
    d.index.name = None
    return d[COL_Y]


def salva_serie(cartella, oggi):
    """v8: riscrive le serie salvate che cambiano; quelle di mercato fino a oggi (la data del calcolo: niente barre di una
    seduta dopo, come quella del future sull'oro che riparte alle 18 di New York)."""
    os.makedirs(cartella, exist_ok=True)
    cambiate = []
    for nome, d in sorted(DA_SALVARE.items()):
        if nome in MERCATO:
            d = d[d.index <= pd.Timestamp(oggi)]
        t, p = testo_salvata(d), os.path.join(cartella, nome + ".csv")
        try:
            if open(p, encoding="utf-8").read() == t:
                continue
        except OSError:
            pass
        with open(p + ".tmp", "w", encoding="utf-8") as f:
            f.write(t)
        os.replace(p + ".tmp", p)
        cambiate.append(nome)
    print("serie salvate riscritte: %s" % (", ".join(cambiate) or "nessuna"))


def dodici(x):
    """Variazione a 12 mesi in %, sui mesi di calendario: un mese che manca (ottobre 2025 nel CPI) resta vuoto invece di
    spostare il confronto di una riga."""
    x = x.asfreq("MS")
    return ((x / x.shift(12) - 1) * 100).dropna()


def quattro(s):
    """Come lo storico (passi 62 e 86): chiusure di Yahoo scritte a 4 decimali."""
    return s.map(lambda v: float(("%.4f" % v).rstrip("0").rstrip(".")))


# ── le formule della dashboard v5.76, copiate COSI' COME SONO (verifica_live_v1.py le confronta con l'originale) ──────
def compute_market_stats(data):
    _cpi = data["CPI"]
    _c_ult = _cpi[data.index[-1]]
    data["(R) Price"] = data["Price"] * _c_ult / _cpi
    data["(R) Dividend"] = data["Dividend"] * _c_ult / _cpi
    data["(R) Earnings"] = data["Earnings"] * _c_ult / _cpi
    _rp = data["(R) Price"].to_numpy(float)
    _rd = data["(R) Dividend"].to_numpy(float)
    _tr = np.empty(len(data))
    _tr[0] = _rp[0]
    for i in range(1, len(data)):
        _tr[i] = _tr[i - 1] * (_rp[i] + _rd[i] / 12) / _rp[i - 1]
    data["(TR) Price"] = _tr
    data["Monthly Inflation Rate"] = 0.0
    _trs = data["(TR) Price"]
    data["(R) P/L"] = (_trs - _trs.shift(1)) / _trs.shift(1)
    data["(R) Gold"] = data["Gold"] * _c_ult / _cpi
    _g = data["(R) Gold"]
    data["(R) Gold P/L"] = (_g - _g.shift(1)) / _g.shift(1)
    data["Monthly Inflation Rate Temp"] = 100 * (_cpi - _cpi.shift(1)) / _cpi.shift(1)

    data.loc[data.index[0], "(R) P/L"] = 0
    data.loc[data.index[0], "(R) Gold P/L"] = 0
    data["Monthly Inflation Rate"] = data["Monthly Inflation Rate Temp"].rolling(window=12).mean()
    _y_dec = data["Interest Rates 10Y"] / 100
    _D = (1 - (1 + _y_dec) ** -10) / _y_dec.clip(lower=1e-4)
    _dy = data["Interest Rates 10Y"].diff().fillna(0)
    _carry = data["Interest Rates 10Y"].shift(1).fillna(data["Interest Rates 10Y"]) / 12
    data["(R) Interest Rates 10Y (M)"] = _carry - _D * _dy - data["Monthly Inflation Rate"]
    data["(R) Interest Rates 3M (M)"] = data["Interest Rates 3M"] / 12 - data["Monthly Inflation Rate"]
    data["(TR) Earnings"] = data["(R) Earnings"] * data["(TR) Price"] / data["(R) Price"]
    data["(R) Earnings MA"] = data["(R) Earnings"].rolling(window=120).mean()
    data["(TR) Earnings MA"] = data["(TR) Earnings"].rolling(window=120).mean()
    data["CAPE"] = data["(R) Price"] / data["(R) Earnings MA"]
    data["(TR) CAPE"] = data["(TR) Price"] / data["(TR) Earnings MA"]
    data["(TR) CAPE MA"] = data["(TR) CAPE"].rolling(window=1).mean()
    data["temp"] = data["(R) P/L"].rolling(window=120).mean() * 12
    data["Future 10Y P/L"] = data["temp"].shift(-120)
    cumulative_returns = (1 + data["(R) P/L"]).cumprod()
    cumulative_max = cumulative_returns.cummax()
    data["Drawdown"] = (cumulative_returns - cumulative_max) / cumulative_max
    data = data.drop(
        columns=[
            "Dividend", "Earnings", "(R) Price", "(R) Dividend", "(R) Earnings",
            "(R) Earnings MA", "(TR) Earnings", "(TR) Earnings MA", "(TR) Price",
            "CAPE", "temp", "Monthly Inflation Rate Temp",
        ]
    )
    data["Date"] = pd.DatetimeIndex(data.index).year + (pd.DatetimeIndex(data.index).month - 1) / 12
    return data


def compute_rsi(series, period):
    delta = series.diff()
    gain = delta.clip(lower=0)
    loss = -delta.clip(upper=0)
    avg_gain = gain.ewm(alpha=1 / period, min_periods=period).mean()
    avg_loss = loss.ewm(alpha=1 / period, min_periods=period).mean()
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))


def gate_su(d):
    y10 = d["Interest Rates 10Y"].shift(1)
    cape = d["(TR) CAPE"]
    rel = (cape / cape.rolling(240).mean() - 1).shift(1)
    cf = np.where(np.nan_to_num(rel.to_numpy(), nan=-9.0) > 0.30, 0.0, 1.0)
    q = np.select([y10 >= 4.0, y10 >= 3.5, y10 >= 3.0, y10 >= 2.5], [0.0, .25, .50, .75], default=1.0)
    q = np.nan_to_num(q * cf, nan=0.0)
    y3 = d["Interest Rates 3M"]
    rise = (y3 - y3.shift(12)).shift(1) > 0
    infl = d["CPI"].pct_change(12) * 100
    acc = (infl - infl.shift(6)).shift(2)
    cash = np.nan_to_num(acc.to_numpy() > ACC_CASH, nan=False) & rise.to_numpy()
    return pd.Series(q, index=d.index), pd.Series(cash.astype(float), index=d.index)


def tattica(L):
    """La regola dell'oro tattico (segnale_oro_full e _tattico_calcolo della v5.76, identiche): momentum L/L(-11) in
    media 3, isteresi uscita sotto +0,03 / rientro sopra 0, variazione del drawdown, RSI 3 a 50; tutto a t-1.
    Ritorna (off per riga, off del mese dopo, indicatori dell'ultima riga)."""
    rsi = compute_rsi(L, 3)
    ms = ((L / L.shift(11) - 1.0).rolling(3, min_periods=3).mean())
    sig = (ms > 0.0).astype(int).fillna(0).to_numpy().astype(float)
    dd = L / L.cummax() - 1.0
    ddd = (dd - dd.shift(1)).to_numpy()
    rsi = rsi.to_numpy(); ms = ms.to_numpy()
    n = len(L); off = np.zeros(n, bool); fl = np.zeros(n, int); sig[0] = 1
    for i in range(1, n):
        j = i - 1
        if sig[j] == 1 and fl[j] not in (1, 2):
            off[i] = False; fl[i] = 0
        elif ms[j] < 0.03 and ddd[j] < 0 and rsi[j] < 50:
            off[i] = True; fl[i] = 1
        elif fl[j] == 1 and ms[j] > 0.0 and ddd[j] > 0 and rsi[j] > 50:
            off[i] = False; fl[i] = 2
        else:
            off[i] = off[j]; fl[i] = fl[j]
    j = n - 1                                   # il mese dopo: legge l'ultima riga (come off_nx di _tattico_calcolo)
    if sig[j] == 1 and fl[j] not in (1, 2):
        off_nx = False
    elif ms[j] < 0.03 and ddd[j] < 0 and rsi[j] < 50:
        off_nx = True
    elif fl[j] == 1 and ms[j] > 0.0 and ddd[j] > 0 and rsi[j] > 50:
        off_nx = False
    else:
        off_nx = bool(off[j])
    return off, bool(off_nx), dict(ms=float(ms[-1]), ddd=float(ddd[-1]), rsi=float(rsi[-1]))


def livelli_tattici(L, cpi, px, k, on):
    """I livelli della regola dell'oro tattico, la parte dei livelli di _tattico_calcolo della v5.76, sui mesi mobili: a
    che prezzo di oggi px (nella valuta dello strumento: future dell'oro, PDBC) cambierebbe la regola per il mese che
    comincia oggi, e una volta cambiata a che prezzo del mese dopo tornerebbe indietro. L = prezzo reale in scala dello
    storico, righe fino a oggi (l'ultima vale px * k / CPI di oggi); k = scala strumento -> storico; on = stato del mese
    che finisce oggi (si cercano i livelli d'uscita se acceso, di rientro se spento). Prezzi nella valuta dello
    strumento, None se un livello non si raggiunge a nessun prezzo."""
    cpi = cpi.reindex(L.index)
    _pi = (cpi.iloc[-1] / cpi.iloc[-13]) ** (1 / 12)
    rsi = compute_rsi(L, 3)
    mom = (L / L.shift(11) - 1.0)
    m_next = float(mom.iloc[-1])
    m_T, m_T1 = float(mom.iloc[-2]), float(mom.iloc[-3])
    esci = bool(on)
    soglia = 0.03 if esci else 0.0
    L_star = float(L.iloc[-12]) * (1 + 3 * soglia - m_T - m_T1)
    p_star = L_star * float(cpi.iloc[-1]) / k
    _cT = float(cpi.iloc[-1]); _Lx = L.copy()

    def _rsi_a(x):
        _Lx.iloc[-1] = x * k / _cT
        return float(compute_rsi(_Lx, 3).iloc[-1])

    def _risolvi(obiettivo):
        a, b = 0.3 * px, 3.0 * px
        fa, fb = _rsi_a(a) - obiettivo, _rsi_a(b) - obiettivo
        if fa * fb > 0:
            return None
        for _ in range(50):
            m = 0.5 * (a + b); fm = _rsi_a(m) - obiettivo
            if fa * fm <= 0:
                b = m
            else:
                a, fa = m, fm
        return 0.5 * (a + b)

    dd = L / L.cummax() - 1.0
    _ddn = float(dd.iloc[-1] - dd.iloc[-2]); _rn = float(rsi.iloc[-1])
    _msn = (m_next + m_T + m_T1) / 3
    cond = dict(mom=dict(val=_msn, soglia=soglia, vale=bool(_msn < soglia) if esci else bool(_msn > soglia),
                         livello=p_star if p_star > 0 else None),
                dd=dict(val=_ddn, soglia=0.0, vale=bool(_ddn < 0) if esci else bool(_ddn > 0),
                        livello=float(L.iloc[-2]) * _cT / k),
                rsi=dict(val=_rn, soglia=50.0, vale=bool(_rn < 50) if esci else bool(_rn > 50), livello=_risolvi(50.0)))
    # il livello congiunto: in uscita valgono sotto la soglia e conta la piu' bassa, in rientro sopra e la piu' alta
    _lv, _mai = [], False
    for c in ("mom", "dd", "rsi"):
        if cond[c]["livello"] is None:
            _mai = _mai or not cond[c]["vale"]
        else:
            _lv.append(cond[c]["livello"])
    p_cong = None if (_mai or not _lv) else (min(_lv) if esci else max(_lv))
    # una volta cambiata, il mese dopo: il mese in corso chiude al livello (o a oggi), CPI con l'inflazione dell'anno
    p_rientro = p_uscita2 = None
    if p_cong is not None:
        try:
            _pe = min(px, p_cong) if esci else max(px, p_cong)
            _L2 = pd.concat([L, pd.Series([np.nan], index=[L.index[-1] + pd.DateOffset(months=1)])])
            _L2.iloc[-2] = _pe * k / _cT
            _cT2 = _cT * _pi

            def _ind2(q):
                _x = _L2.copy(); _x.iloc[-1] = q * k / _cT2
                _m2 = (_x / _x.shift(11) - 1.0).rolling(3, min_periods=3).mean()
                _d2 = _x / _x.cummax() - 1.0
                return float(_m2.iloc[-1]), float(_d2.iloc[-1] - _d2.iloc[-2]), float(compute_rsi(_x, 3).iloc[-1])

            _bs, _mai2 = [], False
            for _t2 in ((lambda s: s[0] > 0.0, lambda s: s[1] > 0, lambda s: s[2] > 50) if esci
                        else (lambda s: s[0] < 0.03, lambda s: s[1] < 0, lambda s: s[2] < 50)):
                a, b = 0.3 * _pe, 3.0 * _pe
                ta, tb = _t2(_ind2(a)), _t2(_ind2(b))
                if ta == tb:
                    _mai2 = _mai2 or not ta
                    continue
                for _ in range(45):
                    mm = 0.5 * (a + b)
                    if _t2(_ind2(mm)) == ta:
                        a = mm
                    else:
                        b = mm
                _bs.append(0.5 * (a + b))
            _p2 = None if (_mai2 or not _bs) else (max(_bs) if esci else min(_bs))
            p_rientro, p_uscita2 = (_p2, None) if esci else (None, _p2)
        except Exception:
            p_rientro = p_uscita2 = None
    return dict(px=px, esci=esci, cond=cond, congiunta=p_cong, rientro=p_rientro, uscita_dopo=p_uscita2)


def mesi_stato(v, j):
    """Da quante righe consecutive (fino alla riga j compresa) la serie 0/1 v e' nello stato della riga j."""
    k = 1
    while k <= j and v[j - k] == v[j]:
        k += 1
    return k


# ── i mesi mobili ────────────────────────────────────────────────────────────────────────────────────────────────────
def mesi_mobili(storico, sp, d10, d3, cpi, oggi, oro=None):
    """serie_live della v5.76 con la lettura "chiusura": storico mensile + mesi AD ANCORA MOBILE che finiscono oggi.
    Il mese k e' (oggi - (k+1) mesi, oggi - k mesi]; prezzo = ultima chiusura, 10Y e 3M = ultimo valore, CPI, dividendi
    e utili del mese di calendario a meta' del mese mobile. oro: serie giornaliera gia' in scala (None = lo storico,
    come serie_live). Ritorna (frame, bordi delle righe mobili, mese di calendario di ogni riga mobile)."""
    sp = sp[sp.index <= oggi]
    bordi = []
    k = 0
    while oggi - pd.DateOffset(months=k + 1) >= sp.index[0]:
        bordi.append((oggi - pd.DateOffset(months=k + 1), oggi - pd.DateOffset(months=k)))
        k += 1
    bordi = bordi[::-1]
    righe, idx, usati, mesi, mesi_cpi = [], [], [], [], []
    for a0, a1 in bordi:
        w = sp[(sp.index > a0) & (sp.index <= a1)]
        if not len(w):
            continue
        mese = mese_di(a0, a1)
        h = storico.loc[:mese].iloc[-1]
        righe.append({"Price": float(w.iloc[-1]),
                      "Dividend": h["Dividend"], "Earnings": h["Earnings"],
                      "CPI": float(cpi.loc[:mese].iloc[-1]),
                      "Interest Rates 10Y": float(d10.loc[:a1].iloc[-1]),
                      "Interest Rates 3M": float(d3.loc[:a1].iloc[-1]),
                      "Gold": h["Gold"] if oro is None else float(oro.loc[:a1].iloc[-1])})
        idx.append(a1); usati.append((a0, a1)); mesi.append(mese); mesi_cpi.append(cpi.loc[:mese].index[-1])
    mobili = pd.DataFrame(righe, index=pd.DatetimeIndex(idx, name=storico.index.name))[storico.columns]
    prima = storico[storico.index < bordi[0][0] - pd.Timedelta(days=14)]
    return pd.concat([prima, mobili]), usati, mesi, mesi_cpi


def mese_di(a0, a1):
    """Il mese di calendario che contiene la meta' del mese mobile (a0, a1], come serie_live."""
    meta = a0 + (a1 - a0) / 2
    return pd.Timestamp(meta.year, meta.month, 1)


def leggi_base(path):
    t = open(path, encoding="utf-8").read()
    return json.loads(t[t.index("=") + 1:].strip().rstrip(";"))


def pulisci(x):
    """Un dizionario per il JSON: numeri non finiti -> None (anche dentro)."""
    if isinstance(x, dict):
        return {k: pulisci(v) for k, v in x.items()}
    if isinstance(x, (bool, np.bool_)) or x is None or isinstance(x, str):
        return bool(x) if isinstance(x, np.bool_) else x
    return num(x)


def num(x):
    try:
        v = float(x)
    except Exception:
        return None
    return v if math.isfinite(v) else None


# ── il calcolo ───────────────────────────────────────────────────────────────────────────────────────────────────────
def costruisci(a):
    avvisi, fonti, Y = [], {}, {}
    storico = pd.read_csv(a.storico, parse_dates=["Time"], index_col=0)      # come load_and_prepare_data
    B = leggi_base(a.base)
    assert B["date"][0] == storico.index[0].strftime("%Y-%m") and len(B["date"]) == len(storico), \
        "base.js e lo storico non hanno le stesse righe"

    # v8 (19/12/2026): ogni serie dalla prima fonte, poi dalla seconda, poi dalla serie salvata (vedi le note della v8).
    # SY e FR dicono da dove e' arrivata ogni serie; DA_SALVARE le serie salvate da riscrivere a calcolo riuscito
    DA_SALVARE.clear()
    SAL0 = {}

    def sal(nome):                                           # una serie salvata, letta una volta sola
        if nome not in SAL0:
            SAL0[nome] = leggi_salvata(a.serie, nome)
        return SAL0[nome]
    FR = fred_insieme(SERIE_FRED, a.cache, {k: sal(k) for k in SERIE_FRED})
    for k, x in FR.items():
        if isinstance(x, Exception):
            print("FRED %s: %s" % (k, str(x)[:300]))
            continue
        s, liv, nota = x
        if liv < 2:                                          # l'API o il CSV: la stessa fonte, valori freschi
            DA_SALVARE[k] = unisci(sal(k), s.to_frame("valore"), True)
        if liv:
            print("FRED %s: livello %d (%s)" % (k, liv, nota))
    LIVF = {k: (3 if isinstance(x, Exception) else x[1]) for k, x in FR.items()}
    da_fred = lambda k: "FRED %s%s" % (k, {1: " (fredgraph.csv)", 2: " (serie salvata)"}.get(LIVF.get(k), ""))

    def fr(k):                                               # una serie di FRED (o l'errore del suo scaricamento)
        x = FR.get(k)
        if isinstance(x, Exception):
            raise x
        return x[0] if x is not None else fred(k, a.cache)

    SY = {}                                                  # v8: {ticker: (livello, fonte, nota)}

    def mercato(tk):
        """v8: le barre di un titolo: Yahoo (livello 0), FRED per S&P 500, 10Y e 3M (1: API, poi CSV; i giorni dopo
        l'ultimo salvato in coda alla serie salvata), la serie salvata (2); se no l'eccezione (3)."""
        nome, col = SALVATE_Y[tk]
        S, errori = sal(nome), []
        try:
            F = yahoo(tk, a.cache)
            if not len(F):
                raise ValueError("serie vuota")
            if S is not None and F.index[-1] < S.index[-1]:
                raise ValueError("finisce il %s, la serie salvata il %s" % (F.index[-1].date(), S.index[-1].date()))
            DA_SALVARE[nome] = unisci(S, F[col], True)
            SY[tk] = (0, "Yahoo " + tk, "")
            return F
        except Exception as e:
            errori.append("Yahoo: %s" % str(e)[:90])
        sr = RISERVA_FRED.get(tk)
        for via in (("api", "csv") if sr else ()):
            try:
                x = fred(sr, a.cache, via=via)
                if not len(x):
                    raise ValueError("serie vuota")
                if S is not None and x.index[-1] < S.index[-1]:
                    raise ValueError("finisce il %s, la serie salvata il %s" % (x.index[-1].date(), S.index[-1].date()))
                x.index.name = None
                T = unisci(S, pd.DataFrame({c: x for c in col}), False)
                DA_SALVARE[nome] = T
                SY[tk] = (1, "FRED %s%s" % (sr, " (fredgraph.csv)" if via == "csv" else ""), "; ".join(errori))
                return come_yahoo(finestra(T))
            except Exception as e:
                errori.append("FRED %s %s: %s" % (sr, via, str(e)[:90]))
        if S is not None:
            SY[tk] = (2, "", "; ".join(errori))
            return come_yahoo(finestra(S))
        SY[tk] = (3, "", "; ".join(errori))
        raise RuntimeError("%s: nessuna fonte e nessuna serie salvata (%s)" % (tk, "; ".join(errori)))

    def yh(tk):                                              # ogni serie di mercato si cerca una volta sola
        if tk not in Y:
            try:
                Y[tk] = mercato(tk)
            except Exception as e:
                Y[tk] = e
        if isinstance(Y[tk], Exception):
            raise Y[tk]
        return Y[tk]
    fonte_y = lambda tk: SY[tk][1] or "serie salvata"

    # S&P 500, 10Y e 3M: Yahoo, di riserva FRED, poi la serie salvata
    def chiusure(tk, nome):
        s = quattro(yh(tk)["close"])
        fonti[nome] = {"fonte": fonte_y(tk), "ultimo": str(s.index[-1].date())}
        return s
    sp = chiusure("^GSPC", "sp")
    y10 = chiusure("^TNX", "y10")
    y3 = chiusure("^IRX", "y3")
    # il CPI dello storico fin dove c'e', poi FRED: FRED non ha ottobre 2025 (lo shutdown, niente rilevazione) e lo
    # storico ha il valore stimato; coi mesi di FRED la coda non ritroverebbe lo storico
    cpi_f = fr("CPIAUCNS")
    cpi_s = pd.to_numeric(storico["CPI"], errors="coerce").dropna()
    cpi = pd.concat([cpi_s, cpi_f[cpi_f.index > cpi_s.index[-1]]])
    fonti["cpi"] = {"fonte": "storico fino al %s, poi %s" % (cpi_s.index[-1].strftime("%Y-%m"), da_fred("CPIAUCNS")),
                    "ultimo": str(cpi.index[-1].date())[:7]}
    oggi = pd.Timestamp(a.oggi) if a.oggi else sp.index[-1]
    sp10 = sp[sp.index > oggi - pd.DateOffset(years=ANNI_MOBILI)]

    # l'oro: future GC=F sulla scala del fixing LBMA dello storico (mediana dei rapporti di fine mese, come
    # _tattico_calcolo); per le verifiche il fixing LBMA giornaliero di un file locale
    gstor = pd.to_numeric(storico["Gold"], errors="coerce").dropna()
    oro_g, k_oro, px_o = None, 1.0, None
    try:
        if a.oro_lbma:
            J = json.load(open(a.oro_lbma))
            oro_g = pd.Series({pd.Timestamp(x["d"]): x["v"][0] for x in J if x["v"] and x["v"][0]},
                              dtype=float).sort_index()
            fonti["oro"] = {"fonte": "LBMA PM (file locale)", "ultimo": str(oro_g.index[-1].date())}
            px_o = oro_g
        else:
            gc = yh("GC=F")["close"]
            m = gc.groupby(gc.index.to_period("M")).last(); m.index = m.index.to_timestamp()
            ov = [x for x in m.index if x in gstor.index and x < m.index[-1]]
            k_oro = float(np.median([gstor[x] / m[x] for x in ov])) if ov else 1.0
            oro_g = gc * k_oro
            px_o = gc
            fonti["oro"] = {"fonte": fonte_y("GC=F"), "ultimo": str(gc.index[-1].date()), "scala": k_oro}
    except Exception as e:
        avvisi.append("oro: %s; resta l'ultimo valore dello storico" % str(e)[:80])

    frame, bordi, mesi, mesi_cpi = mesi_mobili(storico, sp10, y10, y3, cpi, oggi, oro_g)
    n_cal = len(frame) - len(bordi)                          # righe dello storico tenute: i0 in base.js
    assert B["date"][n_cal - 1] == frame.index[n_cal - 1].strftime("%Y-%m")
    dF = compute_market_stats(frame.copy())
    # la riga del mese che comincia oggi: copia dell'ultima, come stato_live; i segnali la leggono a t-1
    prox = dF.index[-1] + pd.DateOffset(months=1)
    mese_prox = mese_di(dF.index[-1], prox)
    mesi_r = mesi + [mese_prox]                              # mese di calendario di ogni riga della coda
    dFp = pd.concat([dF, dF.iloc[[-1]].set_axis(pd.DatetimeIndex([prox], name=dF.index.name))])
    q, cash = gate_su(dFp)
    Lo = (1 + pd.to_numeric(dF["(R) Gold P/L"], errors="coerce").fillna(0.0)).cumprod()
    off_o, offnx_o, ind_o = tattica(Lo)
    oro_on = pd.Series(np.r_[~off_o, not offnx_o].astype(float), index=dFp.index)
    oro_on[dFp.index < "1970-01-01"] = 0.0
    liv_o = None
    ULTIMO.update(frame=frame, dF=dF, oro_on=oro_on, k_oro=k_oro, px_o=px_o, oggi=oggi)
    if px_o is not None:
        try:
            liv_o = livelli_tattici(frame["Gold"] / frame["CPI"], frame["CPI"], float(px_o.loc[:oggi].iloc[-1]), k_oro,
                                    oro_on.iloc[-2] > 0)
        except Exception as e:
            avvisi.append("livelli dell'oro: %s" % str(e)[:80])

    # le commodities: indice dello storico (AQR, poi coda PDBC; reale -> nominale col CPI dello storico) fino al taglio,
    # poi PDBC sulla sua scala; regola dell'oro E filtro dell'opzione 2 (PPI a 12 mesi oltre il 3% e produzione a 12
    # mesi in crescita, letti due mesi prima del mese di calendario della riga)
    ixB = pd.DatetimeIndex([pd.Timestamp(x + "-01") for x in B["date"]])
    col = lambda c: pd.Series(np.asarray(B["div_" + c], float), index=ixB)
    hc, cd = col("has_com"), col("coda")
    r = np.where(hc > 0, col("com"), np.where(cd > 0, col("com_coda"), np.nan))
    ok = ~np.isnan(r)
    Lr = pd.Series(np.cumprod(1 + r[ok]), index=ixB[ok])
    gcom = (Lr * pd.to_numeric(storico["CPI"], errors="coerce").reindex(Lr.index)).dropna()
    s_com = np.zeros(len(dFp)); ind_c, gt_info, liv_c, on_rule = {}, {}, None, None
    try:
        if a.com_storico:
            vals = [float(gcom.loc[:x].iloc[-1]) for _, x in bordi]
            fonti["com"] = {"fonte": "indice dello storico (verifica)", "ultimo": str(gcom.index[-1].date())[:7]}
        else:
            pdb = yh("PDBC")["adj"]
            m = pdb.groupby(pdb.index.to_period("M")).last(); m.index = m.index.to_timestamp()
            km = set(ixB[cd.to_numpy() > 0])
            ov = [x for x in m.index if x in gcom.index and x < m.index[-1] and x in km]
            k_com = float(np.median([gcom[x] / m[x] for x in ov])) if ov else 1.0
            vals = [float(pdb.loc[:x].iloc[-1]) * k_com for _, x in bordi]
            fonti["com"] = {"fonte": fonte_y("PDBC"), "ultimo": str(pdb.index[-1].date()), "scala": k_com}
        Gc = pd.concat([gcom.reindex(frame.index[:n_cal]), pd.Series(vals, index=frame.index[n_cal:])])
        Lc = (Gc / dF["CPI"]).dropna()
        off_c, offnx_c, ind_c = tattica(Lc)
        on_rule = pd.Series(np.r_[~off_c, not offnx_c].astype(float), index=Lc.index.append(pd.DatetimeIndex([prox])))
        ULTIMO.update(Lc=Lc, on_rule=on_rule)
        if not a.com_storico:
            ULTIMO.update(k_com=k_com, px_c=pdb)
            try:
                liv_c = livelli_tattici(Lc, dF["CPI"], float(pdb.loc[:oggi].iloc[-1]), k_com, on_rule.iloc[-2] > 0)
            except Exception as e:
                avvisi.append("livelli delle commodities: %s" % str(e)[:80])
        ppi, ip = fr("PPIACO"), fr("INDPRO")
        p12, i12 = dodici(ppi), dodici(ip)

        def filtro(mese):
            t = mese - pd.DateOffset(months=2)
            pp, ii = p12.loc[:t], i12.loc[:t]
            if not len(pp) or not len(ii):
                return True, None, None
            return bool(pp.iloc[-1] > 3 and ii.iloc[-1] > 0), (pp.index[-1], float(pp.iloc[-1])), \
                (ii.index[-1], float(ii.iloc[-1]))
        for i, mese in enumerate(mesi_r):
            j = n_cal + i
            g_ok, pinf, iinf = filtro(mese)
            s_com[j] = float(on_rule.loc[dFp.index[j]] > 0 and g_ok)
            if j == len(dFp) - 1:
                gt_info = dict(filtro=g_ok, ppi12=pinf and pinf[1], ppi_mese=pinf and str(pinf[0].date())[:7],
                               ip12=iinf and iinf[1], ip_mese=iinf and str(iinf[0].date())[:7],
                               regola=dict(ora=num(on_rule.iloc[-2]), prox=num(on_rule.iloc[-1])))
        fonti["ppi"] = {"fonte": da_fred("PPIACO"), "ultimo": str(ppi.index[-1].date())[:7]}
        fonti["indpro"] = {"fonte": da_fred("INDPRO"), "ultimo": str(ip.index[-1].date())[:7]}
    except Exception as e:
        avvisi.append("commodities: %s; segnale spento" % str(e)[:80])
        s_com[n_cal:] = 0.0

    # ── la coda di base.js: righe da n_cal in poi, piu' il mese che comincia oggi ──
    T = dFp.iloc[n_cal:]
    mesiB = {d: i for i, d in enumerate(B["date"])}
    oltre = dict(mom=0.0, val=0.0, set=0.0, com=0.0, com_coda=0.0, tf=0.0, ok_f=1.0, ok_set=1.0, has_com=0.0,
                 coda=1.0, has_tf=1.0)
    coda = dict(date=[str(x.date()) for x in T.index],
                Price=[num(x) for x in T["Price"]], Drawdown=[num(x) for x in T["Drawdown"]],
                RPL=[num(x) for x in T["(R) P/L"]], R10=[num(x) for x in T["(R) Interest Rates 10Y (M)"]],
                R3=[num(x) for x in T["(R) Interest Rates 3M (M)"]],
                RGold=[num(x) for x in pd.to_numeric(T["(R) Gold P/L"], errors="coerce")],
                I3=[num(x) for x in T["Interest Rates 3M"]],
                gate_q=[num(x) for x in q.iloc[n_cal:]], gate_cash=[num(x) for x in cash.iloc[n_cal:]],
                oro_on=[num(x) for x in oro_on.iloc[n_cal:]], div_s_com=[num(x) for x in s_com[n_cal:]])
    # i rendimenti e le maschere dei diversificatori non decidono niente: quelli dello storico al mese di calendario
    # della riga, oltre lo storico zero con i diversificatori disponibili
    for c, v0 in oltre.items():
        coda["div_" + c] = [num(B["div_" + c][mesiB[m.strftime("%Y-%m")]]) if m.strftime("%Y-%m") in mesiB else v0
                            for m in mesi_r]
    # le chiusure grezze delle righe mobili (per controllo e per la pagina) e il mese del CPI che hanno letto
    grezzi = {c: [num(x) for x in frame[c].iloc[n_cal:]] for c in ("Price", "Dividend", "Earnings", "CPI",
                                                                    "Interest Rates 10Y", "Interest Rates 3M", "Gold")}
    grezzi["mese"] = [m.strftime("%Y-%m") for m in mesi]
    grezzi["mese_cpi"] = [m.strftime("%Y-%m") for m in mesi_cpi]

    # ── gli indicatori di oggi che non dipendono dalla strategia ──
    cape = dF["(TR) CAPE"]
    rel = 100 * (cape / cape.rolling(240).mean() - 1)
    infl = dF["CPI"].pct_change(12) * 100
    ind = dict(cape=num(cape.iloc[-1]), cape_rel=num(rel.iloc[-1]), y10=num(dF["Interest Rates 10Y"].iloc[-1]),
               y3=num(dF["Interest Rates 3M"].iloc[-1]),
               y3_12m=num(dF["Interest Rates 3M"].iloc[-1] - dF["Interest Rates 3M"].iloc[-13]),
               infl=num(infl.iloc[-2]), acc=num(infl.iloc[-2] - infl.iloc[-8]), acc_soglia=ACC_CASH,
               gate_q=dict(ora=num(q.iloc[-2]), prox=num(q.iloc[-1])),
               cash=dict(ora=num(cash.iloc[-2]), prox=num(cash.iloc[-1])),
               oro=dict(ora=num(oro_on.iloc[-2]), prox=num(oro_on.iloc[-1]), mesi=mesi_stato(oro_on.to_numpy(), len(oro_on) - 2),
                        **{k: num(v) for k, v in ind_o.items()}, livelli=pulisci(liv_o)),
               com=dict(ora=num(s_com[-2]), prox=num(s_com[-1]),
                        mesi=mesi_stato(np.r_[np.asarray(B["div_s_com"][:n_cal], float), s_com[n_cal:]], len(s_com) - 2),
                        **{k: num(v) for k, v in ind_c.items()}, **gt_info, livelli=pulisci(liv_c)))

    # ── chiusure giornaliere degli ultimi 2 anni, per i grafici ──
    da2 = oggi - pd.DateOffset(years=2)
    giorni = {}
    for nome, tk, nd in (("sp", "^GSPC", 2), ("pdbc", "PDBC", 4)):
        try:
            g = yh(tk)
            g = g[(g.index > da2) & (g.index <= oggi)]
            f = g["adj"] / g["close"] if tk == "PDBC" else 1.0     # PDBC aggiustato per i dividendi, come com_live
            giorni[nome] = dict(d=[str(x.date()) for x in g.index],
                                **{k[0]: [round(float(v), nd) for v in g[k] * f] for k in ("open", "high", "low", "close")})
        except Exception:
            pass
    for nome, s, nd in (("y10", y10, 3), ("y3", y3, 3), ("oro", None if oro_g is None else oro_g / k_oro, 2)):
        if s is not None:
            s = s[(s.index > da2) & (s.index <= oggi)]
            giorni[nome] = dict(d=[str(x.date()) for x in s.index], c=[round(float(v), nd) for v in s])

    # ── il nastro: inflazione, core e target dei Fed funds ──
    nastro = {}
    try:
        core = fr("CPILFESL")
        fu, fl = fr("DFEDTARU"), fr("DFEDTARL")
        c12, k12 = dodici(cpi), dodici(core)
        nastro = dict(cpi12=num(c12.iloc[-1]), cpi_mese=str(c12.index[-1].date())[:7], core12=num(k12.iloc[-1]),
                      core_mese=str(k12.index[-1].date())[:7], fed=[num(fl.iloc[-1]), num(fu.iloc[-1])],
                      fed_data=str(fu.index[-1].date()), ath=num(sp.max()), ath_data=str(sp.idxmax().date()))
    except Exception as e:
        avvisi.append("nastro: %s" % str(e)[:80])
    # v5 (16/12/2026, utente: "Anche per l'oro comunque metterei l'ATH"): il massimo delle chiusure dell'oro (GC=F, 11 anni:
    # i massimi di prima, 1980 e 2011, sono sotto i prezzi di oggi) per il nastro della mobile
    try:
        po = px_o[px_o.index <= oggi]
        nastro.update(ath_oro=num(po.max()), ath_oro_data=str(po.idxmax().date()))
    except Exception as e:
        avvisi.append("ATH dell'oro: %s" % str(e)[:80])

    # ── v8: lo stato delle serie per l'app (salute) e gli avvisi delle riserve ──
    SAL = {}
    for k, tk in (("sp", "^GSPC"), ("y10", "^TNX"), ("y3", "^IRX"), ("oro", "GC=F"), ("com", "PDBC")):
        if tk in SY:
            liv, fonte, nota = SY[tk]
            d = None if isinstance(Y.get(tk), Exception) else Y[tk][Y[tk].index <= oggi]
            SAL[k] = dict(livello=liv, fonte=fonte, ultimo=str(d.index[-1].date()) if d is not None and len(d) else None,
                          **({"nota": nota[:300]} if nota else {}))
            if liv:
                avvisi.append("%s %s (%s)" % (tk, {1: "da " + fonte, 2: "dalla serie salvata", 3: "assente"}[liv], nota[:150]))
    for k, ids in (("cpi", ["CPIAUCNS"]), ("core", ["CPILFESL"]), ("ppi", ["PPIACO"]), ("indpro", ["INDPRO"]),
                   ("fed", ["DFEDTARU", "DFEDTARL"])):
        xs = [FR.get(i) for i in ids]
        if any(x is None or isinstance(x, Exception) for x in xs):
            nota = "; ".join(str(x)[:150] for x in xs if isinstance(x, Exception))
            SAL[k] = dict(livello=3, fonte="", ultimo=None, nota=nota[:300])
            avvisi.append("%s assente (%s)" % ("/".join(ids), nota[:150]))
            continue
        liv, u = max(x[1] for x in xs), str(xs[0][0].index[-1].date())
        nota = "; ".join(x[2] for x in xs if x[2])
        SAL[k] = dict(livello=liv, fonte="FRED %s%s" % ("/".join(ids), " (fredgraph.csv)" if liv == 1 else "") if liv < 2
                      else "", ultimo=u if k == "fed" else u[:7], **({"nota": nota[:300]} if nota else {}))
        if liv:
            avvisi.append("%s %s (%s)" % ("/".join(ids), "da fredgraph.csv" if liv == 1 else "dalla serie salvata",
                                          nota[:150]))
    salute = dict(livello=max(v["livello"] for v in SAL.values()), serie=SAL)

    return dict(versione=VER, creato=pd.Timestamp.now(tz="UTC").strftime("%Y-%m-%dT%H:%M:%SZ"),
                oggi=str(oggi.date()), mobili=True, i0=n_cal, mesi_mobili=len(bordi), base_fine=B["date"][-1],
                fonti=fonti, avvisi=avvisi + AVVISI_Y, coda=coda, grezzi=grezzi, ind=ind, nastro=nastro, giorni=giorni,
                salute=salute)


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--storico", required=True)
    ap.add_argument("--base", required=True)
    ap.add_argument("--uscita", required=True)
    ap.add_argument("--oggi")
    ap.add_argument("--cache")
    ap.add_argument("--oro-lbma", dest="oro_lbma")
    ap.add_argument("--com-storico", dest="com_storico", action="store_true")
    ap.add_argument("--serie")                               # v8: la cartella delle serie salvate
    ap.add_argument("--guasti", default="")                  # v8: cadute simulate per le prove
    a = ap.parse_args()
    if a.serie is None:
        a.serie = os.path.join(os.path.dirname(os.path.abspath(a.storico)), "serie")
    GUASTI.update(x.strip() for x in a.guasti.split(",") if x.strip())
    t0 = time.time()
    out = costruisci(a)
    scrivi = True
    try:                                                     # uguale a quello che c'e' gia'? allora non si tocca
        vecchio = json.load(open(a.uscita, encoding="utf-8"))
        # v4 (16/12/2026): mai tornare indietro. Se una serie finisce prima che nel file gia' pubblicato (Yahoo senza
        # l'ultima seduta, come il 16/12 alle 5 di New York), il file resta quello di prima
        ind = lambda d: {k: (v.get("d") or [""])[-1] for k, v in (d.get("giorni") or {}).items() if isinstance(v, dict)}
        nuovo, prima = ind(out), ind(vecchio)
        dietro = [k for k in prima if k in nuovo and nuovo[k] < prima[k]]
        if out["oggi"] < vecchio.get("oggi", "") or dietro:
            print("%s: NON riscritto, i dati nuovi sono piu' vecchi di quelli pubblicati (chiusura %s contro %s; serie "
                  "indietro: %s). Yahoo senza l'ultima seduta?" % (os.path.basename(a.uscita), out["oggi"], vecchio.get("oggi"),
                  ", ".join("%s %s<%s" % (k, nuovo[k], prima[k]) for k in dietro) or "nessuna"))
            return                                           # v8: e le serie salvate restano come sono
        if {k: v for k, v in vecchio.items() if k != "creato"} == \
                json.loads(json.dumps({k: v for k, v in out.items() if k != "creato"}, allow_nan=False)):
            print("%s: invariato (chiusura del %s), non riscritto" % (os.path.basename(a.uscita), out["oggi"]))
            scrivi = False
    except (OSError, ValueError):
        pass
    salva_serie(a.serie, out["oggi"])                        # v8: le serie salvate, a calcolo riuscito
    if not scrivi:
        return
    tmp = a.uscita + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    os.replace(tmp, a.uscita)
    c, ind = out["coda"], out["ind"]
    print("%s: %d KB in %.1f s · oggi %s · %d mesi mobili da %s (i0 %d) · S&P 500 %.2f · 10Y %.3f · 3M %.3f"
          % (os.path.basename(a.uscita), os.path.getsize(a.uscita) // 1024, time.time() - t0, out["oggi"],
             out["mesi_mobili"], c["date"][0], out["i0"], c["Price"][-2], ind["y10"], ind["y3"]))
    for x in out["avvisi"]:
        print("  AVVISO", x)


if __name__ == "__main__":
    main()
