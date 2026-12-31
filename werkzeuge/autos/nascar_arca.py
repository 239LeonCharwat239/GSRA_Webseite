# ARCA Menards Series: Kunststoffkarosserien auf dem Fahrgestell der früheren NASCAR-Generation, Radstand 2794 mm (110 Zoll).
# Dieselbe Karosseriefamilie wie die zweite Liga, deshalb deren Grundform (nascar_stahl.OREILLY, 4953 mm lang); Fenster, hohes
# steiles Spoilerblech, ausgestelltes Frontblech und Dachleisten aus Foto. Das Handbuch der Simulation war nicht abrufbar.
# Jede Marke in modelle/ setzt ihr Gesicht darauf.
import numpy as np

from bausteine import oeffnung, streifen, waben
from nascar_gen4 import dachleisten, schuerzen, tankdeckel
from nascar_stahl import O_FENSTER, OREILLY, anbau, grundform, scheibe_vorn, spoiler

HINTEN = [(-0.665, 1.205), (-0.95, 1.175), (-1.24, 1.095), (-1.47, 1.008), (-1.45, 0.985), (-1.25, 0.968), (-0.68, 0.95)]
RAND_S = [([(0.43, 0.942), (0.125, 1.118), (-0.1, 1.2), (-0.582, 1.216), (-0.602, 0.95)], "seite", 0.42, 1.3)]
SCHEIBEN = [
    {"umrisse": [(scheibe_vorn(0.62, 0.77, -0.13, 0.6, 0.5), "oben", 0.72, 1.6), ([(-0.47, -1.02), (0.0, -0.98), (0.47, -1.02), (0.45, -1.84), (0.0, -1.9), (-0.45, -1.84)], "oben", 0.88, 1.6), *RAND_S],
     "tiefe": 0.0035, "r": 0.022, "boden": "schwarz", "wand": "schwarz"},
    {"umrisse": [(scheibe_vorn(0.635, 0.755, 0.03, 0.58, 0.515), "oben", 0.76, 1.6), ([(-0.445, -1.05), (0.0, -1.01), (0.445, -1.05), (0.428, -1.81), (0.0, -1.87), (-0.428, -1.81)], "oben", 0.88, 1.6),
                 (O_FENSTER, "seite", 0.42, 1.3), (HINTEN, "seite", 0.42, 1.3)], "tiefe": 0.008, "r": 0.018, "boden": "glas", "wand": "schwarz"},
]


def frontblech(a, breite, hinten, oben=0.165, unten=0.075, vor=0.04, probe=0.2, werkstoff="schwarz"):
    """Blech unter der Nase: oben an der Stoßstange, nach unten vorn ausgestellt, mit Nieten"""
    rand = []
    for x in np.linspace(0, breite, 18):
        y = a.haut_y(float(x), probe)
        if y is None or y < hinten + 0.06:
            break
        rand.append((float(x), y))
    rand.append((min(breite, rand[-1][0] + 0.02), hinten))
    halb = [(-x, y) for x, y in rand[:0:-1]] + rand
    n = len(halb)
    aussen = lambda i, v: (halb[i][0] * (1 + v * 0.5 * abs(halb[i][0])), halb[i][1] + v * (0.15 if i in (0, n - 1) else 1))
    a.flaeche([[(*aussen(i, 0.006), oben), (*aussen(i, vor * 0.45), (oben + unten) / 2), (*aussen(i, vor), unten)] for i in range(n)], werkstoff)
    a.flaeche([[(*aussen(i, vor), unten), (*aussen(i, -0.06), unten + 0.004)] for i in range(n)], werkstoff)
    for i in range(2, n - 2, 2):
        x, y = aussen(i, vor * 0.35)
        a.kugel((x, y + 0.004, oben - (oben - unten) * 0.38), (0.006, 0.004, 0.006), "metall", schritte=(6, 4))


def arca(gesicht, eigene, hinten=None):
    plan = {**OREILLY, "woelbung": {**OREILLY["woelbung"], "heck_weich": 0.035}, "oeffnungen": SCHEIBEN if hinten is None else [SCHEIBEN[0], {**SCHEIBEN[1], "umrisse": SCHEIBEN[1]["umrisse"][:3] + hinten}],
            "masse": {**OREILLY["masse"], "vorn": (0.745, 1.397, 0.352, 0.29), "hinten": (0.745, -1.397, 0.352, 0.29)}}

    def anbauteile(a):
        anbau(a, {"scheibe": (0.59, 0.64, 0.77), "splitter": (0.84, 1.88), "vor": -0.02, "kaefig": (0.62, -0.55, -1.25, 0.6), "antenne": (-2.05, -0.4), "tank": (-1.84, -2.4, 0.42, 0.4), "netz": [(0.02, 0.975), (0.02, 1.13), (-0.1, 1.17), (-0.55, 1.185), (-0.565, 0.975)], "halter": [(0.18, 1.97), (0.42, 1.88)]})
        frontblech(a, 0.88, 1.83)
        schuerzen(a, 0.893, 0.95, -0.95, 0.075, 0.13)
        dachleisten(a, 0.495, 0.475, -0.06, -1.78)
        spoiler(a, 0.76, -2.44, 0.165, 0.05, [(x, -2.6, 0.85) for x in (-0.6, -0.3, 0.0, 0.3, 0.6)])
        a.kasten(-0.004, 0.004, -2.5, -2.462, 0.97, 1.13, "metall")
        z = a.haut_z(0.0, -0.05)
        a.kissen((0.0, -0.05, z + 0.012), (0.045, 0.05, 0.02), "schwarz")
        tankdeckel(a, -2.36, 0.845)
    return grundform(plan, gesicht, eigene, anbauteile)


__all__ = ["arca", "oeffnung", "streifen", "waben"]
