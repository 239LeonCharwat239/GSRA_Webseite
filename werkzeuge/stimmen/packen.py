# Aufnahmen einer Stimme zu einer Datei für die App packen. Nur Python selbst, keine Zusatzpakete.
#
# Aufbau (gelesen in app/src-tauri/src/stimmpaket.rs): „GSRA“, 4 Byte Länge des Verzeichnisses (Little Endian),
# Verzeichnis als JSON {"stimme", "titel", "saetze": {Schlüssel: [Anfang, Länge]}}, danach die Töne hintereinander.
# „@vorlage“ ist die Stimmprobe (16 Bit, 24 kHz, eine Spur), mit der die App freie Sätze in derselben Stimme spricht.
#
# Aufruf: python packen.py <Stimme> <ansagen.json> <Ordner mit 0000.opus …> <Zieldatei>
import hashlib
import json
import re
import struct
import sys
import wave
from pathlib import Path

HIER = Path(__file__).resolve().parent
VORLAGE = "@vorlage"


def packen(stimme: str, titel: str, toene: dict[str, bytes]) -> bytes:
    saetze, daten = {}, bytearray()
    for k, ton in toene.items():
        saetze[k] = [len(daten), len(ton)]
        daten += ton
    kopf = json.dumps({"stimme": stimme, "titel": titel, "saetze": saetze}, ensure_ascii=False, separators=(",", ":")).encode()
    return b"GSRA" + struct.pack("<I", len(kopf)) + kopf + bytes(daten)


def vorlage(datei: Path) -> bytes:
    with wave.open(str(datei)) as w:
        if (w.getnchannels(), w.getsampwidth(), w.getframerate()) != (1, 2, 24000):
            raise SystemExit(f"{datei.name}: erwartet eine Spur, 16 Bit, 24 kHz")
        return w.readframes(w.getnframes())


def main() -> None:
    name, ordner, ziel = sys.argv[1], Path(sys.argv[3]), Path(sys.argv[4])
    liste = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
    toene = {VORLAGE: vorlage(HIER / "gewaehlt" / f"{name}.wav")}
    for f in sorted(ordner.glob("*.opus")):
        nr = re.fullmatch(r"(\d{4})\.opus", f.name)
        ton = f.read_bytes()
        if nr and int(nr[1]) < len(liste) and ton.startswith(b"OggS") and len(ton) < 200_000:
            toene[liste[int(nr[1])]["k"]] = ton
    fehlt = [e["k"] for e in liste if e["k"] not in toene]
    if len(fehlt) > len(liste) // 4:
        raise SystemExit(f"{name}: {len(fehlt)} von {len(liste)} Aufnahmen fehlen")
    paket = packen(name, json.loads((HIER / "gewaehlt.json").read_text(encoding="utf-8"))[name]["titel"], toene)
    ziel.write_bytes(paket)
    # So steht das Paket in der App: feste Größe und Prüfsumme
    print(json.dumps({"stimme": name, "groesse": len(paket), "sha256": hashlib.sha256(paket).hexdigest(), "fehlt": fehlt}, ensure_ascii=False))


if __name__ == "__main__":
    main()
