# Die entworfenen Stimmen vorsprechen lassen – mit demselben kleinen Modell wie in der App (Pocket TTS, stimme.rs).
# So hört man, wie der Renningenieur später wirklich klingt. Die Spracherkennung der App schreibt mit: Was sie falsch
# versteht, ist undeutlich gesprochen („Schritt“ statt „Sprit“).
#
# Aufruf: python vorsprechen.py <Ordner mit *_original.wav> [Ordner mit den Modellen]
import difflib
import json
import re
import sys
import time
from pathlib import Path

import numpy as np
import sherpa_onnx
import soundfile as sf

HIER = Path(__file__).resolve().parent
POCKET = ("haex-space/pocket-tts-sherpa-onnx", "d8f5915ed8bd94e1aa3dbd5a219360b3bb966190", ["de/*"])
PARAKEET = ("csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8", "ed5d745623472f97cfc2e6c2916ee248798fc5a8", ["*.onnx", "tokens.txt"])


def ordner(lokal: Path | None, name: str, quelle: tuple[str, str, list[str]]) -> Path:
    if lokal:
        return lokal / name
    from huggingface_hub import snapshot_download

    return Path(snapshot_download(quelle[0], revision=quelle[1], allow_patterns=quelle[2]))


def sprecher(o: Path) -> sherpa_onnx.OfflineTts:
    c = sherpa_onnx.OfflineTtsConfig(
        model=sherpa_onnx.OfflineTtsModelConfig(
            pocket=sherpa_onnx.OfflineTtsPocketModelConfig(
                lm_flow=str(o / "lm_flow.int8.onnx"),
                lm_main=str(o / "lm_main.int8.onnx"),
                encoder=str(o / "encoder.onnx"),
                decoder=str(o / "decoder.int8.onnx"),
                text_conditioner=str(o / "text_conditioner.onnx"),
                vocab_json=str(o / "vocab.json"),
                token_scores_json=str(o / "token_scores.json"),
            ),
            num_threads=4,
        )
    )
    if not c.validate():
        raise SystemExit("Stimm-Modell unvollständig.")
    return sherpa_onnx.OfflineTts(c)


def erkenner(o: Path) -> sherpa_onnx.OfflineRecognizer:
    return sherpa_onnx.OfflineRecognizer.from_transducer(
        encoder=str(o / "encoder.int8.onnx"),
        decoder=str(o / "decoder.int8.onnx"),
        joiner=str(o / "joiner.int8.onnx"),
        tokens=str(o / "tokens.txt"),
        model_type="nemo_transducer",
        num_threads=4,
    )


def woerter(t: str) -> list[str]:
    return re.findall(r"\w+", t.lower())


def verstanden(soll: str, ist: str) -> float:
    """Anteil der Wörter, die die Spracherkennung richtig verstanden hat"""
    a, b = woerter(soll), woerter(ist)
    treffer = sum(m.size for m in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks())
    return treffer / max(1, len(a))


def main() -> None:
    ziel = Path(sys.argv[1])
    lokal = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    saetze = json.loads((HIER / "stimmen.json").read_text(encoding="utf-8"))["probe"]
    tts = sprecher(ordner(lokal, "pocket-tts-de", POCKET) / ("" if lokal else "de"))
    asr = erkenner(ordner(lokal, "parakeet-tdt-0.6b-v3-int8", PARAKEET))
    ergebnis = []
    for datei in sorted(ziel.glob("*_original.wav")):
        name = datei.name.removesuffix("_original.wav")
        ref, rate = sf.read(datei, dtype="float32")
        ref = ref if ref.ndim == 1 else ref[:, 0]
        g = sherpa_onnx.GenerationConfig()
        g.reference_audio = ref[: 10 * rate]  # wie in der App: höchstens 10 s (NUTZ_S)
        g.reference_sample_rate = rate
        teile, quoten, gehoert, rechnen, dauer = [], [], [], 0.0, 0.0
        for satz in saetze:
            start = time.time()
            ton = tts.generate(satz, g)
            rechnen += time.time() - start
            x = np.asarray(ton.samples, dtype=np.float32)
            if not len(x):
                continue
            dauer += len(x) / ton.sample_rate
            s = asr.create_stream()
            s.accept_waveform(ton.sample_rate, x)
            asr.decode_stream(s)
            gehoert.append(s.result.text.strip())
            quoten.append(verstanden(satz, gehoert[-1]))
            teile += [x, np.zeros(ton.sample_rate * 6 // 10, dtype=np.float32)]
        if len(quoten) < len(saetze):
            print(f"{name}: stumm geblieben", flush=True)
            continue
        sf.write(ziel / f"{name}_app.wav", np.concatenate(teile), tts.sample_rate, subtype="PCM_16")
        e = {"name": name, "verstanden": round(sum(quoten) / len(quoten), 3), "rechenzeit_je_sekunde": round(rechnen / dauer, 2), "gehoert": gehoert}
        print(json.dumps(e, ensure_ascii=False), flush=True)
        ergebnis.append(e)
    if not ergebnis:
        raise SystemExit("Keine Stimme hat gesprochen.")
    kennung = ergebnis[0]["name"].split("-")[1]
    (ziel / f"ergebnis-{kennung}.json").write_text(json.dumps(ergebnis, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
