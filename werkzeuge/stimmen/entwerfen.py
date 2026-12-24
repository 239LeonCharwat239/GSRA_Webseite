# Neue Stimmen für den Renningenieur entwerfen (Wunsch 22.12.: menschlichere Stimmen, ohne Kosten je Nutzer).
# Läuft nur bei GitHub (.github/workflows/stimmen.yml), nie in der App: Das große Modell braucht etwa 9 GB Speicher.
#
# Die Stimmen werden aus einer Beschreibung neu erfunden (stimmen.json), es wird keine echte Person nachgebildet.
# Behalten werden Entwürfe, deren Tonhöhe zu einem erwachsenen Menschen passt und die lebendig sprechen (pruefen.py).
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

from pruefen import abstand, melodie, raender, tempo, tonhoehe

VOICEDESIGN = ("Qwen/Qwen3-TTS-12Hz-1.7B-VoiceDesign", "5ecdb67327fd37bb2e042aab12ff7391903235d3")
HIER = Path(__file__).resolve().parent


def modell_laden(modell: tuple[str, str]):
    import torch
    from huggingface_hub import snapshot_download
    from qwen_tts import Qwen3TTSModel

    ordner = snapshot_download(modell[0], revision=modell[1], allow_patterns=["*.json", "*.txt", "*.safetensors"])
    # float32: Die GitHub-Rechner rechnen bfloat16 nur nachgeahmt und damit langsamer
    return torch, Qwen3TTSModel.from_pretrained(ordner, device_map="cpu", dtype=torch.float32)


def aufbereiten(ton: np.ndarray, rate: int, satz: str = "") -> np.ndarray:
    return np.asarray(raender(np.asarray(ton, dtype=np.float32).reshape(-1).tolist(), rate, satz), dtype=np.float32)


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
        bewegt, schnell = melodie(ton.tolist(), rate), tempo(ton.tolist(), rate, s["text"])
        print(
            f"{name}-{nr}: {dauer:.1f} s Ton in {time.time() - start:.0f} s, {mitte:.0f} Hz (bis {hoch:.0f}), "
            f"Melodie {bewegt:.1f}, {schnell:.1f} Silben/s",
            flush=True,
        )
        if 4 <= dauer <= 16 and mitte:
            # 0 = alles passt; sonst, wie viel fehlt (10 Hz zählen so viel wie ein Halbton Melodie oder eine Silbe)
            weg = abstand(mitte, s["hz"]) / 10 + max(0, plan["melodie"] - bewegt) + max(0, plan["tempo"] - schnell)
            w = {"hz": round(mitte), "hz_hoch": round(hoch), "melodie": round(bewegt, 1), "tempo": round(schnell, 1), "natuerlich": weg == 0}
            entwuerfe.append((weg, nr, ton, rate, w))
        if sum(e[0] == 0 for e in entwuerfe) >= plan["behalten"]:
            break  # genug lebendige Stimmen beisammen
    if not entwuerfe:
        raise SystemExit("Keine brauchbare Stimme entstanden.")
    # passende zuerst, sonst die, denen am wenigsten fehlt
    werte = {}
    for _, nr, ton, rate, w in sorted(entwuerfe, key=lambda e: e[:2])[: plan["behalten"]]:
        sf.write(ziel / f"{name}-{nr}_original.wav", ton, rate, subtype="PCM_16")
        werte[f"{name}-{nr}"] = w
    (ziel / "entwurf.json").write_text(json.dumps(werte), encoding="utf-8")


if __name__ == "__main__":
    main()
