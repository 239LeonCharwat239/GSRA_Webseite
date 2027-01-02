# NASCAR mit Stahlrädern: die Trucks und die zweite Liga (O'Reilly Series, früher Xfinity). Je eine gemeinsame Grundform in echten
# Maßen (Handbücher der Simulation), jede Marke in modelle/ setzt ihr Gesicht darauf. Formen aus der Seitenansicht des Handbuchs
# abgemessen. Beide haben glatte Flanken ohne Türen und Außenspiegel, ein Netz im Fahrerfenster und ein Blech als Heckspoiler.
#   Trucks:   4877 × 1905 mm, Radstand 2845 mm
#   O'Reilly: 4953 × 1803 mm, Radstand 2794 mm
import numpy as np

from bausteine import antennen, kaefig, oeffnung, rennwagen, schwarz_rand, streifen, waben

RADKANTE = [(-0.006, -0.06), (-0.006, 0.006), (0.004, 0.0095), (0.018, 0.008), (0.032, -0.005)]
spiegeln = lambda p: [(-x, y) for x, y in p[::-1]] + [(x, y) for x, y in p if x]


def scheibe_vorn(seite, mitte, oben, breit, breit_oben):
    return spiegeln([(0, mitte), (breit * 0.65, mitte - 0.03), (breit, seite), (breit_oben, oben + 0.03)]) + [(0, oben)]


def fensternetz(a, umriss, schritt=0.075):
    """Netz im Fahrerfenster (links): Bänder auf der Haut, innerhalb des Umrisses (längs, hoch)"""
    ys, zs = [p[0] for p in umriss], [p[1] for p in umriss]

    def schnitt(fest, quer):
        werte = []
        for p, q in zip(umriss, umriss[1:] + umriss[:1]):
            a0, a1, b0, b1 = (p[1], q[1], p[0], q[0]) if quer else (p[0], q[0], p[1], q[1])
            if (a0 > fest) != (a1 > fest):
                werte.append(b0 + (b1 - b0) * (fest - a0) / (a1 - a0))
        return sorted(werte)
    for quer, werte in ((True, np.arange(min(zs) + schritt / 2, max(zs), schritt)), (False, np.arange(min(ys) + schritt / 2, max(ys), schritt))):
        for w in werte:
            s = schnitt(w, quer)
            if len(s) < 2 or s[1] - s[0] < 0.05:
                continue
            punkte = [(t, w) if quer else (w, t) for t in np.linspace(s[0], s[1], 5)]
            haut = [a.auf("seite", p, -1) for p in punkte]
            a.rohr([tuple(p + n * 0.002) for p, n in haut if p is not None], 0.0062, "schwarz", 5)


def spoiler(a, halb, y, hoch, nach, streben=(), werkstoff="schwarzglanz"):
    """Blech quer über das Heck, unten auf der Haut, nach hinten geneigt; streben = (quer, y und z am Heck)"""
    fuss = [(x, y, (a.haut_z(x, y) or 0.95) - 0.012) for x in np.linspace(-halb, halb, 19)]
    oben = max(p[2] for p in fuss) + hoch
    for versatz, reihe in ((0.0, fuss), (-0.006, fuss[::-1])):
        a.flaeche([[(x, y0 + versatz, z), (x, y0 - nach + versatz, oben)] for x, y0, z in reihe], werkstoff)
    for x, ys, zs in streben:
        a.rohr([(x, y - nach * 0.86 - 0.006, oben - hoch * 0.14), (x, ys, zs)], 0.009, "metall", 8)


def anbau(a, t):
    x, y, m = t["scheibe"]
    f = a.f["masse"]
    a.ablage([(-x, y), (-x * 0.65, m - 0.03), (0.0, m), (x * 0.65, m - 0.03), (x, y)], f["innen"][3] - 0.07, f["innen"][1] - 0.01)
    a.splitter(*t["splitter"], 0.088, 0.112, t["vor"], 0.2, False)
    kaefig(a, *t["kaefig"])
    antennen(a, *t["antenne"])
    # Tank unter dem Heck, dunkler Boden dahinter
    y0, y1, b, z1 = t["tank"]
    a.kasten(-b, b, y1, y0, 0.19, z1, "schwarz", 0.03)
    fensternetz(a, t["netz"])
    for x, y in t["halter"]:
        a.niete(x, y, 0.012, "metall")


def feld_bahnen(a, umriss, tiefe, werkstoff, spiegeln, hoch=0.009):
    """Fläche am gewölbten Heck in schmalen waagerechten Bahnen: jede folgt der Rundung, nichts sinkt ein"""
    zs = [z for _, z in umriss]
    n = max(1, round((max(zs) - min(zs)) / hoch))
    h = (max(zs) - min(zs)) / n
    for k in range(n):
        z = min(zs) + (k + 0.5) * h
        x = sorted(ax + (bx - ax) * (z - az) / (bz - az) for (ax, az), (bx, bz) in zip(umriss, umriss[1:] + umriss[:1]) if (az > z) != (bz > z))
        if len(x) >= 2 and x[-1] - x[0] > 0.01:
            streifen(a, [(x[0], z), (x[-1], z)], h * 1.06, "vorn", tiefe, werkstoff, -1, spiegeln)


def heckbild(a, leuchte, stoss, band, breit):
    """Gliederung des glatten Hecks: dunkles Glas unter den Rückleuchten, Fuge über dem Stoßfänger, dunkles Feld mit Gitter darin
    und die Abschlepplasche; leuchte = Umriss rechts, band = (halbe Breite oben, unten, Oberkante, Unterkante)"""
    feld_bahnen(a, leuchte, -0.001, "schwarzglanz", True)
    streifen(a, [(-breit, stoss + 0.006), (-breit * 0.5, stoss), (breit * 0.5, stoss), (breit, stoss + 0.006)], 0.007, "vorn", -0.0015, "schwarz", -1)
    bo, bu, oben, unten = band
    feld = [(-bo, oben), (bo, oben), (bu, unten), (-bu, unten)]
    feld_bahnen(a, feld, -0.001, "schwarz", False)
    waben(a, [(x * 0.97, oben - 0.008 if z == oben else unten + 0.008) for x, z in feld], -0.0025, -1, 0.026, 0.0025, "dunkelmetall")
    streifen(a, [(bo + 0.05, (oben + unten) / 2 - 0.02), (bo + 0.05, (oben + unten) / 2 + 0.03)], 0.022, "vorn", -0.004, "rot", -1)


def grundform(plan, gesicht, oeffnungen, anbauteile):
    f = {
        "kante": {"schweller": 0.7, "guertel": 0.35, "dach": 0.3}, "endkante": (0.5, 0.7), "radhaus_innen": 0.5, "fuge": 0.005, "splitter": "schwarz", "radkante": RADKANTE, "absatz": [], **plan,
        "oeffnungen": [*plan["oeffnungen"], *oeffnungen], "anbauteile": lambda a: (anbauteile(a), gesicht(a)),
    }
    return rennwagen(f, 0, 0, 0, 0.25, False)


# ---------------------------------------------------------------- Trucks
T_FENSTER = [(0.43, 0.965), (0.2, 1.3), (-0.31, 1.318), (-0.33, 0.965)]
TRUCK = {
    "linien": {
        "schweller": [(2.26, 0.74, 0.085), (2.1, 0.88, 0.085), (1.85, 0.915, 0.09), (0.9, 0.915, 0.095), (-0.9, 0.915, 0.095), (-1.95, 0.915, 0.2), (-2.3, 0.905, 0.28), (-2.615, 0.89, 0.31)],
        "breit": [(2.26, 0.79, 0.42), (2.1, 0.9, 0.45), (1.85, 0.938, 0.48), (1.4225, 0.95, 0.54), (0.95, 0.944, 0.55), (0.6, 0.936, 0.56), (-0.6, 0.936, 0.58), (-0.95, 0.942, 0.58), (-1.4225, 0.95, 0.6), (-2.0, 0.945, 0.62), (-2.615, 0.925, 0.62)],
        "schulter": [(2.26, 0.77, 0.67), (2.1, 0.865, 0.74), (1.85, 0.9, 0.785), (1.4225, 0.908, 0.832), (0.95, 0.903, 0.862), (0.6, 0.9, 0.88), (-0.6, 0.905, 0.9), (-1.4225, 0.91, 0.905), (-2.0, 0.906, 0.905), (-2.615, 0.89, 0.9)],
        "guertel": [(2.26, 0.62, 0.725), (2.1, 0.71, 0.788), (1.85, 0.75, 0.826), (1.4225, 0.78, 0.868), (0.95, 0.805, 0.895), (0.6, 0.822, 0.916), (-0.5, 0.828, 0.935), (-1.4225, 0.84, 0.938), (-2.615, 0.825, 0.934)],
        "dach": [(2.26, 0.3, 0.738), (2.1, 0.35, 0.8), (1.85, 0.4, 0.84), (1.4225, 0.46, 0.886), (0.92, 0.56, 0.916), (0.78, 0.675, 0.932), (0.56, 0.665, 1.13), (0.34, 0.65, 1.335), (0.1, 0.642, 1.378), (-0.3, 0.635, 1.382), (-0.45, 0.632, 1.36), (-0.555, 0.636, 0.968), (-0.72, 0.62, 0.95), (-2.615, 0.6, 0.944)],
        "mitte": [(2.26, 0.745), (2.1, 0.808), (1.85, 0.85), (1.4225, 0.9), (0.92, 0.936), (0.78, 0.958), (0.56, 1.17), (0.34, 1.388), (0.1, 1.43), (-0.3, 1.436), (-0.45, 1.41), (-0.555, 0.976), (-0.72, 0.957), (-2.615, 0.95)],
    },
    "stellen": [2.26, 2.18, 2.02, 1.76, 1.4225, 1.05, 0.78, 0.56, 0.34, 0.1, -0.28, -0.45, -0.555, -0.72, -1.1, -1.4225, -1.9, -2.3, -2.615],
    "querkanten": {0.78: (0.7, 6), 0.34: (0.45, 7), -0.45: (0.75, 6), -0.555: (0.9, 6), 2.26: (0.35, 6), -2.615: (0.8, 4)},
    "woelbung": {"bug": 0.24, "bug_ab": 1.62, "bug_weite": 0.6, "heck": 0.03, "heck_ab": -2.1, "heck_weite": 0.4, "heck_neigung": 0.05},
    "raeder": [(1.4225, 0.352, 0.4), (-1.4225, 0.352, 0.4)], "haube_ab": 0.7,
    "oeffnungen": [
        {**schwarz_rand(scheibe_vorn(0.68, 0.79, 0.32, 0.69, 0.6), [(-0.1, -9.0), (0.1, -9.0), (0.0, -9.1)], [(0.57, 0.935), (0.245, 1.342), (-0.35, 1.35), (-0.385, 0.935)]), "tiefe": 0.003},
        {"umrisse": [(scheibe_vorn(0.695, 0.775, 0.44, 0.67, 0.605), "oben", 0.8, 1.6), (T_FENSTER, "seite", 0.42, 1.3), ([(-0.52, 1.29), (0.52, 1.29), (0.565, 1.035), (-0.565, 1.035)], "vorn", -0.62, -0.35)], "tiefe": 0.008, "r": 0.03, "boden": "glas", "wand": "schwarz"},
        oeffnung("seite", 0.6, 1.2, 0.02, [(-0.62, 0.135), (-0.74, 0.135), (-0.74, 0.115), (-0.62, 0.115)], 0.008),
        oeffnung("seite", 0.6, 1.2, 0.02, [(-0.79, 0.135), (-0.91, 0.135), (-0.91, 0.115), (-0.79, 0.115)], 0.008),
    ],
    "fugen": [([(0.006, 2.1), (0.45, 2.05), (0.7, 1.9), (0.73, 1.4), (0.75, 0.86)], "oben", 0.5, 1.2), ([(0.0, 0.83), (0.76, 0.83), (0.77, 0.45), (0.0, 0.45)], "vorn", -2.9, -2.3), ([(0.0, -0.62), (0.8, -0.62), (0.8, -2.42), (0.0, -2.42)], "oben", 0.7, 1.05)],
    "masse": {"vorn": (0.785, 1.4225, 0.352, 0.29), "hinten": (0.785, -1.4225, 0.352, 0.29), "halb": 2.45, "auge": (-0.36, -0.14, 1.17), "lenkrad": (-0.36, 0.26, 0.95, 0.42), "innen": (0.84, 0.92, 0.36, 0.76, 1.38, 0.32, 0.7, 0.07), "tafel": (0.46, 0.98, 0.125),
              "seite": (-0.42, 0.5, 0.24, 0.84), "seiteX": (0.6, 1.1), "dach": (0.44, -0.36, 0.26, 1.3), "lichter": [(-0.85, -2.6, 0.7), (0.85, -2.6, 0.7)], "felge": 10},
}


def truck(gesicht, oeffnungen):
    def anbauteile(a):
        anbau(a, {"scheibe": (0.67, 0.7, 0.79), "splitter": (0.93, 1.9), "vor": 0.05, "kaefig": (0.7, -0.34, -0.42, 0.72, 0.085), "antenne": (-0.36, -0.12), "tank": (-1.86, -2.4, 0.42, 0.4), "netz": T_FENSTER, "halter": [(0.2, 2.06), (0.52, 1.99)]})
        spoiler(a, 0.86, -2.5, 0.2, 0.1, [(x, -2.625, 0.78) for x in (-0.6, 0.0, 0.6)])
        # Längsblech links auf der Abdeckung, zwei Streben vom Dach dorthin
        a.platte([(-0.98, 0.93), (-2.12, 0.93), (-2.12, 1.025), (-1.05, 1.005)], "seite", -0.505, -0.498, "schwarz")
        a.rohr([(0.57, -0.46, 1.33), (0.5, -1.0, 0.945)], 0.014, "schwarz", 10, True)
        heckbild(a, [(0.772, 0.885), (0.875, 0.88), (0.875, 0.478), (0.772, 0.478)], 0.425, (0.42, 0.44, 0.405, 0.335), 0.86)
        streifen(a, [(-0.13, 0.775), (0.13, 0.775)], 0.045, "vorn", -0.002, "schwarzglanz", -1)
        # senkrechte Rückleuchten um die Ecke, Tankstutzen links
        streifen(a, [(0.825, 0.5), (0.825, 0.86)], 0.07, "vorn", -0.005, "rot", -1, True)
        streifen(a, [(-2.545, 0.5), (-2.545, 0.86)], 0.05, "seite", -0.005, "rot", 1, True)
        p, n = a.auf("seite", (-2.05, 0.79), -1)
        a.rohr([tuple(p - n * 0.006), tuple(p + n * 0.004)], 0.05, "schwarz", 24)
        a.rohr([tuple(p - n * 0.006), tuple(p + n * 0.0055)], 0.034, "metall", 20)
    return grundform(TRUCK, gesicht, oeffnungen, anbauteile)


# ---------------------------------------------------------------- O'Reilly Series
O_FENSTER = [(0.4, 0.952), (0.12, 1.108), (-0.1, 1.19), (-0.57, 1.206), (-0.59, 0.96)]
O_HINTEN = [(-0.68, 1.2), (-0.97, 1.166), (-1.44, 1.04), (-1.24, 0.99), (-0.69, 0.968)]
OREILLY = {
    "linien": {
        "schweller": [(2.2, 0.62, 0.085), (2.05, 0.8, 0.085), (1.8, 0.86, 0.095), (0.9, 0.862, 0.1), (-0.95, 0.862, 0.1), (-1.85, 0.862, 0.17), (-2.35, 0.835, 0.27), (-2.75, 0.79, 0.34)],
        "breit": [(2.2, 0.66, 0.42), (2.05, 0.82, 0.43), (1.85, 0.88, 0.46), (1.397, 0.9, 0.53), (1.0, 0.896, 0.55), (0.75, 0.888, 0.56), (0.4, 0.88, 0.57), (-0.6, 0.882, 0.6), (-0.95, 0.892, 0.62), (-1.397, 0.9, 0.64), (-1.9, 0.89, 0.655), (-2.4, 0.86, 0.65), (-2.75, 0.82, 0.62)],
        "schulter": [(2.2, 0.625, 0.565), (2.05, 0.765, 0.64), (1.85, 0.825, 0.705), (1.397, 0.853, 0.79), (1.0, 0.845, 0.83), (0.7, 0.832, 0.853), (0.3, 0.825, 0.873), (-0.6, 0.828, 0.907), (-0.95, 0.838, 0.92), (-1.397, 0.848, 0.935), (-1.9, 0.834, 0.94), (-2.4, 0.805, 0.93), (-2.75, 0.765, 0.915)],
        "guertel": [(2.2, 0.48, 0.625), (2.05, 0.56, 0.695), (1.85, 0.61, 0.755), (1.397, 0.645, 0.828), (1.0, 0.68, 0.87), (0.6, 0.71, 0.9), (0.0, 0.72, 0.928), (-0.6, 0.715, 0.95), (-1.397, 0.69, 0.968), (-1.9, 0.66, 0.972), (-2.4, 0.64, 0.968), (-2.75, 0.62, 0.95)],
        "dach": [(2.2, 0.28, 0.638), (2.05, 0.31, 0.712), (1.85, 0.35, 0.772), (1.397, 0.41, 0.848), (0.88, 0.5, 0.902), (0.74, 0.565, 0.928), (0.32, 0.558, 1.102), (-0.1, 0.54, 1.235), (-0.45, 0.53, 1.257), (-0.9, 0.516, 1.236), (-1.4, 0.5, 1.142), (-1.95, 0.485, 1.012), (-2.2, 0.475, 0.988), (-2.75, 0.46, 0.965)],
        "mitte": [(2.2, 0.643), (2.05, 0.718), (1.85, 0.782), (1.397, 0.86), (0.88, 0.916), (0.74, 0.945), (0.32, 1.128), (-0.1, 1.276), (-0.45, 1.299), (-0.9, 1.274), (-1.4, 1.172), (-1.95, 1.026), (-2.2, 0.997), (-2.75, 0.972)],
    },
    "stellen": [2.2, 2.11, 1.96, 1.73, 1.397, 1.05, 0.74, 0.32, -0.1, -0.5, -0.92, -1.4, -1.95, -2.2, -2.5, -2.75],
    "querkanten": {0.74: (0.7, 6), -0.1: (0.35, 7), -1.95: (0.4, 6), 2.2: (0.35, 6), -2.75: (0.7, 5)},
    "woelbung": {"bug": 0.32, "bug_ab": 1.6, "bug_weite": 0.6, "heck": 0.12, "heck_ab": -2.05, "heck_weite": 0.6, "heck_neigung": 0.7},
    "raeder": [(1.397, 0.352, 0.392), (-1.397, 0.352, 0.392)], "haube_ab": 0.66,
    "oeffnungen": [
        {"umrisse": [(scheibe_vorn(0.62, 0.77, -0.11, 0.6, 0.51), "oben", 0.72, 1.6), ([(-0.47, -1.02), (0.0, -0.98), (0.47, -1.02), (0.45, -1.84), (0.0, -1.9), (-0.45, -1.84)], "oben", 0.88, 1.6),
                     ([(0.455, 0.935), (0.13, 1.128), (-0.1, 1.211), (-0.592, 1.227), (-0.612, 0.942)], "seite", 0.42, 1.3), ([(-0.655, 1.221), (-0.98, 1.187), (-1.52, 1.038), (-1.26, 0.972), (-0.668, 0.948)], "seite", 0.42, 1.3)],
         "tiefe": 0.0035, "r": 0.022, "boden": "schwarz", "wand": "schwarz"},
        {"umrisse": [(scheibe_vorn(0.635, 0.755, 0.06, 0.58, 0.52), "oben", 0.76, 1.6), ([(-0.44, -1.06), (0.0, -1.02), (0.44, -1.06), (0.42, -1.8), (0.0, -1.86), (-0.42, -1.8)], "oben", 0.88, 1.6),
                     (O_FENSTER, "seite", 0.42, 1.3), (O_HINTEN, "seite", 0.42, 1.3)], "tiefe": 0.008, "r": 0.018, "boden": "glas", "wand": "schwarz"},
        oeffnung("seite", 0.55, 1.2, 0.02, [(-0.3, 0.14), (-0.44, 0.14), (-0.44, 0.115), (-0.3, 0.115)], 0.008),
        oeffnung("seite", 0.55, 1.2, 0.02, [(-0.49, 0.14), (-0.63, 0.14), (-0.63, 0.115), (-0.49, 0.115)], 0.008),
    ],
    "fugen": [([(0.006, 2.02), (0.36, 1.97), (0.54, 1.82), (0.6, 1.4), (0.63, 0.86)], "oben", 0.5, 1.2), ([(0.006, -2.02), (0.5, -2.02), (0.52, -2.2), (0.5, -2.4)], "oben", 0.8, 1.2)],
    "masse": {"vorn": (0.735, 1.397, 0.352, 0.29), "hinten": (0.735, -1.397, 0.352, 0.29), "halb": 2.5, "auge": (-0.33, -0.3, 1.05), "lenkrad": (-0.33, 0.13, 0.85, 0.42), "innen": (0.77, 0.83, 0.28, 0.72, 1.22, -0.08, 0.6, 0.12), "tafel": (0.34, 0.9, 0.125),
              "seite": (-0.55, 0.45, 0.24, 0.84), "seiteX": (0.55, 1.1), "dach": (0.4, -0.9, -0.05, 1.15), "lichter": [(-0.6, -2.6, 0.78), (0.6, -2.6, 0.78)], "felge": 10},
}


def oreilly(gesicht, oeffnungen):
    def anbauteile(a):
        anbau(a, {"scheibe": (0.59, 0.64, 0.77), "splitter": (0.86, 1.86), "vor": 0.045, "kaefig": (0.62, -0.55, -1.25, 0.6), "antenne": (-1.0, -0.4), "tank": (-1.84, -2.4, 0.42, 0.4), "netz": O_FENSTER, "halter": [(0.16, 1.98), (0.4, 1.92)]})
        spoiler(a, 0.7, -2.36, 0.115, 0.07)
        heckbild(a, [(0.335, 0.862), (0.56, 0.882), (0.71, 0.865), (0.745, 0.8), (0.69, 0.738), (0.4, 0.735)], 0.64, (0.5, 0.56, 0.56, 0.43), 0.77)
    return grundform(OREILLY, gesicht, oeffnungen, anbauteile)


__all__ = ["heckbild", "truck", "oreilly", "oeffnung", "streifen", "waben"]
