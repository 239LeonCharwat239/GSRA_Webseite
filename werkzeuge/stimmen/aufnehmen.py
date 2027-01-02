# Alle festen Ansagen der App mit einer gewählten Stimme aufnehmen (Wunsch 22.12.: menschlich, ohne Kosten je Nutzer).
# Läuft nur bei GitHub (.github/workflows/stimmen-paket.yml), in mehreren Teilen gleichzeitig. Die Stimme kommt aus dem
# Ordner gewaehlt/ – frei erfunden, keine echte Person.
#
# Jeder Satz wird mit einem kurzen Nachsatz gesprochen und in der Pause davor geschnitten, damit er natürlich ausklingt
# (pruefen.py). Die Spracherkennung schreibt mit: Was nicht stimmt, wird neu aufgenommen und sonst weggelassen – dann
# spricht den Satz in der App das kleine Modell. Klingt ein ganzer Satz eintönig, gibt es einen zweiten Versuch; der lebendigere
# gewinnt. Aufnahmen aus einem früheren Lauf mit derselben Stimme werden geputzt, geprüft und übernommen: Neu gesprochen wird
# nur, was dazugekommen oder misslungen ist.
#
# Aufruf: python aufnehmen.py <Stimme> <Teil ab 1> <Anzahl Teile> <ansagen.json> <Zielordner> [<Ordner früherer Aufnahmen>]
import hashlib
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

from entwerfen import HIER, modell_laden
from funk import BASE, erkenner, mitschreiben, nur_der_satz, sauber
from pruefen import fassung, fassungen, melodie, mit_nachsatz, tempo_passt

VERSUCHE = 6  # ab dem dritten in anderen Worten, wenn es welche gibt (pruefen.py, ANDERS)
GRUPPE = 4  # so viele Sätze gleichzeitig: nutzt den Rechner besser aus als einer nach dem anderen
LEBENDIG = 3.0  # Halbtöne, siehe pruefen.py
ZEITGRENZE = 5 * 3600  # GitHub bricht nach 6 Stunden ab; vorher aufhören und sichern, was fertig ist


STAND = "stand.json"  # liegt bei den Aufnahmen: womit sie gesprochen sind und welcher Satz in welcher Datei steckt


def fruehere(ordner: Path, liste: list[dict], kennung: str) -> dict[str, Path]:
    """Aufnahmen aus einem früheren Lauf: Schlüssel des Satzes → Datei. Nichts, wenn Stimmprobe oder Modell andere waren"""
    if (ordner / STAND).is_file():
        stand = json.loads((ordner / STAND).read_text(encoding="utf-8"))
        if stand["kennung"] != kennung:
            return {}
        saetze = stand["saetze"]
    else:  # bis zum 23.12. nur die Nummer; die Liste wächst seitdem ausschließlich hinten
        saetze = {f"{nr:04d}": e["k"] for nr, e in enumerate(liste)}
    return {k: ordner / f"{nr}.wav" for nr, k in saetze.items() if re.fullmatch(r"\d{4}", nr) and (ordner / f"{nr}.wav").is_file()}


def main() -> None:
    name, teil, teile, ziel = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), Path(sys.argv[5])
    liste = json.loads(Path(sys.argv[4]).read_text(encoding="utf-8"))
    vorlage = json.loads((HIER / "gewaehlt.json").read_text(encoding="utf-8"))[name]
    ziel.mkdir(parents=True, exist_ok=True)
    datei = HIER / "gewaehlt" / f"{name}.wav"
    kennung = hashlib.sha256(datei.read_bytes() + BASE[1].encode()).hexdigest()
    ref, rate = sf.read(datei, dtype="float32")
    probe = (ref, vorlage["text"])
    asr = erkenner()
    start, lauf, pannen = time.time(), 0, 0
    nummern = range(teil - 1, len(liste), teile)
    beste: dict[int, float] = {}  # fertige Sätze und wie lebendig sie klingen
    vorhanden = fruehere(Path(sys.argv[6]), liste, kennung) if len(sys.argv) > 6 else {}
    for nr in nummern:
        satz, frueher = liste[nr]["t"], vorhanden.get(liste[nr]["k"])
        if not frueher:
            continue
        roh, r = sf.read(frueher, dtype="float32")
        for text in fassungen(satz):
            ton = sauber(asr, roh, r, text, probe)
            if ton is not None and tempo_passt(ton.tolist(), r, text):
                sf.write(ziel / f"{nr:04d}.wav", ton, r, subtype="PCM_16")
                beste[nr] = LEBENDIG
                break
    print(f"{len(beste)} von {len(vorhanden)} früheren Aufnahmen übernommen, {(time.time() - start) / 60:.0f} min", flush=True)
    offen = [(nr, 1) for nr in nummern if nr not in beste]  # Nummer des Satzes, wievielter Versuch
    if offen:
        torch, modell = modell_laden(BASE)
        # Die Stimmprobe endet mit einer halben Sekunde Stille: Sonst rutscht ihr letzter Laut an den Anfang der Aufnahmen
        still = np.concatenate([ref, np.zeros(rate // 2, dtype=np.float32)])
        stimme = modell.create_voice_clone_prompt(ref_audio=(still, rate), ref_text=vorlage["text"])
    while offen and time.time() - start < ZEITGRENZE:
        gruppe, offen = offen[:GRUPPE], offen[GRUPPE:]
        saetze = [fassung(liste[nr]["t"], versuch) for nr, versuch in gruppe]
        lauf += 1
        torch.manual_seed(1000 * teil + lauf)
        try:
            toene, r = modell.generate_voice_clone(
                text=[mit_nachsatz(s) for s in saetze],
                language="German",
                voice_clone_prompt=stimme,
                max_new_tokens=60 + 2 * max(len(s) for s in saetze),
            )
        except (ValueError, RuntimeError, IndexError) as e:
            pannen += 1
            print(f"Gruppe {lauf} misslungen: {e}", flush=True)
            if pannen > 10 and not beste:
                raise
            toene, r = [None] * len(gruppe), rate
        nochmal = []
        for (nr, versuch), satz, roh in zip(gruppe, saetze, toene):
            ton = None if roh is None else nur_der_satz(asr, roh, r, satz, probe)
            if ton is not None and tempo_passt(ton.tolist(), r, satz):
                lebendig = melodie(ton.tolist(), r)
                if lebendig > beste.get(nr, -1):
                    beste[nr] = lebendig
                    sf.write(ziel / f"{nr:04d}.wav", ton, r, subtype="PCM_16")
            ganzer_satz = len(re.findall(r"\w+", satz)) >= 6 and "Komma" not in satz
            if versuch < VERSUCHE and (nr not in beste or (versuch == 1 and ganzer_satz and beste[nr] < LEBENDIG)):
                nochmal.append((nr, versuch + 1))
            elif nr not in beste:
                gehoert = "nichts" if roh is None else mitschreiben(asr, np.asarray(roh, dtype=np.float32).reshape(-1), r)
                print(f"nicht gelungen: {satz} – verstanden: {gehoert}", flush=True)
        offen[GRUPPE:GRUPPE] = nochmal  # bald noch einmal, zusammen mit ähnlich langen Sätzen
        if lauf % 10 == 0:
            print(f"{len(beste)} fertig, {len(offen)} offen, {(time.time() - start) / 60:.0f} min", flush=True)
    stand = {"kennung": kennung, "saetze": {f"{nr:04d}": liste[nr]["k"] for nr in sorted(beste)}}
    (ziel / STAND).write_text(json.dumps(stand, ensure_ascii=False), encoding="utf-8")
    print(f"{name}, Teil {teil}: {len(beste)} fertig, {len(offen)} offen geblieben, {(time.time() - start) / 60:.0f} min")
    if len(beste) < 10:
        raise SystemExit("Kaum etwas gelungen – da stimmt etwas nicht.")


if __name__ == "__main__":
    main()
