# Le-Mans-Prototypen der LMP1-Zeit (Porsche 919, Audi R18 …): gemeinsame Anbauteile in echten Maßen. Anders als prototypen.py (eine
# Grundform für alle) beschreibt hier jedes Auto in modelle/ seine eigenen Linien; diese Datei liefert Lippe, Unterboden, Diffusor,
# Flügel, Finne, Hutze und Kleinteile an den Stellen, die das Auto nennt.
# Reglement ab 2014: Breite höchstens 1900 mm, Überhang vorn höchstens 1000 mm, hinten höchstens 750 mm, Reifen 310/710-18. Bei 4650 mm
# Gesamtlänge (Herstellerangabe 919 und R18) und voll genutzten Überhängen bleiben 2900 mm Radstand.
import math

from bausteine import oeffnung, streifen, waben, wischer
from formen import kreis, scheiben, spiegel

ACHSE = 1.45
RAEDER = [(ACHSE, 0.353, 0.387), (-ACHSE, 0.353, 0.39)]
MASSE = {"vorn": (0.785, ACHSE, 0.355, 0.31), "hinten": (0.785, -ACHSE, 0.355, 0.31), "halb": 2.36, "felge": 5}
RADKANTE = [(-0.003, -0.05), (-0.003, 0.004), (0.006, 0.007), (0.024, 0.004), (0.038, -0.004)]


def grundteile(a, t):
    """alles, was jeder dieser Wagen hat; t = Stellen am jeweiligen Auto"""
    punkte, y0, z0 = t["ablage"]
    a.ablage([(-x, y) for x, y in punkte[::-1] if x] + punkte, y0, z0)
    if "splitter" in t:
        a.splitter(*t["splitter"], False)
    x, vorn, hinten = t["boden"]
    a.platte([(x - 0.14, vorn + 0.02), (x - 0.02, vorn), (x, vorn - 0.2), (x, hinten + 0.05), (x - 0.12, hinten)], "oben", 0.045, 0.06, "karbon", 0.003, True)
    # Diffusor: ansteigende Fläche, neben dem Hinterrad nur so breit, wie Platz ist, mit Finnen
    y0, y1, halb, hoch, finnen = t["diffusor"]
    rad = a.f["raeder"][1][0] - a.f["raeder"][1][2] - 0.01
    k = lambda u: 0.065 + (hoch - 0.065) * u ** 1.4
    reihen = []
    for i in range(10):
        y = y0 + (y1 - y0) * i / 9
        b = min(t.get("schmal", 0.61), halb) if y > rad else halb
        reihen.append([(b * (j / 6 - 1), y, k(i / 9)) for j in range(13)])
    a.flaeche(reihen, "karbon")
    for x in finnen:
        vor = min(y0 + (y1 - y0) * 0.35, rad if x > 0.6 else 9)
        a.platte([(vor, 0.058), (y1 - 0.02, 0.058), (y1 - 0.03, hoch - 0.01), (vor + (y1 - vor) * 0.5, k(0.6))], "seite", x - 0.006, x + 0.006, "karbon", 0.0, True)
    # Heckflügel: Blatt, Klappe dahinter, Endplatten
    y, z, tiefe, halb, platte, stoff_ = t["fluegel"]
    a.fluegel(halb, y, z, tiefe, -0.08, "karbon", 0.1, 0.045, 0.0)
    a.fluegel(halb, y - tiefe * 0.95, z + 0.045, tiefe * 0.4, -0.45, "karbon", 0.08, 0.05, 0.0)
    a.platte(platte, "seite", halb, halb + 0.014, stoff_, 0.004, True)
    for umriss, x in t.get("stuetzen", []):
        a.platte(umriss, "seite", x - 0.007, x + 0.007, "karbon", 0.002, True)
    if "finne" in t:
        a.platte(t["finne"], "seite", -0.009, 0.009, t.get("finne_stoff", "lack"), 0.003)
    if "hutze" in t:
        spanten, (b, ym, zu, zo) = t["hutze"]
        a.rumpf(spanten, t.get("hutze_stoff", "lack"), False, 3, 0.9)
        a.rumpf([(ym + 0.006, -b, b, zu, zo), (ym - 0.03, -b, b, zu, zo)], "schwarz", False, 2, 0.9)
    x, y, z, fuss, gross = t["spiegel"]
    spiegel(a, x, y, z, fuss, gross)
    if "wischer" in t:
        wischer(a, t["wischer"])
    for x, y, h in t.get("antennen", []):
        z = a.haut_z(x, y)
        a.rohr([(x, y, z - 0.03), (x, y - 0.02, z + h)], 0.0035, "schwarz", 6)
    if "regen" in t:
        y, z = t["regen"]
        a.kasten(-0.035, 0.035, y - 0.02, y + 0.02, z - 0.03, z + 0.03, "rot", 0.004)


def gitterlicht(a, punkte, b, h, tief=0.014, rand=True):
    """rechteckige Leuchtfelder mit runden Ecken, gesetzt in die dunkle Leuchte; punkte = Mitten (quer, hoch)"""
    for x, z in punkte:
        for r, w, t in ((1.0, "led", tief),) if not rand else ((1.22, "metall", tief + 0.003), (1.0, "led", tief)):
            a.auflegen([(x + b * r * math.copysign(abs(math.cos(q)) ** 0.5, math.cos(q)), z + h * r * math.copysign(abs(math.sin(q)) ** 0.5, math.sin(q))) for q in (2 * math.pi * k / 16 for k in range(16))], "vorn", t, w, 1, 0.004, True, 0.05)


def lamellen(a, x0, x1, zs, tief=0.05, von=-1, stoff_="karbon"):
    """waagerechte Lamellen in einer Öffnung vorn oder hinten, schräg gestellt"""
    for z in zs:
        reihen = []
        for i in range(7):
            x = x0 + (x1 - x0) * i / 6
            y = a.haut_y(x, z, von)
            if y is None:
                return
            reihen.append([(x, y - von * 0.004, z - 0.012), (x, y - von * tief, z + 0.022)])
        a.flaeche(reihen, stoff_, True)


__all__ = ["ACHSE", "RAEDER", "MASSE", "RADKANTE", "grundteile", "gitterlicht", "lamellen", "oeffnung", "streifen", "waben", "kreis", "scheiben"]
