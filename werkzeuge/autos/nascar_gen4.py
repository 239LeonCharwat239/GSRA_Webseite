# NASCAR der vierten Generation (Cup 2003): eine gemeinsame Grundform, jede Marke in modelle/ setzt Front und Heck darauf.
# Maße aus dem Handbuch der Simulation: 5156 × 1905 mm, Radstand 2794 mm. Umrisse, Fenster und Höhen aus der Seitenansicht des
# Handbuchs abgemessen, Breiten aus der Vorderansicht (aus Foto: Dachhöhe 1,30 m, Lage der Blechlinien).
# Glatte Flanken ohne Türen und Außenspiegel, Netz im Fahrerfenster, schwarze Schürzen, gebogener Heckspoiler auf Streben.
import numpy as np

from bausteine import antennen, kaefig, oeffnung, streifen, waben
from nascar_stahl import RADKANTE, fensternetz, scheibe_vorn
from bausteine import rennwagen

FENSTER = [(0.33, 0.872), (0.12, 1.02), (0.0, 1.112), (-0.1, 1.15), (-0.53, 1.18), (-0.545, 0.872)]
HINTEN = [(-0.625, 1.185), (-0.9, 1.17), (-1.17, 1.088), (-1.375, 0.978), (-1.38, 0.95), (-1.27, 0.915), (-0.64, 0.877)]
GEN4 = {
    "linien": {
        "schweller": [(2.3, 0.86, 0.13), (2.05, 0.93, 0.13), (1.8, 0.94, 0.135), (0.95, 0.936, 0.14), (-0.95, 0.936, 0.14), (-1.8, 0.935, 0.24), (-2.3, 0.905, 0.325), (-2.84, 0.845, 0.415)],
        "breit": [(2.3, 0.85, 0.24), (2.2, 0.9, 0.29), (2.05, 0.93, 0.35), (1.85, 0.945, 0.42), (1.6, 0.9525, 0.48), (1.397, 0.9525, 0.52), (1.0, 0.946, 0.53), (0.7, 0.94, 0.53), (-0.7, 0.94, 0.55), (-1.0, 0.946, 0.57), (-1.397, 0.9525, 0.6), (-1.9, 0.945, 0.61), (-2.3, 0.912, 0.6), (-2.84, 0.85, 0.56)],
        "schulter": [(2.3, 0.8, 0.335), (2.2, 0.84, 0.42), (2.05, 0.865, 0.53), (1.85, 0.882, 0.645), (1.6, 0.896, 0.74), (1.397, 0.9, 0.785), (1.0, 0.895, 0.818), (0.7, 0.885, 0.825), (0.3, 0.88, 0.802), (-0.6, 0.882, 0.808), (-1.0, 0.89, 0.828), (-1.397, 0.9, 0.858), (-1.9, 0.876, 0.878), (-2.35, 0.83, 0.865), (-2.84, 0.785, 0.83)],
        "guertel": [(2.3, 0.62, 0.37), (2.2, 0.66, 0.465), (2.05, 0.68, 0.572), (1.85, 0.69, 0.68), (1.6, 0.69, 0.768), (1.397, 0.69, 0.82), (1.0, 0.7, 0.874), (0.7, 0.72, 0.892), (0.35, 0.735, 0.868), (0.0, 0.745, 0.853), (-0.6, 0.745, 0.857), (-1.0, 0.738, 0.872), (-1.397, 0.72, 0.908), (-1.9, 0.68, 0.944), (-2.35, 0.65, 0.94), (-2.84, 0.62, 0.92)],
        "dach": [(2.3, 0.34, 0.382), (2.2, 0.36, 0.485), (2.05, 0.38, 0.588), (1.85, 0.4, 0.695), (1.6, 0.41, 0.783), (1.397, 0.42, 0.836), (0.9, 0.5, 0.898), (0.72, 0.565, 0.917), (0.3, 0.558, 1.098), (-0.06, 0.525, 1.222), (-0.45, 0.53, 1.257), (-0.85, 0.52, 1.243), (-1.35, 0.5, 1.142), (-1.9, 0.485, 0.99), (-2.2, 0.475, 0.966), (-2.84, 0.46, 0.94)],
        "mitte": [(2.3, 0.386), (2.2, 0.492), (2.05, 0.596), (1.85, 0.704), (1.6, 0.794), (1.397, 0.848), (0.9, 0.91), (0.72, 0.934), (0.3, 1.125), (-0.06, 1.262), (-0.45, 1.3), (-0.85, 1.283), (-1.35, 1.172), (-1.9, 1.005), (-2.2, 0.976), (-2.84, 0.947)],
    },
    "stellen": [2.3, 2.26, 2.16, 2.0, 1.75, 1.397, 1.05, 0.72, 0.3, -0.06, -0.5, -0.9, -1.4, -1.9, -2.2, -2.52, -2.84],
    "kante": {"schweller": 0.7, "schulter": 0.15, "guertel": 0.3, "dach": 0.3},
    "querkanten": {0.72: (0.65, 6), -0.06: (0.3, 7), -1.9: (0.4, 6), 2.3: (0.25, 6), -2.84: (0.7, 5)},
    "woelbung": {"bug": 0.36, "bug_ab": 1.62, "bug_weite": 0.6, "heck": 0.17, "heck_ab": -2.05, "heck_weite": 0.6, "heck_neigung": 0.95, "heck_weich": 0.03},
    "raeder": [(1.397, 0.352, 0.402), (-1.397, 0.352, 0.402)], "haube_ab": 0.66,
    "oeffnungen": [
        {"umrisse": [(scheibe_vorn(0.615, 0.76, -0.1, 0.61, 0.5), "oben", 0.72, 1.6), ([(-0.475, -1.0), (0.0, -0.96), (0.475, -1.0), (0.46, -1.79), (0.0, -1.85), (-0.46, -1.79)], "oben", 0.88, 1.6)],
         "tiefe": 0.0035, "r": 0.022, "boden": "schwarz", "wand": "schwarz"},
        {"umrisse": [(scheibe_vorn(0.63, 0.745, 0.0, 0.592, 0.505), "oben", 0.76, 1.6), ([(-0.45, -1.03), (0.0, -0.99), (0.45, -1.03), (0.435, -1.76), (0.0, -1.82), (-0.435, -1.76)], "oben", 0.88, 1.6),
                     (FENSTER, "seite", 0.42, 1.3), (HINTEN, "seite", 0.42, 1.3)], "tiefe": 0.008, "r": 0.02, "boden": "glas", "wand": "schwarz"},
    ],
    "fugen": [([(0.006, 2.02), (0.36, 1.95), (0.56, 1.76), (0.6, 1.4), (0.625, 0.8)], "oben", 0.5, 1.2), ([(0.006, -1.97), (0.6, -1.97), (0.62, -2.2), (0.6, -2.42)], "oben", 0.8, 1.2)],
    "sicken": [(0.5, 0.05, 0.009, 0.85, 1.9)],
    "masse": {"vorn": (0.775, 1.397, 0.352, 0.29), "hinten": (0.775, -1.397, 0.352, 0.29), "halb": 2.578, "auge": (-0.35, -0.3, 1.05), "lenkrad": (-0.35, 0.13, 0.85, 0.42), "innen": (0.8, 0.82, 0.28, 0.72, 1.22, -0.05, 0.6, 0.12), "tafel": (0.36, 0.89, 0.125),
              "seite": (-0.55, 0.45, 0.24, 0.8), "seiteX": (0.6, 1.15), "dach": (0.4, -0.9, -0.02, 1.15), "lichter": [(-0.62, -2.72, 0.72), (0.62, -2.72, 0.72)], "felge": 10},
}


def bogenspoiler(a, mitte, ende, halb, hoch, nach, streben, r=0.008, blech="schwarzglanz"):
    """Blech auf der Heckkante, in der Draufsicht gebogen (mitte/ende = y in der Mitte und außen); Streben zur Heckfläche"""
    y = lambda x: mitte + (ende - mitte) * (abs(x) / halb) ** 2.6
    xs = np.linspace(-halb, halb, 25)
    fuss = [(x, y(x), a.haut_z(x, y(x)) - 0.01) for x in xs]
    oben = [(x * 1.012, y(x) - nach, z + 0.01 + hoch * (1 - 0.12 * (abs(x) / halb) ** 6)) for x, _, z in fuss]
    for v, k in ((0.0, 1), (-0.006, -1)):
        a.flaeche([[(p[0], p[1] + v, p[2]) for p in paar] for paar in list(zip(fuss, oben))[::k]], blech)
    a.rohr([(p[0], p[1] - 0.003, p[2]) for p in oben[::3]], 0.005, "schwarz", 6)
    for x in streben:
        o = (x, y(x) - nach * 0.9 - 0.01, a.haut_z(x, y(x)) + hoch * 0.84)
        z = a.haut_z(x, y(x)) - 0.075
        p = (x, (a.haut_y(x, z, -1) or y(x)) + 0.002, z)
        a.rohr([o, p], r, "metall", 8)
        a.kugel(o, (0.013, 0.013, 0.013), "metall", schritte=(8, 6))
        a.kugel(p, (0.017, 0.012, 0.017), "dunkelmetall", schritte=(8, 6))


def dachleisten(a, x0, x1, y0, y1, hoch=0.022):
    """schmale stehende Leisten auf den Dachkanten, laufen neben der Heckscheibe aus"""
    n = 22
    reihe = [(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n, min(1.0, i / 3, (n - i) / 3)) for i in range(n + 1)]
    for v, k in ((0.0, 1), (0.007, -1)):
        a.flaeche([[(x + v, y, a.haut_z(x, y) - 0.004), (x + v, y, a.haut_z(x, y) + 0.004 + hoch * h)] for x, y, h in reihe][::k], "schwarz", True)


def tankdeckel(a, y, z, r=0.052):
    """Einfüllstutzen links hinten: dunkle Mulde mit Metallring"""
    p, n = a.auf("seite", (y, z), -1)
    a.rohr([tuple(p - n * 0.01), tuple(p + n * 0.003)], r, "schwarz", 26)
    a.rohr([tuple(p - n * 0.01), tuple(p + n * 0.0045)], r * 0.66, "metall", 22)
    a.rohr([tuple(p - n * 0.01), tuple(p + n * 0.006)], r * 0.34, "dunkelmetall", 16)


def schuerzen(a, x, vorn, hinten, z0=0.065, z1=0.158, auspuff=True):
    """schwarze Blechstreifen unter den Türen; rechts münden die Auspuffrohre in Schlitzen"""
    a.kasten(x - 0.02, x, hinten, vorn, z0, z1, "schwarz", 0.004, True)
    if auspuff:
        for y in (-0.5, -0.65, -0.8, -0.95):
            a.kasten(x - 0.01, x + 0.0025, y - 0.062, y + 0.062, z0 + 0.026, z0 + 0.058, "dunkelmetall", 0.008)
            a.kasten(x - 0.01, x + 0.0035, y - 0.053, y + 0.053, z0 + 0.032, z0 + 0.052, "schwarz", 0.005)


def gen4(gesicht, eigene, **neu):
    plan = {**GEN4, **neu}

    def anbauteile(a):
        f = a.f["masse"]
        x, y, m = 0.592, 0.63, 0.755
        a.ablage([(-x, y), (-x * 0.65, m - 0.03), (0.0, m), (x * 0.65, m - 0.03), (x, y)], f["innen"][3] - 0.07, f["innen"][1] - 0.01)
        # schwarze Frontschürze bündig unter der Nase, seitliche Schürzen
        a.splitter(0.928, 1.815, 0.07, 0.15, 0.007, 0.2, False)
        schuerzen(a, 0.945, 0.965, -0.965)
        kaefig(a, 0.62, -0.57, -1.3, 0.62)
        antennen(a, -2.02, -0.42)
        a.kasten(-0.42, 0.42, -2.42, -1.84, 0.2, 0.42, "schwarz", 0.03)
        fensternetz(a, [(0.02, 0.9), (0.02, 1.075), (-0.1, 1.13), (-0.51, 1.16), (-0.525, 0.89)], 0.062)
        dachleisten(a, 0.485, 0.47, 0.0, -1.72)
        for x, y in ((0.2, 1.97), (0.45, 1.87)):
            a.niete(x, y, 0.013, "metall")
            a.niete(x + 0.022, y - 0.012, 0.006, "metall")
        # Klappen auf dem Dach (Umriss), Kamera vorn, Haubenklappen am Scheibenfuß
        for u in ([(0.09, -0.72), (0.42, -0.72), (0.42, -0.92), (0.09, -0.92), (0.09, -0.72)],):
            streifen(a, u, 0.007, "oben", -0.001, "schwarz", 1, True)
        z = a.haut_z(0.0, 0.02)
        a.kissen((0.0, 0.02, z + 0.012), (0.045, 0.05, 0.02), "schwarz")
        for x, y in ((0.56, 0.72), (0.3, 0.8)):
            z = a.haut_z(x, y)
            a.rohr([(x, y - 0.012, z - 0.006), (x, y + 0.004, z + 0.026)], 0.014, "schwarz", 8, True)
        tankdeckel(a, -2.42, 0.795)
        gesicht(a)
    f = {"endkante": (0.55, 0.7), "radhaus_innen": 0.5, "fuge": 0.004, "splitter": "schwarz", "radkante": RADKANTE, "absatz": [], **plan,
         "oeffnungen": [*plan["oeffnungen"], *eigene], "anbauteile": anbauteile}
    return rennwagen(f, 0, 0, 0, 0.25, False)


__all__ = ["gen4", "GEN4", "bogenspoiler", "dachleisten", "tankdeckel", "schuerzen", "oeffnung", "streifen", "waben"]
