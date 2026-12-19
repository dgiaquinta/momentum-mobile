#!/usr/bin/env python3
"""Segna nella copia di live.json che legge la mobile (dati_m/live/live.json) che l'ultimo giro della GitHub Action dei dati
della Live e' fallito (19/12/2026, utente: "se non li aggiorniamo per piu' di una settimana e qualcosa e' rotto a diversi
livelli, dobbiamo poterlo vedere dall'app"). Aggiunge "giro_fallito": {"quando", "run", "passi"}; il giro buono dopo lo toglie
da solo, perche' segnali_live.js ricopia dati/live.json sopra questo file. La mobile m0.89 lo dice nello stato dei dati (si
apre toccando Live). Solo la libreria standard: deve andare anche se l'installazione di numpy e pandas e' fallita.
  python3 live/giro_fallito.py dati_m/live/live.json RUN_ID "dati:failure segnali:skipped"
"""
import datetime, json, os, sys


def main():
    p, run, passi = sys.argv[1], sys.argv[2], sys.argv[3]
    if not os.path.exists(p):
        print("%s non c'e': niente da segnare" % p)
        return
    d = json.load(open(p, encoding="utf-8"))
    d["giro_fallito"] = {"quando": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "run": run,
                         "passi": passi}
    tmp = p + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(d, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, p)
    print("segnato in %s: giro %s fallito (%s)" % (p, run, passi))


if __name__ == "__main__":
    main()
