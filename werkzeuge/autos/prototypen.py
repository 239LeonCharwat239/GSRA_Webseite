# Geschlossene Prototypen (GTP/Hypercar, LMP2, LMP3): gemeinsame Grundform und Anbauteile. Jedes Auto in modelle/ setzt darauf
# seine eigene Nase, Leuchten, Seitenkästen, Finne und sein Heck. Maße: Länge 5,1 m, Breite 2,0 m, Radstand 3,15 m.
import copy

from bausteine import oeffnung, serie, streifen, waben, wischer
from formen import kreis, scheiben, spiegel

LINIEN = {
    "schweller": [(2.52, 0.86, 0.1), (2.3, 0.955, 0.065), (1.9, 0.98, 0.06), (1.0, 0.95, 0.055), (0.6, 0.925, 0.055), (-1.1, 0.95, 0.055), (-2.0, 0.965, 0.1), (-2.35, 0.95, 0.2), (-2.52, 0.93, 0.28)],
    "taille": [(2.52, 0.0), (1.3, 0.0), (0.7, 0.05), (0.0, 0.07), (-0.6, 0.05), (-1.15, 0.0), (-2.52, 0.0)],
    "breit": [(2.52, 0.88, 0.2), (2.3, 0.972, 0.27), (1.9, 0.998, 0.36), (1.55, 1.003, 0.46), (1.15, 1.0, 0.46), (0.95, 0.985, 0.42), (0.7, 0.958, 0.38), (0.0, 0.96, 0.38), (-0.7, 0.972, 0.4), (-1.15, 1.0, 0.46), (-1.6, 1.003, 0.5), (-2.1, 1.0, 0.52), (-2.52, 0.97, 0.52)],
    "schulter": [(2.52, 0.86, 0.33), (2.4, 0.92, 0.51), (2.2, 0.955, 0.67), (1.95, 0.972, 0.775), (1.7, 0.98, 0.815), (1.4, 0.98, 0.825), (1.12, 0.975, 0.795), (0.92, 0.955, 0.72), (0.7, 0.935, 0.668), (0.3, 0.93, 0.655), (-0.3, 0.935, 0.665), (-0.75, 0.95, 0.7),
                 (-1.05, 0.97, 0.785), (-1.35, 0.978, 0.848), (-1.7, 0.978, 0.862), (-2.1, 0.972, 0.84), (-2.52, 0.95, 0.79)],
    "kamm": [(2.52, 0.67, 0.34), (2.4, 0.665, 0.525), (2.2, 0.665, 0.69), (1.95, 0.67, 0.805), (1.7, 0.675, 0.852), (1.4, 0.68, 0.862), (1.12, 0.69, 0.832), (0.92, 0.715, 0.752), (0.7, 0.75, 0.69), (0.3, 0.77, 0.67), (-0.3, 0.77, 0.682), (-0.75, 0.75, 0.718),
             (-1.05, 0.735, 0.804), (-1.35, 0.725, 0.874), (-1.7, 0.72, 0.89), (-2.1, 0.72, 0.866), (-2.52, 0.73, 0.812)],
    "guertel": [(2.52, 0.52, 0.29), (2.4, 0.55, 0.36), (2.2, 0.57, 0.405), (1.95, 0.58, 0.44), (1.7, 0.585, 0.462), (1.4, 0.585, 0.48), (1.12, 0.58, 0.5), (0.92, 0.58, 0.53), (0.7, 0.59, 0.57), (0.3, 0.605, 0.62), (-0.3, 0.605, 0.645), (-0.75, 0.58, 0.662),
                (-1.05, 0.55, 0.668), (-1.35, 0.5, 0.662), (-1.7, 0.46, 0.64), (-2.1, 0.42, 0.6), (-2.52, 0.4, 0.56)],
    "dach": [(2.52, 0.25, 0.302), (2.4, 0.26, 0.392), (2.2, 0.27, 0.475), (1.95, 0.28, 0.54), (1.7, 0.3, 0.58), (1.4, 0.33, 0.614), (1.12, 0.42, 0.655), (0.92, 0.455, 0.742), (0.6, 0.455, 0.875), (0.25, 0.44, 0.972), (-0.1, 0.425, 1.008), (-0.5, 0.4, 0.998),
             (-0.9, 0.35, 0.952), (-1.35, 0.28, 0.868), (-1.7, 0.22, 0.79), (-2.1, 0.15, 0.69), (-2.52, 0.1, 0.6)],
    "mitte": [(2.52, 0.306), (2.4, 0.397), (2.2, 0.483), (1.95, 0.55), (1.7, 0.592), (1.4, 0.632), (1.12, 0.692), (0.92, 0.788), (0.6, 0.926), (0.25, 1.022), (-0.1, 1.058), (-0.5, 1.048), (-0.9, 1.0), (-1.35, 0.914), (-1.7, 0.83), (-2.1, 0.72), (-2.52, 0.62)],
}
STELLEN = [2.52, 2.42, 2.25, 2.0, 1.72, 1.4, 1.12, 0.92, 0.7, 0.3, -0.1, -0.5, -0.8, -1.08, -1.35, -1.7, -2.1, -2.35, -2.52]
RAEDER = [(1.55, 0.355, 0.392), (-1.6, 0.36, 0.397)]
MASSE = {"vorn": (0.83, 1.55, 0.355, 0.31), "hinten": (0.815, -1.6, 0.358, 0.35), "halb": 2.55, "auge": (-0.16, -0.12, 0.84), "lenkrad": (-0.16, 0.36, 0.68, 0.36),
         "innen": (0.5, 0.67, 0.5, 1.0, 1.0, 0.18, 0.47, 0.1), "tafel": (0.55, 0.72, 0.1), "seite": (-0.55, 0.2, 0.2, 0.56), "seiteX": (0.7, 1.2), "dach": (0.24, 1.35, 1.95, 0.4),
         "lichter": [(-0.85, -2.45, 0.66), (0.85, -2.45, 0.66)], "felge": 5}
# Kanzel: Frontscheibe bis weit um die Ecke, kleine Fenster in den Türen
SCHEIBE = [(-0.43, 0.9), (-0.32, 1.03), (0, 1.09), (0.32, 1.03), (0.43, 0.9), (0.445, 0.55), (0.42, 0.2), (0.3, 0.13), (0, 0.11), (-0.3, 0.13), (-0.42, 0.2), (-0.445, 0.55)]
FENSTER = [(0.1, 0.95), (-0.25, 0.965), (-0.56, 0.93), (-0.52, 0.735), (0.14, 0.715)]
KIEMEN = [([(0.7, y), (0.93, y - 0.015), (0.93, y - 0.05), (0.7, y - 0.035)], y) for y in (1.8, 1.71, 1.62, 1.53, 1.44, 1.35)]


def lueftung(reihe=KIEMEN, tiefe=0.035):
    """Schlitze über den Rädern"""
    return {"umrisse": [(u, "oben", 0.6, 1.2) for u, _ in reihe], "tiefe": tiefe, "r": 0.01}


def kanzel():
    return scheiben([], [(SCHEIBE, 0.5, 1.6)], [], [(FENSTER, 0.2, 0.7)])


# hinter dem Vorderrad ist die Flanke offen: der Kotflügel endet frei, dahinter dunkel bis zum Seitenkasten
FLANKE = {"umrisse": [([(1.13, 0.1), (1.14, 0.735), (0.96, 0.66), (0.76, 0.575), (0.66, 0.44), (0.7, 0.1)], "seite", 0.6, 1.3)], "tiefe": 0.2, "r": 0.02}


def grundteile(a, t):
    """was alle Prototypen haben; t = Maße je Auto"""
    a.ablage([(-0.42, 0.92), (-0.3, 1.02), (0.0, 1.08), (0.3, 1.02), (0.42, 0.92)], 0.78, 0.67)
    a.splitter(0.985, 1.98, 0.04, 0.056, t.get("splitter_vor", 0.05), t.get("splitter_hoch", 0.15))
    # Unterboden steht seitlich heraus, hinten hochgezogene Kante vor dem Rad
    a.platte([(0.88, 1.1), (0.985, 1.08), (1.0, 0.9), (1.0, -1.08), (0.9, -1.14)], "oben", 0.04, 0.056, "karbon", 0.003, True)
    a.platte([(-1.06, 0.045), (-0.62, 0.045), (-0.8, 0.085), (-1.04, 0.13)], "seite", 0.985, 0.996, "karbon", 0.0, True)
    # Leitflächen in der offenen Flanke
    for y, z in t.get("leit", ((1.02, 0.6), (0.92, 0.56), (0.82, 0.5))):
        a.platte([(y, 0.075), (y - 0.03, 0.075), (y - 0.05, z), (y - 0.02, z)], "seite", 0.8, 0.955, "karbon", 0.0, True)
    # Diffusor: hoch, breit, mit Finnen
    halb, hoch = t.get("diffusor", (0.86, 0.36))
    reihen = [[(max(-0.6, min(0.6, halb * (i / 6 - 1))) if y > -2.0 else halb * (i / 6 - 1), y, 0.07 + (hoch - 0.07) * (k / 8) ** 1.5) for i in range(13)] for k in range(9) for y in [-1.85 - 0.7 * k / 8]]
    a.flaeche(reihen, "karbon")
    for x in (0.16, 0.36, 0.58, halb - 0.01):
        a.platte([(-2.1, 0.06), (-2.56, 0.06), (-2.58, hoch - 0.02), (-2.3, 0.2)], "seite", x - 0.006, x + 0.006, "karbon", 0.0, True)
    # Finne von der Hutze bis zum Flügel
    if "finne" in t:
        a.platte(t["finne"], "seite", -0.007, 0.007, t.get("finne_stoff", "lack"), 0.002)
    # Heckflügel mit Endplatten bis auf die Kotflügel
    if "fluegel" in t:
        y, z, tiefe, stoff_ = t["fluegel"]
        a.fluegel(0.9, y, z, tiefe, -0.1, "karbon", 0.1, 0.05, 0.0)
        a.fluegel(0.9, y - tiefe * 0.93, z + 0.055, tiefe * 0.42, -0.42, "karbon", 0.08, 0.05, 0.0)
        a.platte(t.get("endplatte") or [(y + 0.05, z + 0.03), (y - tiefe - 0.17, z + 0.14), (y - tiefe - 0.17, z - 0.06), (y - tiefe - 0.03, 0.8), (y + 0.02, 0.8)], "seite", 0.9, 0.912, stoff_, 0.003, True)
        for x in t.get("stuetzen", (0.3,)):
            a.platte([(y + 0.12, 0.6), (y - 0.1, 0.58), (y - tiefe * 0.55, z + 0.01), (y - tiefe * 0.1, z + 0.01)], "seite", x - 0.006, x + 0.006, "karbon", 0.0, True)
    # Leuchtband quer am Heck, unter dem Flügel
    if "balken" in t:
        z = t["balken"]
        a.kasten(-0.93, 0.93, -2.545, -2.46, z - 0.035, z + 0.035, "schwarzglanz", 0.008)
        a.kasten(-0.92, 0.92, -2.552, -2.54, z - 0.008, z + 0.008, "rot", 0.002)
    # Hutze auf dem Dach: Ansaugöffnung
    if "hutze" in t:
        b, z = t["hutze"]
        a.rumpf([(0.12, -b * 0.92, b * 0.92, 0.97, z - 0.012), (0.02, -b, b, 0.97, z), (-0.35, -b * 0.95, b * 0.95, 0.96, z), (-0.9, -b * 0.55, b * 0.55, 0.88, 1.02), (-1.4, -0.03, 0.03, 0.8, 0.92)], "lack", False, 3, 0.9)
        zm = (0.99 + z) / 2 + 0.018
        a.kasten(-b * 0.78, b * 0.78, 0.08, 0.128, zm - (z - 1.0) * 0.36, zm + (z - 1.0) * 0.3, "schwarz", 0.006)
    x, y, z = t.get("spiegel", (0.8, 1.0, 0.95))
    spiegel(a, x, y, z, (x - 0.02, y + 0.12, z - 0.13), t.get("spiegel_gross", (0.085, 0.055, 0.05)))
    wischer(a, [(0.02, 1.02), (0.01, 0.75), (0.0, 0.45)])
    a.kasten(-0.035, 0.035, -2.57, -2.535, 0.4, 0.46, "rot", 0.004)
    # Antennen, Dachkamera
    z = a.haut_z(0.12, -0.25)
    a.rohr([(0.2, -0.25, z - 0.03), (0.2, -0.29, z + 0.12)], 0.003, "schwarz", 5)


def leuchtpunkte(a, punkte, r=0.022, tiefe=0.012, stoff_="led"):
    """einzelne LED-Linsen mit dunklem Ring"""
    for x, z in punkte:
        a.auflegen(kreis(x, z, r * 1.35, 14), "vorn", tiefe + 0.003, "dunkelmetall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(x, z, r, 14), "vorn", tiefe, stoff_, 1, 0.004, True, 0.05)


def auf_mass(f, laengs, breit, masse):
    """LMP2 und LMP3 sind kürzer und schmaler: Grundform auf ihre Maße gebracht (rund um die Räder reine Verschiebung)"""
    return serie(f, abbild={"laengs": laengs, "breit": breit}, masse=masse)


def prototyp(oeffnungen, anbauteile, linien=None, masse=None, fugen=(), **neu):
    f = {
        "linien": {**copy.deepcopy(LINIEN), **(linien or {})}, "stellen": STELLEN,
        "kante": {"schweller": 0.8, "schulter": 0.68, "kamm": 0.62, "guertel": 0.2, "dach": 0.35},
        "querkanten": {1.12: (0.35, 9), 2.52: (0.4, 6)}, "endkante": (0.55, 0.85),
        "woelbung": {"bug": 0.26, "bug_ab": 1.9, "bug_weite": 0.6, "heck": 0.05, "heck_ab": -2.1},
        "raeder": RAEDER, "radhaus_innen": 0.62, "haube_ab": 0.9, "flanke": (0.0, 0.66),
        "oeffnungen": [FLANKE, lueftung(), lueftung([([(0.74, y), (0.93, y - 0.012), (0.93, y - 0.045), (0.74, y - 0.033)], y) for y in (-1.45, -1.54, -1.63, -1.72, -1.81)]), *kanzel(), *oeffnungen],
        "fugen": [([(0.52, 0.66), (0.4, 0.93)], "seite", 0.2, 0.7), ([(-0.62, 0.95), (-0.6, 0.66)], "seite", 0.2, 0.7), ([(0.006, 1.2), (0.42, 1.14), (0.62, 1.2), (0.66, 0.95)], "oben", 0.3, 1.2), ([(-1.05, 0.1), (-1.03, 0.76)], "seite", 0.7, 1.3), *fugen],
        "anbauteile": anbauteile, "masse": {**copy.deepcopy(MASSE), **(masse or {})}, "splitter": "karbon",
    }
    f.update(neu)
    return f


__all__ = ["auf_mass", "prototyp", "grundteile", "leuchtpunkte", "lueftung", "oeffnung", "streifen", "waben", "kreis", "LINIEN", "MASSE", "RAEDER"]
