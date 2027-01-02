# NASCAR Next Gen (Cup-Serie): gemeinsame Grundform – hohe glatte Flanken, große Räder mit Zentralverschluss, flache Schürze mit
# Auspuff in der Seite, Heckspoiler, Fensternetz. Jede Marke in modelle/ setzt ihr Gesicht darauf. 4910 × 1995 mm, Radstand 2794 mm.
from nascar_stahl import heckbild
from tourenwagen import COUPE_FENSTER, COUPE_FUGEN, COUPE_RAND, LINIEN, TEILE, oeffnung, rennteile, streifen, tourenwagen, waben

FORM = {
    "taille": [(2.24, 0.0), (1.33, 0.0), (0.7, 0.012), (0.0, 0.015), (-0.6, 0.012), (-1.0, 0.0), (-2.3, 0.0)],
    "breit": [(2.24, 0.74, 0.4), (2.08, 0.9, 0.42), (1.85, 0.96, 0.46), (1.33, 0.975, 0.54), (0.95, 0.965, 0.56), (0.76, 0.945, 0.57), (0.5, 0.932, 0.58), (0.0, 0.93, 0.6), (-0.6, 0.94, 0.62), (-0.86, 0.96, 0.63), (-1.335, 0.975, 0.65), (-1.8, 0.965, 0.67), (-2.1, 0.94, 0.68), (-2.3, 0.9, 0.68)],
    "schulter": [(2.24, 0.7, 0.575), (2.08, 0.84, 0.65), (1.85, 0.9, 0.725), (1.33, 0.925, 0.8), (0.95, 0.915, 0.825), (0.7, 0.885, 0.845), (0.4, 0.875, 0.86), (0.0, 0.872, 0.88), (-0.6, 0.88, 0.905), (-0.9, 0.9, 0.92), (-1.335, 0.915, 0.94), (-1.8, 0.9, 0.955), (-2.1, 0.875, 0.96), (-2.3, 0.84, 0.955)],
    "dach": [(2.24, 0.3, 0.645), (2.08, 0.34, 0.72), (1.85, 0.38, 0.79), (1.33, 0.44, 0.868), (1.0, 0.61, 0.91), (0.6, 0.605, 1.06), (0.2, 0.585, 1.19), (-0.2, 0.575, 1.238), (-0.7, 0.558, 1.225), (-1.15, 0.535, 1.14), (-1.55, 0.515, 1.05), (-1.9, 0.5, 1.02), (-2.3, 0.49, 1.015)],
    "mitte": [(2.24, 0.65), (2.08, 0.728), (1.85, 0.8), (1.33, 0.879), (1.0, 0.925), (0.6, 1.08), (0.2, 1.222), (-0.2, 1.276), (-0.7, 1.262), (-1.15, 1.168), (-1.55, 1.062), (-1.9, 1.027), (-2.3, 1.02)],
}
FENSTER = [([(x, z - 0.04 * max(0.0, (z - 0.95) / 0.28)) for x, z in u], p, q) for u, p, q in COUPE_FENSTER]
RAND = [(x, z - 0.04 * max(0.0, (z - 0.95) / 0.28)) for x, z in COUPE_RAND]


def nextgen(gesicht, oeffnungen):
    def anbauteile(a):
        rennteile(a, {**TEILE, "fluegel": None, "splitter": (0.93, 1.8), "splitter_z": 0.07, "splitter_vor": 0.045, "schweller": (0.95, 0.94, -0.95, 0.07, 0.085, 0.03), "spiegel": (0.93, 0.6, 1.0), "antenne": (-0.8, -0.2)})
        # Heckspoiler: durchgehendes Blech quer über das Heck, leicht nach hinten geneigt
        fuss = []
        for k in range(17):
            x = -0.8 + 0.1 * k
            y = (a.haut_y(x, 0.9, -1) or -2.2) + 0.06
            fuss.append((x, y, (a.haut_z(x, y) or 0.98) - 0.012))
        oben = max(p[2] for p in fuss) + 0.115
        for versatz, reihe in ((0.0, fuss), (-0.006, fuss[::-1])):
            a.flaeche([[(x, y + versatz, z), (x, y - 0.075 + versatz, oben)] for x, y, z in reihe], "schwarzglanz")
        # Auspuff in der Seite, Fensternetz auf der Fahrerseite, Halterungen in der Haube
        for y in (-0.1, -0.24):
            a.kasten(0.93, 0.972, y - 0.05, y + 0.05, 0.13, 0.19, "dunkelmetall", 0.01, True)
        for k in range(6):
            t = k / 5
            a.rohr([(-0.78 + 0.13 * t, 0.42 - 0.24 * t, 0.97 + 0.19 * t), (-0.78 + 0.13 * t, -0.48, 0.97 + 0.19 * t)], 0.006, "schwarz", 5)
        for y in (0.3, 0.1, -0.1, -0.3, -0.46):
            a.rohr([(-0.79, y, 0.96), (-0.64, y, 1.17 if y < 0.12 else 1.06)], 0.006, "schwarz", 5)
        for x in (0.2, 0.45):
            a.niete(x, 1.98 - x * 0.25, 0.014, "metall")
        heckbild(a, [(0.42, 0.905), (0.8, 0.9), (0.84, 0.845), (0.825, 0.75), (0.5, 0.745), (0.44, 0.79)], 0.64, (0.54, 0.6, 0.565, 0.44), 0.84)
        gesicht(a)
    return tourenwagen([
        oeffnung("oben", 0.6, 1.2, 0.03, [[(0.14, 1.36), (0.5, 1.3), (0.48, 1.16), (0.16, 1.18)]], 0.02),
        oeffnung("vorn", -2.7, -1.7, 0.02, [(-0.8, 0.4), (0.8, 0.4), (0.84, 0.22), (-0.84, 0.22)], 0.03, "karbon"),
        *oeffnungen,
    ], anbauteile, FORM, {"vorn": (0.835, 1.395, 0.352, 0.295), "hinten": (0.835, -1.4, 0.352, 0.295), "halb": 2.47, "felge": 1, "seite": (-0.5, 0.55, 0.3, 0.86), "dach": (0.42, -0.85, 0.05, 1.12), "auge": (-0.34, -0.2, 1.04)},
        FENSTER, RAND, (-0.86, -1.58, 0.5, 0.47), (), {"laengs": [(-9, -9.16), (-2.3, -2.46), (-1.75, -1.815), (-0.9, -0.965), (0.9, 0.965), (1.75, 1.815), (2.24, 2.42), (9, 9.18)], "breit": (0.7, 1.08)},
        fugen=[*COUPE_FUGEN[1:]], raeder=[(1.33, 0.345, 0.385), (-1.335, 0.345, 0.385)])


__all__ = ["nextgen", "oeffnung", "streifen", "waben", "LINIEN"]
