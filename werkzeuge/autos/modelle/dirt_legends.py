# Legends Ford ’34 Coupé (Dirt und Asphalt)
# Verkleinertes Coupé der Dreißiger: Radstand 1854 mm (73 Zoll), Länge rund 3,2 m, Breite rund 1,52 m (eigenes Wissen). Schmale
# Haube mit hohem spitzen Kühler, freistehende runde Kotflügel, steile kleine Kabine, rundes Heck, Rohrbügel rundum.
from bausteine import kaefig, oeffnung, streifen
from dirt import oeffnungen, rohrbuegel
from nascar_stahl import fensternetz, grundform, scheibe_vorn

KUEHLER = [(-0.05, 0.74), (0.05, 0.74), (0.12, 0.62), (0.13, 0.42), (0.07, 0.27), (-0.07, 0.27), (-0.13, 0.42), (-0.12, 0.62)]
SEITE = [(0.17, 0.84), (0.1, 1.05), (-0.4, 1.075), (-0.42, 0.845)]


def zug(punkte, n=6):
    """weicher Verlauf durch die Punkte"""
    p, aus = [punkte[0], *punkte, punkte[-1]], []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        for i in range(n):
            t = i / n
            aus.append(tuple(0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3) for k in (0, 1)))
    return aus + [punkte[-1]]


def kotfluegel(a, x0, x1, bahn, stoff="lack"):
    """freistehender Kotflügel von x0 (am Aufbau) bis x1 (außen) entlang der Bahn (längs, hoch): oben gewölbt, außen heruntergezogen"""
    p, m = zug(bahn), 11
    oben, unten = [], []
    for i, (y, z) in enumerate(p):
        v, h = p[max(0, i - 1)], p[min(len(p) - 1, i + 1)]
        ty, tz = h[0] - v[0], h[1] - v[1]
        l = (ty * ty + tz * tz) ** 0.5
        ny, nz = tz / l, -ty / l  # nach außen (die Bahn läuft von vorn nach hinten)
        r1, r2 = [], []
        for k in range(m):
            t = k / (m - 1)
            d = 0.055 * (1 - (2 * t - 0.8) ** 2) if t < 0.9 else -0.05 * (t - 0.9) / 0.1
            for r, e in ((r1, d), (r2, d - 0.012)):
                r.append((x0 + (x1 - x0) * t, y + ny * e, z + nz * e))
        oben.append(r1[::-1])
        unten.append(r2)
    a.flaeche(oben, stoff, True)
    a.flaeche(unten, "schwarz", True)


def teile(a):
    a.ablage([(-0.42, 0.22), (-0.25, 0.25), (0.0, 0.265), (0.25, 0.25), (0.42, 0.22)], 0.24, 0.755)
    kaefig(a, 0.2, -0.36, -0.7, 0.26, 0.085)
    fensternetz(a, [(0.12, 0.85), (0.07, 1.035), (-0.33, 1.055), (-0.35, 0.85)])
    kotfluegel(a, 0.3, 0.775, [(1.262, 0.3), (1.262, 0.42), (1.2, 0.55), (1.06, 0.625), (0.9, 0.625), (0.73, 0.555), (0.6, 0.43), (0.5, 0.325), (0.38, 0.27)])
    kotfluegel(a, 0.38, 0.785, [(-0.42, 0.27), (-0.53, 0.33), (-0.62, 0.47), (-0.75, 0.6), (-0.92, 0.65), (-1.1, 0.61), (-1.23, 0.49), (-1.29, 0.35), (-1.3, 0.24)])
    # Trittbrett zwischen den Kotflügeln
    a.platte([(0.46, 0.63), (0.72, 0.61), (0.72, -0.6), (0.46, -0.62)], "oben", 0.24, 0.262, "schwarz", 0.004, True)
    # senkrechte Stäbe im Kühler, Zierleiste, Bügel rundum
    for x in (-0.09, -0.06, -0.03, 0.0, 0.03, 0.06, 0.09):
        a.platte([(a.haut_y(x, 0.5) - 0.03, 0.3), (a.haut_y(x, 0.5) - 0.012, 0.3), (a.haut_y(0, 0.66) - 0.012, 0.7 - abs(x)), (a.haut_y(0, 0.66) - 0.03, 0.7 - abs(x))], "seite", x - 0.004, x + 0.004, "metall")
    rohrbuegel(a, 1.62, 0.46, (0.24, 0.38), 0.3, "schwarz", 0.018)
    rohrbuegel(a, -1.6, 0.5, (0.26, 0.4), -0.3, "schwarz", 0.018)
    for z in (0.2, 0.31):
        a.rohr([(0.5, 0.6, z), (0.77, 0.52, z), (0.77, -0.52, z), (0.5, -0.6, z)], 0.016, "schwarz", 10, True)
    a.rohr([(-0.49, 0.927, 0.27), (0.49, 0.927, 0.27)], 0.025, "dunkelmetall", 12)
    a.rohr([(-0.48, -0.927, 0.27), (0.48, -0.927, 0.27)], 0.03, "dunkelmetall", 12)
    a.rohr([(0.14, 1.24, 0.6), (0.27, 1.3, 0.6)], 0.012, "metall", 8, True)
    a.kugel((0.29, 1.32, 0.6), (0.052, 0.05, 0.052), "metall")
    a.kugel((-0.29, 1.32, 0.6), (0.052, 0.05, 0.052), "metall")
    y = a.haut_y(0.2, 0.47, -1) or -1.5
    a.kasten(0.17, 0.23, y - 0.012, y + 0.02, 0.44, 0.5, "rot", 0.006, True)


PLAN = {
    "linien": {
        "schweller": [(1.42, 0.1, 0.24), (1.2, 0.17, 0.2), (0.6, 0.3, 0.17), (0.3, 0.4, 0.16), (-0.5, 0.42, 0.16), (-1.1, 0.4, 0.2), (-1.45, 0.32, 0.3)],
        "breit": [(1.42, 0.135, 0.42), (1.2, 0.2, 0.45), (0.6, 0.33, 0.48), (0.3, 0.44, 0.5), (-0.5, 0.47, 0.52), (-1.1, 0.44, 0.46), (-1.45, 0.35, 0.42)],
        "schulter": [(1.42, 0.125, 0.6), (1.2, 0.185, 0.63), (0.6, 0.31, 0.69), (0.3, 0.42, 0.74), (-0.5, 0.45, 0.77), (-0.8, 0.44, 0.74), (-1.1, 0.4, 0.62), (-1.45, 0.3, 0.48)],
        "guertel": [(1.42, 0.09, 0.69), (1.2, 0.14, 0.715), (0.6, 0.25, 0.765), (0.3, 0.4, 0.8), (-0.5, 0.435, 0.825), (-0.8, 0.41, 0.82), (-1.1, 0.34, 0.7), (-1.45, 0.24, 0.52)],
        "dach": [(1.42, 0.04, 0.745), (1.2, 0.07, 0.757), (0.6, 0.15, 0.792), (0.3, 0.36, 0.818), (0.24, 0.4, 0.83), (0.13, 0.405, 1.075), (-0.02, 0.4, 1.135), (-0.42, 0.4, 1.15), (-0.62, 0.385, 1.09), (-0.85, 0.34, 0.925), (-1.1, 0.26, 0.745), (-1.45, 0.13, 0.545)],
        "mitte": [(1.42, 0.762), (1.2, 0.77), (0.6, 0.805), (0.3, 0.835), (0.24, 0.847), (0.13, 1.105), (-0.02, 1.168), (-0.42, 1.185), (-0.62, 1.125), (-0.85, 0.95), (-1.1, 0.765), (-1.45, 0.56)],
    },
    "stellen": [1.42, 1.34, 1.2, 0.9, 0.6, 0.42, 0.3, 0.24, 0.13, -0.02, -0.42, -0.62, -0.85, -1.1, -1.3, -1.45],
    "kante": {"schweller": 0.4, "schulter": 0.25, "guertel": 0.2, "dach": 0.35},
    "querkanten": {0.24: (0.8, 5), 0.13: (0.6, 6), 1.42: (0.4, 5), -0.62: (0.4, 5), -1.45: (0.4, 4)},
    "woelbung": {"bug": 0.1, "bug_ab": 1.25, "bug_weite": 0.2, "heck": 0.1, "heck_ab": -1.2, "heck_weite": 0.4},
    "raeder": [(0.927, 0.27, 0.001), (-0.927, 0.27, 0.001)], "haube_ab": 0.2, "radhaus_innen": 0.4,
    "oeffnungen": [*oeffnungen(scheibe_vorn(0.2, 0.235, 0.12, 0.375, 0.365), SEITE, [(-0.23, -0.67), (0.23, -0.67), (0.21, -0.84), (-0.21, -0.84)]), oeffnung("vorn", 1.15, 1.7, 0.035, KUEHLER, 0.03)],
    "fugen": [([(0.16, 0.82), (0.16, 0.2), (-0.5, 0.2), (-0.52, 0.84)], "seite", 0.3, 0.8), ([(0.52, 0.8), (0.52, 0.2)], "seite", 0.2, 0.8)],
    "masse": {"vorn": (0.6, 0.927, 0.265, 0.18), "hinten": (0.6, -0.927, 0.265, 0.2), "halb": 1.6, "auge": (-0.12, -0.27, 0.965), "lenkrad": (-0.12, 0.03, 0.8, 0.34), "innen": (0.41, 0.76, 0.06, 0.26, 1.12, 0.07, 0.38, 0.02), "tafel": (0.12, 0.8, 0.1),
              "seite": (-0.46, 0.12, 0.3, 0.74), "seiteX": (0.3, 0.6), "dach": (0.26, -0.52, -0.06, 1.03), "lichter": [], "felge": 14},
}
AUTO = grundform(PLAN, lambda a: None, [], teile)
