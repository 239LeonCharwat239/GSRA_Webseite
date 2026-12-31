# Caterham Seven mit schmalem Rahmen (S3): gemeinsame Form für den 420R und den Academy.
# Länge 3100 mm, Breite 1575 mm, Radstand 2225 mm (Auszug aus dem Fahrerhandbuch, Forum overtake.gg; Breite auch bei CarExpert),
# Reifen 13 Zoll. Übrige Linien aus Fotos der Simulation: schmale Wanne mit runder Nase, zwei Gitter übereinander, freistehende
# Vorderräder mit mitlenkenden Kotflügeln, breite Muschel-Kotflügel hinten, Käfig aus schwarzen Rohren, Auspuff rechts an der Seite.
import math

from bausteine import oeffnung, waben
from formelwagen import helm
from formen import kreis, lamellen, spiegel

ACHSE = 1.1125
V, H = (0.665, ACHSE, 0.274, 0.2), (0.655, -ACHSE, 0.276, 0.225)
MULDE = [(-0.36, 0.0), (-0.3, 0.05), (0.3, 0.05), (0.36, 0.0), (0.385, -0.35), (0.38, -0.82), (-0.38, -0.82), (-0.385, -0.35)]
GITTER = [(-0.19, 0.55), (0.19, 0.55), (0.222, 0.515), (0.215, 0.36), (0.165, 0.315), (-0.165, 0.315), (-0.215, 0.36), (-0.222, 0.515)]
UNTEN = [(-0.2, 0.288), (0.2, 0.288), (0.165, 0.228), (-0.165, 0.228)]


def bogen(a, rad, von, bis, quer, stoff_):
    """Kotflügel über dem Rad: quer = Querschnitt (x, Abstand von der Radmitte), von … bis in Grad (0 = vorn, 90 = oben)"""
    _, y, r, _ = rad
    ringe = []
    for i in range(12):
        w = math.radians(von + (bis - von) * i / 11)
        ringe.append([(x, y + math.cos(w) * d, r + math.sin(w) * d) for x, d in quer])
    a.schale(ringe, stoff_, True, 2, 0.7)


def scheibe(a):
    """Straßenzulassung: steile Frontscheibe im schwarzen Rahmen, Stofftüren mit Fenstern, Bügel nur hinten"""
    r, s = 0.019, "schwarz"
    unten, oben = [(0.43, 0.1, 0.72), (0.38, 0.115, 0.765), (0.2, 0.13, 0.795), (0.0, 0.135, 0.8)], [(0.4, -0.03, 1.0), (0.36, -0.035, 1.03), (0.2, -0.035, 1.05), (0.0, -0.035, 1.055)]
    ganz = lambda p: p + [(-x, y, z) for x, y, z in p[-2::-1]]
    a.flaeche([[tuple(u[i] + (o[i] - u[i]) * t for i in range(3)) for u, o in zip(ganz(unten), ganz(oben))] for t in (0.0, 0.5, 1.0)], "glas")
    for p, d in (([(0.45, 0.12, 0.6), *unten[:1], *oben], 0.013), (unten, 0.01)):
        a.rohr(ganz(p), d, s, 10)
        a.teile[-1]["innen"] = True  # Scheibenrahmen: auch vom Sitz aus zu sehen
    a.rohr([(0.465, 0.12, 0.6), (0.455, 0.105, 0.68), (0.44, 0.08, 0.76)], 0.016, s, 10, True)
    tuer = [(0.05, 0.7), (-0.06, 1.0), (-0.12, 1.035), (-0.56, 1.03), (-0.66, 0.98), (-0.74, 0.8), (-0.76, 0.7)]
    a.rohr([(0.438 - max(0.0, z - 0.7) * 0.14, y, z) for y, z in tuer + tuer[:1]], 0.012, s, 8, True)
    a.flaeche([[(0.434 - (z - 0.7) * 0.14, y, z) for y, z in ((v + (h - v) * t, z) for t in (0.0, 0.33, 0.67, 1.0))] for v, h, z in ((0.04, -0.75, 0.71), (0.0, -0.735, 0.82), (-0.035, -0.69, 0.93), (-0.1, -0.6, 1.025))], "glas", True)
    a.rohr(ganz([(0.41, -0.9, 0.5), (0.4, -0.9, 0.85), (0.365, -0.9, 1.02), (0.27, -0.9, 1.075), (0.0, -0.9, 1.085)]), r, s, 10)
    a.rohr([(0.35, -0.04, 1.035), (0.355, -0.5, 1.06), (0.35, -0.9, 1.045)], r, s, 10, True)
    a.rohr([(0.36, -0.9, 1.03), (0.35, -1.27, 0.72)], r, s, 10, True)
    a.rohr([(0.35, -0.9, 1.04), (-0.4, -0.9, 0.72)], r * 0.9, s, 10)
    a.rohr([(0.35, -0.3, 1.05), (0.352, -0.82, 1.055)], 0.034, "gummi", 12, True)
    a.kissen((0.0, -0.06, 0.99), (0.09, 0.014, 0.028), "schwarz", False, None, 2)
    a.rohr([(0.0, -0.055, 0.99), (0.0, -0.04, 1.045)], 0.007, "schwarz", 8)
    for x in (0.12, -0.2):
        a.rohr([(x, 0.15, 0.8), (x + 0.17, 0.135, 0.815)], 0.005, "schwarz", 6)
    # Haubenbuckel über dem Ansaugkasten
    a.rumpf([(0.98, 0.03, 0.22, 0.66, 0.715), (0.9, 0.0, 0.25, 0.65, 0.765), (0.6, -0.02, 0.26, 0.67, 0.8), (0.42, 0.0, 0.25, 0.68, 0.79), (0.32, 0.04, 0.21, 0.7, 0.765)], "lack", False, 3, 0.8)


def rohre(a):
    """Käfig: Bügel hinten und vorn, Dachstreben mit Polstern, Seitenbügel außen an der Wanne"""
    r, s = 0.019, "schwarz"

    def ganz(p):
        a.rohr(p + [(-x, y, z) for x, y, z in p[-2::-1]], r, s, 10)
    ganz([(0.41, -0.9, 0.5), (0.4, -0.9, 0.85), (0.365, -0.9, 1.02), (0.27, -0.9, 1.075), (0.0, -0.9, 1.085)])
    ganz([(0.47, 0.12, 0.47), (0.455, 0.06, 0.74), (0.41, -0.05, 0.97), (0.31, -0.09, 1.055), (0.0, -0.095, 1.07)])
    a.teile[-1]["innen"] = True  # vorderer Bügel: auch vom Sitz aus zu sehen
    for p in ([(0.35, -0.075, 1.035), (0.36, -0.5, 1.055), (0.35, -0.9, 1.04)], [(0.47, 0.12, 0.47), (0.505, -0.1, 0.45), (0.505, -0.5, 0.48), (0.47, -0.76, 0.66), (0.4, -0.9, 0.9)],
              [(0.45, 0.03, 0.82), (0.505, -0.22, 0.455)], [(0.36, -0.9, 1.03), (0.35, -1.27, 0.72)]):
        a.rohr(p, r, s, 10, True)
    a.rohr([(0.35, -0.9, 1.04), (-0.4, -0.9, 0.72)], r * 0.9, s, 10)
    a.rohr([(-0.33, -0.12, 1.055), (0.3, -0.88, 1.07)], r * 0.9, s, 10)
    a.rohr([(0.35, -0.35, 1.05), (0.352, -0.82, 1.05)], 0.034, "gummi", 12, True)
    for x in (0.41, -0.41):  # Halter an der Wanne
        a.kasten(x - 0.01, x + 0.06, 0.1, 0.14, 0.45, 0.49, "schwarz", 0.004)
        a.kasten(x - 0.06, x + 0.01, -0.92, -0.88, 0.48, 0.52, "schwarz", 0.004)
    a.kissen((0.0, -0.08, 1.015), (0.1, 0.014, 0.03), "schwarz", False, None, 2)
    a.rohr([(0.0, -0.09, 1.02), (0.0, -0.095, 1.065)], 0.008, "schwarz", 8)


def anbauteile(a, academy=False):
    waben(a, GITTER, 0.035, 1, 0.022, 0.0018)
    waben(a, UNTEN, 0.03, 1, 0.02, 0.0018)
    a.rohr([(0.0, a.haut_y(0.0, 0.44) - 0.05, 0.44), (0.0, a.haut_y(0.0, 0.44) - 0.04, 0.44)], 0.11, "schwarz", 24)
    # Haube: Lamellen, Schnellverschlüsse; Einlass an der Seite
    for y in () if academy else (0.78, 0.55):
        lamellen(a, 0.055, 0.17, y + 0.075, y - 0.075, 5, 0.012, "lack")
    for y, z in ((0.98, 0.5), (0.24, 0.52)):
        x = a.haut_x(y, z)
        a.kasten(x - 0.004, x + 0.008, y - 0.012, y + 0.012, z - 0.035, z + 0.035, "metall", 0.003, True)
    # Vorderachse: Lenker, Federbeine, Kotflügel mit Haltern
    for zi, za in ((0.2, 0.17), (0.42, 0.39)):
        for dy in (0.17, -0.17):
            a.rohr([(0.29, ACHSE + dy, zi), (0.585, ACHSE + dy * 0.1, za)], 0.011, "schwarz", 8, True, 1.0)
    a.rohr([(0.29, ACHSE + 0.1, 0.33), (0.585, ACHSE + 0.09, 0.32)], 0.009, "schwarz", 8, True, 1.0)
    a.rohr([(0.575, ACHSE, 0.16), (0.58, ACHSE, 0.4)], 0.018, "dunkelmetall", 10, True, 1.0)
    a.rohr([(0.3, 1.06, 0.5), (0.52, 1.09, 0.23)], 0.024, "k-rot", 12, True, 1.0)
    a.rohr([(0.29, 1.055, 0.515), (0.53, 1.092, 0.22)], 0.014, "metall", 10, True, 1.0)
    b0, b1, d = V[0] - V[3] / 2 - 0.004, V[0] + V[3] / 2 + 0.012, V[2] + 0.034
    bogen(a, V, 52, 190, [(b0, d - 0.004), (b0, d + 0.006), ((b0 + b1) / 2, d + 0.022), (b1, d + 0.002), (b1 + 0.002, d - 0.014), ((b0 + b1) / 2, d + 0.012)], "karbon" if academy else "lack")
    for w in (62, 150):
        c, s = math.cos(math.radians(w)), math.sin(math.radians(w))
        a.rohr([(0.525, ACHSE + c * 0.06, V[2] + s * 0.06), (0.53, ACHSE + c * 0.24, V[2] + s * 0.24), (0.57, ACHSE + c * (d + 0.004), V[2] + s * (d + 0.004))], 0.007, "schwarz", 8, True)
    # Hinterachse: Rohr unter der Wanne, Muschel-Kotflügel, runde Leuchten
    a.rohr([(0.0, -ACHSE, 0.276), (0.52, -ACHSE, 0.276)], 0.032, "schwarz", 14, True)
    d = H[2] + 0.055
    bogen(a, H, -8, 176, [(0.405, d - 0.01), (0.405, d + 0.012), (0.62, d + 0.026), (0.765, d + 0.004), (0.787, d - 0.036), (0.62, d + 0.008)], "karbon")
    for x, z in ((0.63, 0.46),):
        y = -ACHSE - 0.325
        a.rohr([(x, y + 0.03, z), (x, y - 0.014, z)], 0.036, "schwarz", 18, True)
        a.rohr([(x, y, z), (x, y - 0.018, z)], 0.029, "rot", 18, True)
    a.kasten(-0.05, 0.05, -1.375, -1.35, 0.6, 0.64, "rot", 0.004)
    # Auspuff rechts: Krümmer, Topf, Endrohr
    a.rohr([(0.3, 0.72, 0.42), (0.44, 0.6, 0.33), (0.53, 0.42, 0.27), (0.545, 0.2, 0.25)], 0.028, "metall", 14)
    a.rohr([(0.3, 0.5, 0.42), (0.43, 0.44, 0.32), (0.53, 0.33, 0.27)], 0.024, "metall", 12)
    a.rohr([(0.55, 0.22, 0.25), (0.55, 0.19, 0.25), (0.55, -0.36, 0.24), (0.55, -0.39, 0.24)], 0.073, "metall", 22)
    a.rohr([(0.55, -0.36, 0.24), (0.55, -0.6, 0.235)], 0.03, "metall", 16)
    a.rohr([(0.55, -0.5, 0.235), (0.55, -0.603, 0.235)], 0.025, "schwarz", 14)
    # Cockpit: Anzeige hinter Glas, Schalter, Sitze, Fahrer
    a.kasten(-0.29, -0.11, 0.01, 0.045, 0.73, 0.81, "schwarz", 0.006)
    a.kasten(-0.28, -0.12, 0.006, 0.01, 0.738, 0.802, "glas", 0.0)
    a.rohr([(0.08, 0.06, 0.78), (0.08, 0.05, 0.83)], 0.011, "k-rot", 10)
    for x in (-0.37, 0.03):
        a.platte([(-0.28, 0.24), (-0.28, 0.33), (-0.58, 0.35), (-0.75, 0.86), (-0.82, 0.86), (-0.78, 0.45), (-0.72, 0.22)], "seite", x, x + 0.34, "schwarz", 0.02)
    helm(a, -0.2, -0.62, 0.87)
    (scheibe if academy else rohre)(a)
    spiegel(a, *((0.56, -0.02, 0.83, (0.42, 0.0, 0.7)) if academy else (0.545, 0.08, 0.92, (0.39, 0.13, 0.73))), (0.07, 0.035, 0.04))
    # Unterboden bis zum Heck
    a.platte([(-0.36, 1.2), (0.36, 1.2), (0.4, 0.0), (0.42, -1.3), (-0.42, -1.3), (-0.4, 0.0)], "oben", 0.128, 0.142, "karbon", 0.003)
    if academy:  # runde Scheinwerfer auf Haltern vor den Rädern, Blinker darunter
        a.kugel((0.42, 1.2, 0.58), (0.088, 0.072, 0.088), "schwarz")
        a.kugel((-0.42, 1.2, 0.58), (0.088, 0.072, 0.088), "schwarz")
        for r, w, y in ((0.084, "metall", 1.27), (0.074, "led", 1.276)):
            a.rohr([(0.42, 1.24, 0.58), (0.42, y, 0.58)], r, w, 24, True)
        for s in (1, -1):
            a.rohr([(0.42 - 0.05, 1.277, 0.58 - 0.05 * s), (0.42 + 0.05, 1.277, 0.58 + 0.05 * s)], 0.005, "schwarz", 6, True)
        a.rohr([(0.28, 1.17, 0.43), (0.36, 1.18, 0.46), (0.42, 1.19, 0.52)], 0.016, "schwarz", 10, True)
        a.rohr([(0.35, 1.21, 0.44), (0.35, 1.27, 0.44)], 0.022, "k-orange", 14, True)


def wagen(teile, **masse):
    return {
        "linien": {
            "schweller": [(1.53, 0.2, 0.215), (1.45, 0.235, 0.19), (1.1, 0.29, 0.165), (0.6, 0.345, 0.15), (0.1, 0.395, 0.14), (-0.85, 0.415, 0.14), (-1.35, 0.415, 0.2)],
            "breit": [(1.53, 0.248, 0.4), (1.45, 0.285, 0.41), (1.1, 0.318, 0.42), (0.6, 0.365, 0.42), (0.1, 0.412, 0.42), (-0.85, 0.432, 0.42), (-1.35, 0.432, 0.45)],
            "schulter": [(1.53, 0.243, 0.535), (1.45, 0.272, 0.575), (1.1, 0.304, 0.622), (0.6, 0.356, 0.655), (0.1, 0.408, 0.682), (-0.85, 0.43, 0.69), (-1.35, 0.43, 0.7)],
            "guertel": [(1.53, 0.205, 0.572), (1.45, 0.232, 0.626), (1.1, 0.262, 0.678), (0.6, 0.308, 0.716), (0.15, 0.36, 0.745), (0.0, 0.37, 0.74), (-0.85, 0.392, 0.73), (-1.35, 0.392, 0.735)],
            "dach": [(1.53, 0.13, 0.584), (1.45, 0.145, 0.644), (1.1, 0.165, 0.7), (0.6, 0.195, 0.742), (0.15, 0.225, 0.778), (0.0, 0.235, 0.765), (-0.85, 0.22, 0.745), (-1.35, 0.22, 0.745)],
            "mitte": [(1.53, 0.588), (1.45, 0.65), (1.1, 0.707), (0.6, 0.751), (0.15, 0.788), (0.0, 0.772), (-0.85, 0.75), (-1.35, 0.748)],
        },
        "stellen": [1.53, 1.47, 1.35, 1.1, 0.8, 0.45, 0.15, 0.0, -0.4, -0.85, -1.1, -1.35],
        "kante": {"schweller": 0.75, "schulter": 0.35, "guertel": 0.3, "dach": 0.1}, "querkanten": {0.15: (0.35, 5), -1.35: (0.8, 2)}, "endkante": (0.45, 0.85),
        "woelbung": {"bug": 0.03, "bug_ab": 1.4, "bug_weite": 0.24, "heck": 0.0, "heck_ab": -9.0},
        "raeder": [], "radhaus_innen": 0, "haube_ab": 0.06,
        "oeffnungen": [
            {"hohl": (MULDE, 0.19, 1.2, 0.022)},
            oeffnung("oben", 0.45, 1.2, None, MULDE, 0.05),
            oeffnung("vorn", 1.2, 1.8, 0.06, GITTER, 0.04),
            oeffnung("vorn", 1.2, 1.8, 0.05, UNTEN, 0.025),
            oeffnung("oben", 0.4, 1.0, 0.02, [(-0.2, 1.12), (0.2, 1.12), (0.21, 1.095), (-0.21, 1.095)], 0.006),
            oeffnung("oben", 0.4, 1.0, 0.012, [[(0.05, 0.86), (0.175, 0.86), (0.175, 0.7), (0.05, 0.7)], [(0.05, 0.63), (0.175, 0.63), (0.175, 0.47), (0.05, 0.47)], [(-0.05, 0.86), (-0.05, 0.7), (-0.175, 0.7), (-0.175, 0.86)], [(-0.05, 0.63), (-0.05, 0.47), (-0.175, 0.47), (-0.175, 0.63)]], 0.012, "mulde", "schwarz"),
            # Einlass an der Haubenseite, schwarze Seitenwand statt Tür
            oeffnung("seite", 0.25, 0.6, 0.02, [(0.52, 0.575), (0.42, 0.6), (0.34, 0.59), (0.33, 0.545), (0.42, 0.535)], 0.015),
            oeffnung("seite", 0.25, 0.6, 0.004, [(0.04, 0.715), (-0.79, 0.72), (-0.74, 0.55), (-0.62, 0.47), (-0.04, 0.45)], 0.02, "stoff", "stoff"),
        ],
        "fugen": [([(0.006, 1.108), (0.2, 1.108), (0.3, 1.108)], "oben", 0.4, 1.0), ([(1.108, 0.6), (1.108, 0.2)], "seite", 0.2, 0.6), ([(0.17, 0.72), (0.17, 0.46)], "seite", 0.2, 0.6), ([(1.108, 0.47), (0.17, 0.47)], "seite", 0.2, 0.6)],
        "anbauteile": teile,
        "masse": {"vorn": V, "hinten": H, "halb": 1.5, "auge": (-0.2, -0.54, 0.89), "lenkrad": (-0.2, -0.14, 0.72, 0.34), "innen": (0.36, 0.735, -0.03, 0.1, 1.03, -0.08, 0.36, 0.04), "tafel": (0.0, 0.77, 0.09),
                  "seite": (0.3, 0.95, 0.2, 0.55), "seiteX": (0.25, 0.5), "dach": (0.14, 1.15, 1.42, 0.55), "lichter": [(-0.63, -1.45, 0.46), (0.63, -1.45, 0.46)], "felge": 1, **masse},
    }


__all__ = ["wagen", "anbauteile", "kreis"]
