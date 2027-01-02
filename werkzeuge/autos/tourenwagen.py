# Tourenwagen (TCR und Markenpokale auf Serienbasis): gemeinsame Grundform als Viertürer mit breiten Kotflügeln; jedes Auto in
# modelle/ setzt darauf Gesicht, Heck, Fenster und Maße. Grundmaße: Länge 4,55 m, Breite 1,95 m, Radstand 2,67 m.
import copy

import numpy as np

from bausteine import oeffnung, rennteile, rennwagen, scheiben, serie, streifen, waben
from formen import kreis

LINIEN = {
    "schweller": [(2.24, 0.62, 0.2), (2.08, 0.85, 0.13), (1.8, 0.92, 0.11), (0.85, 0.9, 0.11), (-0.9, 0.9, 0.11), (-1.75, 0.92, 0.13), (-2.1, 0.86, 0.22), (-2.3, 0.8, 0.3)],
    "taille": [(2.24, 0.0), (1.33, 0.0), (0.7, 0.03), (0.0, 0.04), (-0.6, 0.03), (-1.0, 0.0), (-2.3, 0.0)],
    "breit": [(2.24, 0.7, 0.4), (2.08, 0.88, 0.42), (1.85, 0.955, 0.46), (1.33, 0.975, 0.54), (0.95, 0.965, 0.55), (0.76, 0.9, 0.55), (0.5, 0.862, 0.56), (0.0, 0.857, 0.58), (-0.6, 0.868, 0.6), (-0.86, 0.94, 0.62), (-1.335, 0.975, 0.65),
              (-1.8, 0.955, 0.67), (-2.1, 0.9, 0.68), (-2.3, 0.83, 0.68)],
    "schulter": [(2.24, 0.66, 0.6), (2.08, 0.82, 0.665), (1.85, 0.885, 0.735), (1.33, 0.93, 0.815), (0.95, 0.915, 0.83), (0.7, 0.858, 0.84), (0.4, 0.832, 0.853), (0.0, 0.83, 0.872), (-0.6, 0.84, 0.897), (-0.9, 0.895, 0.915), (-1.335, 0.92, 0.935), (-1.8, 0.89, 0.95), (-2.1, 0.84, 0.955), (-2.3, 0.78, 0.95)],
    "guertel": [(2.24, 0.52, 0.665), (2.08, 0.61, 0.725), (1.85, 0.665, 0.785), (1.33, 0.7, 0.858), (1.0, 0.735, 0.893), (0.6, 0.762, 0.915), (0.0, 0.77, 0.938), (-0.6, 0.762, 0.96), (-1.335, 0.735, 0.988), (-1.8, 0.695, 1.0), (-2.3, 0.66, 1.0)],
    "dach": [(2.24, 0.3, 0.675), (2.08, 0.34, 0.742), (1.85, 0.38, 0.805), (1.33, 0.44, 0.882), (1.0, 0.61, 0.915), (0.6, 0.605, 1.08), (0.2, 0.585, 1.235), (-0.2, 0.575, 1.288), (-0.7, 0.562, 1.278), (-1.15, 0.54, 1.195), (-1.55, 0.52, 1.085), (-1.9, 0.5, 1.03), (-2.3, 0.48, 1.022)],
    "mitte": [(2.24, 0.68), (2.08, 0.75), (1.85, 0.815), (1.33, 0.893), (1.0, 0.93), (0.6, 1.1), (0.2, 1.268), (-0.2, 1.328), (-0.7, 1.316), (-1.15, 1.225), (-1.55, 1.1), (-1.9, 1.037), (-2.3, 1.028)],
}
STELLEN = [2.24, 2.15, 2.0, 1.76, 1.33, 1.0, 0.6, 0.2, -0.2, -0.7, -1.15, -1.55, -1.85, -2.1, -2.3]
RAEDER = [(1.33, 0.325, 0.365), (-1.335, 0.325, 0.365)]
FENSTER = [([(0.72, 0.94), (0.2, 1.2), (-0.03, 1.238), (-0.21, 1.244), (-0.23, 0.965)], 0.42, 1.3), ([(-0.29, 1.244), (-0.68, 1.23), (-1.0, 1.14), (-1.07, 1.02), (-0.29, 0.968)], 0.42, 1.3), ([(-1.05, 1.12), (-1.28, 1.035), (-1.12, 1.015)], 0.42, 1.3)]
RAND = [(0.82, 0.915), (0.22, 1.222), (-0.05, 1.262), (-0.7, 1.252), (-1.06, 1.146), (-1.38, 1.02), (-0.9, 0.972), (-0.3, 0.942)]
MASSE = {"vorn": (0.835, 1.33, 0.325, 0.255), "hinten": (0.835, -1.335, 0.325, 0.255), "halb": 2.3, "auge": (-0.34, -0.2, 1.08), "lenkrad": (-0.34, 0.24, 0.85, 0.42),
         "innen": (0.8, 0.83, 0.38, 1.0, 1.24, 0.22, 0.66, 0.16), "tafel": (0.46, 0.9, 0.125), "seite": (-0.55, 0.5, 0.28, 0.8), "seiteX": (0.6, 1.1), "dach": (0.3, -0.85, -0.25, 1.15),
         "lichter": [(-0.7, -2.25, 0.86), (0.7, -2.25, 0.86)], "felge": 3}
TEILE = {"scheibe": (0.63, 0.9, 1.04), "splitter": (0.95, 1.78), "splitter_z": 0.075, "splitter_vor": 0.06, "splitter_hoch": 0.24, "schweller": (0.955, 0.92, -0.93, 0.085, 0.1), "kaefig": (0.95, -0.35, -1.25), "antenne": (-0.9, -0.1),
         "spiegel": (0.95, 0.62, 1.0), "wischer": [(0.05, 0.99), (0.03, 0.75), (0.0, 0.45)], "diffusor": (-1.75, -2.26, 0.62, 0.26, (0.2, 0.42)), "fluegel": (-1.98, 1.27, 0.25, 0.84, (-2.0, 1.03), 0.5, 0.12), "stuetzen": "unten"}
TUER = ([(0.74, 0.9), (0.72, 0.6), (0.7, 0.25), (-0.26, 0.25), (-0.26, 0.95)], "seite", 0.6, 1.3)
FUGEN = [TUER, ([(-0.262, 0.25), (-0.72, 0.25), (-0.86, 0.45), (-1.0, 0.72), (-1.02, 0.95)], "seite", 0.6, 1.3), ([(0.006, 2.13), (0.4, 2.08), (0.6, 1.9), (0.66, 1.4), (0.7, 1.05)], "oben", 0.5, 1.2),
         ([(-1.76, 0.45), (-1.82, 0.7), (-2.05, 0.74)], "seite", 0.6, 1.3), ([(0.006, -1.62), (0.48, -1.62), (0.52, -1.8), (0.5, -2.26)], "oben", 0.8, 1.3)]

# Zweitürer: lange Tür, kleines Fenster dahinter, Dach läuft flacher aus
COUPE = {
    "dach": [(2.24, 0.3, 0.675), (2.08, 0.34, 0.742), (1.85, 0.38, 0.805), (1.33, 0.44, 0.882), (1.0, 0.61, 0.915), (0.6, 0.605, 1.08), (0.2, 0.585, 1.23), (-0.2, 0.572, 1.28), (-0.7, 0.552, 1.258), (-1.15, 0.525, 1.158), (-1.55, 0.5, 1.055), (-1.9, 0.48, 1.022), (-2.3, 0.46, 1.012)],
    "mitte": [(2.24, 0.68), (2.08, 0.75), (1.85, 0.815), (1.33, 0.893), (1.0, 0.93), (0.6, 1.1), (0.2, 1.262), (-0.2, 1.318), (-0.7, 1.296), (-1.15, 1.186), (-1.55, 1.068), (-1.9, 1.03), (-2.3, 1.018)],
}
COUPE_FENSTER = [([(0.72, 0.94), (0.2, 1.192), (-0.03, 1.23), (-0.5, 1.222), (-0.54, 0.968)], 0.42, 1.3), ([(-0.6, 1.214), (-0.9, 1.13), (-1.14, 1.035), (-1.08, 1.008), (-0.6, 0.972)], 0.42, 1.3)]
COUPE_RAND = [(0.82, 0.915), (0.22, 1.212), (-0.05, 1.254), (-0.55, 1.242), (-0.95, 1.142), (-1.27, 1.02), (-0.95, 0.98), (-0.3, 0.942)]
COUPE_FUGEN = [([(0.74, 0.9), (0.72, 0.6), (0.7, 0.25), (-0.5, 0.25), (-0.66, 0.5), (-0.62, 0.95)], "seite", 0.6, 1.3), *FUGEN[2:]]


def griffe(*stellen):
    return [oeffnung("seite", 0.7, 1.3, 0.012, [(y, 0.835), (y + 0.15, 0.832), (y + 0.15, 0.805), (y, 0.808)], 0.012, "dunkelmetall") for y in stellen]


def tourenwagen(oeffnungen, anbauteile, linien=None, masse=None, fenster=FENSTER, rand=RAND, heck=(-0.88, -1.62, 0.5, 0.47), tueren=(-0.2, -0.95), abbild=None, **neu):
    f = {
        "linien": {**copy.deepcopy(LINIEN), **(linien or {})}, "stellen": STELLEN, "kante": {"schweller": 0.7, "guertel": 0.35, "dach": 0.3},
        "querkanten": {1.0: (0.7, 6), 0.2: (0.3, 7), -1.55: (0.4, 6), 2.24: (0.35, 6), -2.3: (0.6, 5)}, "endkante": (0.5, 0.7),
        "woelbung": {"bug": 0.34, "bug_ab": 1.6, "bug_weite": 0.6, "heck": 0.2, "heck_ab": -1.7, "heck_weite": 0.5, "heck_neigung": 0.06},
        "raeder": RAEDER, "radhaus_innen": 0.55, "haube_ab": 0.9,
        "oeffnungen": [*scheiben(0.9, 1.06, 0.2, heck, fenster, rand, 0.67, 0.57), *griffe(*tueren), *oeffnungen],
        "fugen": FUGEN, "anbauteile": anbauteile, "masse": {**copy.deepcopy(MASSE), **(masse or {})}, "splitter": "karbon",
    }
    f.update(neu)
    f = rennwagen(f, 0.05, 0.045, 0.16, 0.35, False)
    if not abbild:
        return f
    absatz = f["absatz"]
    f = serie(f, abbild=abbild, masse=masse)
    f["absatz"] = absatz
    return f


def auf_laenge(achse, vorn, hinten):
    """Grundform auf Radstand und Überhänge eines Autos bringen (rund um die Räder nur verschoben, nichts verzerrt); Meter ab Fahrzeugmitte"""
    d = achse - 1.333
    return [(-9, -9 - (hinten - 2.3)), (-2.3, -hinten), (-1.75, -1.75 - d), (-0.9, -0.9 - d), (0.9, 0.9 + d), (1.75, 1.75 + d), (2.24, vorn), (9, 9 + vorn - 2.24)]


def heckteile(a, stoss=0.6, breit=0.8, deckel=None, rohre=(), haken=0.34, licht=0.3):
    """was das Heck eines Rennwagens gliedert: Fuge über dem Stoßfänger, Kofferklappe, Endrohre, Abschlepphaken, Regenlicht"""
    streifen(a, [(-breit, stoss + 0.012), (-breit * 0.6, stoss), (breit * 0.6, stoss), (breit, stoss + 0.012)], 0.007, "vorn", -0.0015, "schwarz", -1)
    if deckel:
        x, oben, unten = deckel
        streifen(a, [(x, oben), (x, unten + 0.03), (x - 0.03, unten), (0.0, unten)], 0.006, "vorn", -0.0015, "schwarz", -1, True)
    for x, z, r in rohre:
        y = a.haut_y(x, z, -1)
        a.rohr([(x, y + 0.12, z), (x, y - 0.035, z)], r, "metall", 20)
        a.rohr([(x, y + 0.12, z), (x, y - 0.037, z)], r * 0.84, "schwarz", 20)
    if haken:
        y = a.haut_y(0.34, haken, -1)
        a.rohr([(0.34 + 0.02 * np.cos(q), y - 0.012, haken + 0.02 * np.sin(q)) for q in np.linspace(0, 2 * np.pi, 15)], 0.005, "rot", 6)
    if licht:
        y = a.haut_y(0.0, licht, -1)
        a.kasten(-0.04, 0.04, y - 0.008, y + 0.02, licht - 0.018, licht + 0.018, "schwarzglanz", 0.004)
        a.kasten(-0.03, 0.03, y - 0.01, y, licht - 0.009, licht + 0.009, "rot", 0.002)


__all__ = ["auf_laenge", "heckteile", "tourenwagen", "rennteile", "oeffnung", "streifen", "waben", "kreis", "LINIEN", "TEILE", "FENSTER", "RAND", "FUGEN", "TUER", "COUPE", "COUPE_FENSTER", "COUPE_RAND", "COUPE_FUGEN"]
