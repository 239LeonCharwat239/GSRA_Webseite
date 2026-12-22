# Autodateien verkleinern (etwa auf ein Viertel): gleiche Daten, nur so umsortiert, dass sie sich gut packen lassen.
#
#   Datei: „GSZ1“, Länge der ausgepackten Datei (u32), danach gzip. Gepackt sind nacheinander: Kopf und Werkstoffe wie sie sind;
#   Orte als Abstand zur vorigen Ecke (je Achse erst alle niedrigen, dann alle hohen Bytes); Normalen als Abstand (je Achse);
#   Werkstoff; Himmelslicht als Abstand; Eckennummern als Abstand zur höchsten bisher benutzten Nummer (drei Byte-Ebenen);
#   zuletzt die Maße. Ausgepackt wird in app/src/auto-datei.ts (auspacken) – dort steht dieselbe Reihenfolge.
#
#   Vorhandene ungepackte Dateien nachträglich packen (Blender bringt Python mit numpy mit):
#     blender --background --factory-startup --python werkzeuge/autos/packen.py -- app/src/autos
import glob
import gzip
import os
import struct
import sys

import numpy as np

KOPF, JE_WERKSTOFF, MASSE = 20, 4, 51


def abstand(a, art):
    """Unterschied zum vorigen Wert (läuft über wie die Zahl selbst)"""
    return np.diff(a, prepend=a.dtype.type(0)).astype(art)


def packen(b):
    kennung, n, dreiecke, haube, stoffe = struct.unpack_from("<4sIIII", b)
    vor = KOPF + stoffe * JE_WERKSTOFF
    ende = vor + n * 11
    ab = ende + (-ende % 4)
    kurz = n <= 65536
    lage = np.frombuffer(b, "<i2", n * 3, vor).reshape(-1, 3)
    normale = np.frombuffer(b, "<i1", n * 3, vor + n * 6).reshape(-1, 3)
    stoff, licht = np.frombuffer(b, "<u1", n, vor + n * 9), np.frombuffer(b, "<u1", n, vor + n * 10)
    folge = np.frombuffer(b, "<u2" if kurz else "<u4", dreiecke * 3, ab).astype(np.int64)
    # Ecken in der Reihenfolge, in der die Dreiecke sie zuerst brauchen
    alt, erste = np.unique(folge, return_index=True)
    ordnung = alt[np.argsort(erste)]
    neu = np.zeros(n, np.int64)
    neu[ordnung] = np.arange(len(ordnung))
    lage, normale, stoff, licht, folge = lage[ordnung], normale[ordnung], stoff[ordnung], licht[ordnung], neu[folge]
    n = len(ordnung)
    hoechste = np.maximum.accumulate(np.concatenate([[-1], folge]))[:-1] + 1
    nummern = (hoechste - folge).astype(np.uint32)
    teile = [struct.pack("<4sIIII", kennung, n, dreiecke, haube, stoffe), b[KOPF:vor]]
    for k in range(3):
        d = abstand(lage[:, k].astype("<i2"), "<i2").view("<u2")
        d = ((d << 1) ^ (0 - (d >> 15))).astype("<u2")  # Vorzeichen ins letzte Bit: kleine Abstände haben ein leeres oberes Byte
        teile += [(d & 255).astype("u1").tobytes(), (d >> 8).astype("u1").tobytes()]
    teile += [abstand(normale[:, k].astype("i1"), "i1").tobytes() for k in range(3)]
    teile += [stoff.tobytes(), abstand(licht.astype("u1"), "u1").tobytes()]
    teile += [((nummern >> s) & 255).astype("u1").tobytes() for s in (0, 8, 16)]
    if kennung == b"GSA3":
        teile.append(b[-MASSE * 4:])
    vor = KOPF + stoffe * JE_WERKSTOFF + n * 11
    laenge = vor + (-vor % 4) + dreiecke * 3 * (2 if n <= 65536 else 4)
    if kennung == b"GSA3":
        laenge += (-laenge % 4) + MASSE * 4
    return b"GSZ1" + struct.pack("<I", laenge) + gzip.compress(b"".join(teile), 9, mtime=0)


if __name__ == "__main__":
    for pfad in sorted(glob.glob(os.path.join(sys.argv[-1], "*.auto"))):
        with open(pfad, "rb") as d:
            roh = d.read()
        if roh[:4] == b"GSZ1":
            continue
        klein = packen(roh)
        with open(pfad, "wb") as d:
            d.write(klein)
        print(f"{os.path.basename(pfad)}: {len(roh) // 1024} KB -> {len(klein) // 1024} KB")
