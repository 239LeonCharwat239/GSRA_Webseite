# Macht aus den Bildern von autoseiten.ts kleine WebP-Dateien (läuft in Blender, das WebP schon kann):
#   blender --background --factory-startup --python app/werkzeuge/webp.py -- <Ordner mit PNG> <Zielordner> [Vorsatz] [Güte]
import sys
from pathlib import Path

import bpy

quelle, ziel, *rest = sys.argv[sys.argv.index("--") + 1:]
vorsatz = rest[0] if rest else ""
quelle, ziel = Path(quelle), Path(ziel)
zeilen = []
try:
    ziel.mkdir(parents=True, exist_ok=True)
    szene = bpy.context.scene
    szene.view_settings.view_transform = "Standard"  # Farben genau so lassen, wie sie sind
    szene.view_settings.look = "None"
    art = szene.render.image_settings
    art.file_format = "WEBP"
    art.color_mode = "RGBA"
    art.quality = int(rest[1]) if len(rest) > 1 else 86
    for datei in sorted(quelle.glob("*.png")):
        bild = bpy.data.images.load(str(datei))
        fertig = ziel / f"{vorsatz}{datei.stem}.webp"
        bild.save_render(str(fertig), scene=szene)
        if fertig.read_bytes()[8:12] != b"WEBP":
            raise ValueError(f"{fertig.name} ist kein WebP")
        zeilen.append(f"{fertig.name} {round(fertig.stat().st_size / 1024)} KB")
        bpy.data.images.remove(bild)
except Exception as fehler:  # im Hintergrund sieht man die Ausgabe nicht
    zeilen.append(f"FEHLER {fehler!r}")
(quelle / "fertig.txt").write_text("\n".join(zeilen), encoding="utf-8")
