# Alle festen Ansagen der App mit einer gewählten Stimme aufnehmen (Wunsch 22.12.: menschlich, ohne Kosten je Nutzer).
# Läuft nur bei GitHub (.github/workflows/stimmen-paket.yml), in mehreren Teilen gleichzeitig. Die Stimme kommt aus dem
# Ordner gewaehlt/ – frei erfunden, keine echte Person.
#
# Jeder Satz wird mit einem kurzen Nachsatz gesprochen und in der Pause davor geschnitten, damit er natürlich ausklingt
# (pruefen.py). Die Spracherkennung schreibt mit: Was nicht stimmt, wird neu aufgenommen und sonst weggelassen – dann
# spricht die App den Satz wie bisher. Klingt ein ganzer Satz eintönig, gibt es einen zweiten Versuch; der lebendigere gewinnt.
#
# Aufruf: python aufnehmen.py <Stimme> <Teil ab 1> <Anzahl Teile> <ansagen.json> <Zielordner>
import json
import re
import sys
import time
from pathlib import Path

import soundfile as sf

from entwerfen import HIER, modell_laden
from funk import BASE, erkenner, nur_der_satz
from pruefen import melodie, mit_nachsatz, tempo

VERSUCHE = 4
GRUPPE = 4  # so viele Sätze gleichzeitig: nutzt den Rechner besser aus als einer nach dem anderen
LEBENDIG = 3.0  # Halbtöne, siehe pruefen.py
ZEITGRENZE = 5 * 3600  # GitHub bricht nach 6 Stunden ab; vorher aufhören und sichern, was fertig ist


def main() -> None:
    name, teil, teile, ziel = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), Path(sys.argv[5])
    liste = json.loads(Path(sys.argv[4]).read_text(encoding="utf-8"))
    vorlage = json.loads((HIER / "gewaehlt.json").read_text(encoding="utf-8"))[name]
    ziel.mkdir(parents=True, exist_ok=True)
    ref, rate = sf.read(HIER / "gewaehlt" / f"{name}.wav", dtype="float32")
    asr = erkenner()
    torch, modell = modell_laden(BASE)
    stimme = modell.create_voice_clone_prompt(ref_audio=(ref, rate), ref_text=vorlage["text"])
    start, lauf, pannen = time.time(), 0, 0
    offen = [(nr, 1) for nr in range(teil - 1, len(liste), teile)]  # Nummer des Satzes, wievielter Versuch
    beste: dict[int, float] = {}  # fertige Sätze und wie lebendig sie klingen
    while offen and time.time() - start < ZEITGRENZE:
        gruppe, offen = offen[:GRUPPE], offen[GRUPPE:]
        saetze = [liste[nr]["t"] for nr, _ in gruppe]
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
            ton = None if roh is None else nur_der_satz(asr, roh, r, satz)
            # zu langsam oder zu schnell = Aussetzer oder verschluckte Silben
            if ton is not None and 2 <= tempo(ton.tolist(), r, satz) <= 11:
                lebendig = melodie(ton.tolist(), r)
                if lebendig > beste.get(nr, -1):
                    beste[nr] = lebendig
                    sf.write(ziel / f"{nr:04d}.wav", ton, r, subtype="PCM_16")
            ganzer_satz = len(re.findall(r"\w+", satz)) >= 6 and "Komma" not in satz
            if versuch < VERSUCHE and (nr not in beste or (versuch == 1 and ganzer_satz and beste[nr] < LEBENDIG)):
                nochmal.append((nr, versuch + 1))
            elif nr not in beste:
                print(f"nicht gelungen: {satz}", flush=True)
        offen[GRUPPE:GRUPPE] = nochmal  # bald noch einmal, zusammen mit ähnlich langen Sätzen
        if lauf % 10 == 0:
            print(f"{len(beste)} fertig, {len(offen)} offen, {(time.time() - start) / 60:.0f} min", flush=True)
    print(f"{name}, Teil {teil}: {len(beste)} fertig, {len(offen)} offen geblieben, {(time.time() - start) / 60:.0f} min")
    if len(beste) < 10:
        raise SystemExit("Kaum etwas gelungen – da stimmt etwas nicht.")


if __name__ == "__main__":
    main()
