# Die entworfenen Stimmen echte Funksprüche sprechen lassen – mit dem großen Modell selbst (Wunsch 22.12.).
# In der ersten Runde sprach sie das kleine Modell der App nach: Der Klang litt, erste Laute fehlten („Eue Runde“).
# Fertig aufgenommene Funksprüche kosten je Nutzer nichts und brauchen auf dem PC keine Rechenzeit.
#
# Die Spracherkennung der App schreibt jeden Satz mit. Von den richtigen Aufnahmen gewinnt die mit der lebendigsten Melodie.
# Modell: Qwen3-TTS Base, Apache 2.0 – feste Fassung. Es spricht nur mit den hier erfundenen Stimmen.
#
# Aufruf: python funk.py <Stimme> <Ordner mit *_original.wav und entwurf.json>
import json
import sys
import time
from pathlib import Path

import numpy as np
import sherpa_onnx
import soundfile as sf

from entwerfen import HIER, aufbereiten, modell_laden
from pruefen import anfang_stimmt, endet_richtig, melodie, mit_nachsatz, ohne_rand, pausen_vor_nachsatz, richtig, verstanden

BASE = ("Qwen/Qwen3-TTS-12Hz-1.7B-Base", "fd4b254389122332181a7c3db7f27e918eec64e3")
PARAKEET = ("csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8", "ed5d745623472f97cfc2e6c2916ee248798fc5a8")
AUFNAHMEN = 3  # Versuche je Satz


def erkenner() -> sherpa_onnx.OfflineRecognizer:
    from huggingface_hub import snapshot_download

    o = Path(snapshot_download(PARAKEET[0], revision=PARAKEET[1], allow_patterns=["*.onnx", "tokens.txt"]))
    return sherpa_onnx.OfflineRecognizer.from_transducer(
        encoder=str(o / "encoder.int8.onnx"),
        decoder=str(o / "decoder.int8.onnx"),
        joiner=str(o / "joiner.int8.onnx"),
        tokens=str(o / "tokens.txt"),
        model_type="nemo_transducer",
        num_threads=4,
    )


def mitschreiben(asr: sherpa_onnx.OfflineRecognizer, ton: np.ndarray, rate: int, davor: np.ndarray | None = None) -> str:
    rand = np.zeros(rate // 2, dtype=np.float32)  # Stille am Rand, damit die Erkennung selbst nichts verliert
    s = asr.create_stream()
    s.accept_waveform(rate, np.concatenate([rand, ton, rand] if davor is None else [rand, davor, rand, ton, rand]))
    asr.decode_stream(s)
    return s.result.text.strip()


def passt(asr: sherpa_onnx.OfflineRecognizer, ton: np.ndarray, rate: int, satz: str, probe: tuple[np.ndarray, str] | None = None) -> bool:
    """Sagt die Aufnahme genau diesen Satz? Sonst hört die Erkennung noch einmal hin, direkt hinter der Stimmprobe (Ton und
    Text): Kurze Stücke versteht sie für sich allein oft falsch, obwohl sie richtig gesprochen sind."""
    if richtig(satz, mitschreiben(asr, ton, rate)):
        return True
    return probe is not None and endet_richtig(probe[1], satz, mitschreiben(asr, ton, rate, probe[0]))


def sauber(asr: sherpa_onnx.OfflineRecognizer, ton: np.ndarray, rate: int, satz: str, probe: tuple[np.ndarray, str] | None = None) -> np.ndarray | None:
    """Ränder geputzt (pruefen.raender) – oder None, wenn die Aufnahme nicht genau diesen Satz sagt. Stimmt der Satz auch ohne ein
    kurzes, abgesetztes Stück am Rand, gehörte es nicht dazu (Rest der Stimmprobe, „Ja“) und kommt weg, egal wie laut es ist"""

    def geputzt(t: np.ndarray) -> np.ndarray | None:
        try:
            t = aufbereiten(t, rate, satz)
        except ValueError:  # nur Stille
            return None
        return t if passt(asr, t, rate, satz, probe) else None

    gut = geputzt(ton)
    for hinten in (False, True):
        kurz = ohne_rand((ton if gut is None else gut).tolist(), rate, hinten)
        stueck = None if kurz is None else geputzt(np.asarray(kurz, dtype=np.float32))
        gut = gut if stueck is None else stueck
    return gut


def nur_der_satz(asr: sherpa_onnx.OfflineRecognizer, ton: np.ndarray, rate: int, satz: str, probe: tuple[np.ndarray, str] | None = None) -> np.ndarray | None:
    """Aufnahme ohne den Nachsatz (pruefen.py); None, wenn danach nicht genau der Satz übrig bleibt"""
    ton = np.asarray(ton, dtype=np.float32).reshape(-1)
    for stelle in pausen_vor_nachsatz(ton.tolist(), rate)[:3]:
        stueck = sauber(asr, ton[:stelle], rate, satz, probe)
        if stueck is not None:
            return stueck
    return None


def main() -> None:
    plan = json.loads((HIER / "stimmen.json").read_text(encoding="utf-8"))
    name, ziel = sys.argv[1], Path(sys.argv[2])
    werte = json.loads((ziel / "entwurf.json").read_text(encoding="utf-8"))
    asr = erkenner()
    torch, modell = modell_laden(BASE)
    ergebnis = []
    for fassung, w in werte.items():
        ref, rate = sf.read(ziel / f"{fassung}_original.wav", dtype="float32")
        stimme = modell.create_voice_clone_prompt(ref_audio=(ref, rate), ref_text=plan["stimmen"][name]["text"])
        teile, quoten, gehoert, start = [], [], [], time.time()
        for i, satz in enumerate(plan["funk"]):
            bester = None
            for versuch in range(AUFNAHMEN):
                torch.manual_seed(100 * i + versuch + 7)
                try:
                    # höchstens 12 s je Satz
                    toene, r = modell.generate_voice_clone(text=mit_nachsatz(satz), language="German", voice_clone_prompt=stimme, max_new_tokens=150)
                    ton = nur_der_satz(asr, toene[0], r, satz)
                    if ton is None and (bester or versuch + 1 < AUFNAHMEN):
                        continue
                    if ton is None:  # lieber ein Satz mit „Ja“ am Ende als gar keine Hörprobe
                        ton = aufbereiten(toene[0], r)
                except ValueError as e:
                    print(f"{fassung} Satz {i + 1}: {e}", flush=True)
                    continue
                text = mitschreiben(asr, ton, r)
                quote = verstanden(satz, text)
                wertung = (anfang_stimmt(satz, text), quote, melodie(ton.tolist(), r))
                if bester is None or wertung > bester[0]:
                    bester = (wertung, ton, r, text)
            if bester is None:
                break
            (_, quote, _), ton, r, text = bester
            quoten.append(quote)
            gehoert.append(text)
            teile += [ton, np.zeros(r * 6 // 10, dtype=np.float32)]
        if len(quoten) < len(plan["funk"]):
            print(f"{fassung}: stumm geblieben", flush=True)
            continue
        sf.write(ziel / f"{fassung}_funk.wav", np.concatenate(teile), r, subtype="PCM_16")
        e = {"name": fassung, **w, "verstanden": round(sum(quoten) / len(quoten), 3), "gehoert": gehoert}
        print(json.dumps(e, ensure_ascii=False), f"({time.time() - start:.0f} s)", flush=True)
        ergebnis.append(e)
    if not ergebnis:
        raise SystemExit("Keine Stimme hat gesprochen.")
    (ziel / f"ergebnis-{name}.json").write_text(json.dumps(ergebnis, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
