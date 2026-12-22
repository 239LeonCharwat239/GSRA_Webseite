# Neue Stimmen für den Renningenieur entwerfen (Wunsch 22.12.: menschlichere Stimmen, ohne Kosten je Nutzer).
# Läuft nur bei GitHub (.github/workflows/stimmen.yml), nie in der App: Das große Modell braucht etwa 9 GB Speicher.
#
# Die Stimmen werden aus einer Beschreibung neu erfunden (stimmen.json), es wird keine echte Person nachgebildet.
# Behalten werden nur Entwürfe, deren Tonhöhe zu einem erwachsenen Menschen passt (pruefen.py).
# Modell: Qwen3-TTS VoiceDesign, Apache 2.0 – feste Fassung, nur safetensors (keine ausführbaren Modelldateien).
# Python statt TypeScript, weil es die Modelle nur dafür gibt.
#
# Aufruf: python entwerfen.py <Stimme> <Zielordner>
import json
import sys
import time
from pathlib import Path

import numpy as np
import soundfile as sf

from pruefen import abstand, tonhoehe

VOICEDESIGN = ("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "5ecdb67327fd37bb2e042aab12ff7391903235d3")
HIER = Path(__file__).resolve().parent


def modell_laden(modell: tuple[str, str]):
    import torch
    from huggingface_hub import snapshot_download
    from qwen_tts import Qwen3TTSModel

    ordner = snapshot_download(modell[0], revision=modell[1], allow_patterns=["*.json", "*.txt", "*.safetensors"])
    # float32: Die GitHub-Rechner rechnen bfloat16 nur nachgeahmt und damit langsamer
    return torch, Qwen3TTSModel.from_pretrained(ordner, device_map="cpu", dtype=torch.float32)


def aufbereiten(ton: np.ndarray, rate: int) -> np.ndarray:
    """Stille am Rand weg, gleichmäßige Lautstärke"""
    ton = np.asarray(ton, dtype=np.float32).reshape(-1)
    fenster = max(1, rate // 50)
    laut = [i for i in range(0, len(ton), fenster) if np.sqrt(np.mean(ton[i : i + fenster] ** 2)) > 0.01]
    if not laut:
        raise ValueError("nur Stille")
    ton = ton[max(0, laut[0] - 5 * fenster) : laut[-1] + 6 * fenster]
    rms = float(np.sqrt(np.mean(ton**2)))
    return ton * min(0.1 / rms, 0.95 / float(np.max(np.abs(ton))))


def main() -> None:
    plan = json.loads((HIER / "stimmen.json").read_text(encoding="utf-8"))
    name, ziel = sys.argv[1], Path(sys.argv[2])
    s = plan["stimmen"][name]
    ziel.mkdir(parents=True, exist_ok=True)
    torch, modell = modell_laden(VOICEDESIGN)
    entwuerfe = []
    for nr in range(1, plan["versuche"] + 1):
        torch.manual_seed(1000 * nr + 23)  # gleicher Startwert = gleiche Stimme, falls wir sie noch einmal brauchen
        start = time.time()
        try:
            # höchstens 20 s Ton (das Modell rechnet 12,5 Schritte je Sekunde) – sonst redet es bei Fehlern endlos
            toene, rate = modell.generate_voice_design(
                text=s["text"], language="German", instruct=s["beschreibung"], max_new_tokens=250
            )
            ton = aufbereiten(toene[0], rate)
        except ValueError as e:
            print(f"{name}-{nr}: übersprungen ({e})", flush=True)
            continue
        dauer = len(ton) / rate
        mitte, hoch = tonhoehe(ton.tolist(), rate)
        print(f"{name}-{nr}: {dauer:.1f} s Ton in {time.time() - start:.0f} s, {mitte:.0f} Hz (bis {hoch:.0f})", flush=True)
        if 4 <= dauer <= 16 and mitte:
            entwuerfe.append((abstand(mitte, s["hz"]), nr, ton, rate, mitte, hoch))
        if sum(e[0] == 0 for e in entwuerfe) >= plan["behalten"]:
            break  # genug natürliche Stimmen beisammen
    if not entwuerfe:
        raise SystemExit("Keine brauchbare Stimme entstanden.")
    # passende zuerst, sonst die, die dem gewünschten Bereich am nächsten kommen
    werte = {}
    for weg, nr, ton, rate, mitte, hoch in sorted(entwuerfe, key=lambda e: e[:2])[: plan["behalten"]]:
        sf.write(ziel / f"{name}-{nr}_original.wav", ton, rate, subtype="PCM_16")
        werte[f"{name}-{nr}"] = {"hz": round(mitte), "hz_hoch": round(hoch), "natuerlich": weg == 0}
    (ziel / "entwurf.json").write_text(json.dumps(werte), encoding="utf-8")


if __name__ == "__main__":
    main()
