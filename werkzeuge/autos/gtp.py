# GTP und Hypercar (LMDh, LMH): gemeinsame Grundform und Anbauteile. Jedes Auto in modelle/ setzt darauf seine eigene Nase, Leuchten,
# Kotflügel, Finne und sein Heck. Anders als prototypen.py (LMP2, LMP3): Kotflügel oben offen, Luftauslass hinter dem Vorderrad,
# niedrige flache Seitenkästen, schmale Motorabdeckung zwischen tiefen Tälern und ein Heck, durch das man auf Getriebe, Streben und
# Reifen sieht. Regelmaße LMDh: Länge höchstens 5100 mm, Breite höchstens 2000 mm, Radstand 3150 mm; alles andere aus Foto.
import copy
import math

from bausteine import oeffnung, streifen, waben, wischer
from formen import kreis, scheiben, spiegel
from lmp import RADKANTE, gitterlicht

V, H = 1.55, -1.6
RAEDER = [(V, 0.355, 0.386), (H, 0.358, 0.391)]
LINIEN = {
    "schweller": [(2.5, 0.9, 0.1), (2.3, 0.955, 0.07), (1.9, 0.975, 0.06), (1.0, 0.955, 0.055), (0.5, 0.94, 0.055), (-1.1, 0.955, 0.055), (-1.6, 0.965, 0.09), (-2.0, 0.965, 0.16), (-2.38, 0.95, 0.24)],
    "taille": [(2.5, 0.0), (1.2, 0.0), (0.5, 0.03), (-0.5, 0.03), (-1.15, 0.0), (-2.38, 0.0)],
    "breit": [(2.5, 0.925, 0.22), (2.3, 0.982, 0.28), (1.9, 0.997, 0.37), (1.55, 1.0, 0.45), (1.15, 0.998, 0.43), (0.9, 0.99, 0.37), (0.6, 0.98, 0.34), (0.0, 0.97, 0.34), (-0.7, 0.98, 0.38), (-1.15, 0.998, 0.46), (-1.6, 1.0, 0.52), (-2.05, 0.995, 0.53), (-2.38, 0.975, 0.52)],
    "schulter": [(2.5, 0.905, 0.36), (2.4, 0.945, 0.48), (2.2, 0.962, 0.625), (1.95, 0.97, 0.735), (1.7, 0.974, 0.785), (1.4, 0.974, 0.795), (1.18, 0.97, 0.755), (0.98, 0.96, 0.655), (0.8, 0.95, 0.572), (0.5, 0.94, 0.54), (0.1, 0.93, 0.53),
                 (-0.4, 0.935, 0.545), (-0.75, 0.948, 0.605), (-1.05, 0.965, 0.735), (-1.35, 0.972, 0.82), (-1.7, 0.972, 0.845), (-2.05, 0.968, 0.82), (-2.38, 0.95, 0.765)],
    "kamm": [(2.5, 0.68, 0.37), (2.4, 0.68, 0.49), (2.2, 0.68, 0.645), (1.95, 0.682, 0.765), (1.7, 0.685, 0.82), (1.4, 0.69, 0.832), (1.18, 0.7, 0.79), (0.98, 0.72, 0.685), (0.8, 0.745, 0.6), (0.5, 0.765, 0.565), (0.1, 0.77, 0.555),
             (-0.4, 0.765, 0.575), (-0.75, 0.75, 0.64), (-1.05, 0.735, 0.765), (-1.35, 0.725, 0.852), (-1.7, 0.72, 0.878), (-2.05, 0.72, 0.85), (-2.38, 0.725, 0.79)],
    "guertel": [(2.5, 0.52, 0.345), (2.3, 0.535, 0.43), (2.0, 0.54, 0.495), (1.7, 0.54, 0.53), (1.4, 0.545, 0.55), (1.15, 0.555, 0.57), (0.95, 0.565, 0.59), (0.6, 0.58, 0.61), (0.2, 0.585, 0.618), (-0.3, 0.57, 0.622), (-0.75, 0.53, 0.625),
                (-1.05, 0.485, 0.62), (-1.35, 0.42, 0.605), (-1.7, 0.35, 0.585), (-2.05, 0.28, 0.56), (-2.38, 0.24, 0.535)],
    "dach": [(2.5, 0.26, 0.342), (2.3, 0.28, 0.437), (2.0, 0.3, 0.515), (1.7, 0.32, 0.563), (1.4, 0.355, 0.598), (1.18, 0.42, 0.632), (0.98, 0.468, 0.725), (0.7, 0.465, 0.848), (0.35, 0.435, 0.95), (0.0, 0.408, 0.992), (-0.4, 0.375, 0.985),
             (-0.8, 0.315, 0.928), (-1.2, 0.245, 0.842), (-1.6, 0.175, 0.75), (-2.0, 0.12, 0.655), (-2.38, 0.09, 0.57)],
    "mitte": [(2.5, 0.345), (2.3, 0.443), (2.0, 0.525), (1.7, 0.576), (1.4, 0.617), (1.18, 0.665), (0.98, 0.768), (0.7, 0.9), (0.35, 1.003), (0.0, 1.046), (-0.4, 1.038), (-0.8, 0.975), (-1.2, 0.886), (-1.6, 0.79), (-2.0, 0.685), (-2.38, 0.59)],
}
STELLEN = [2.5, 2.42, 2.27, 2.03, 1.76, 1.48, 1.25, 1.08, 0.93, 0.78, 0.5, 0.15, -0.2, -0.52, -0.8, -1.06, -1.32, -1.64, -1.94, -2.2, -2.38]
MASSE = {"vorn": (0.838, V, 0.355, 0.3), "hinten": (0.815, H, 0.358, 0.345), "halb": 2.55, "auge": (-0.16, -0.12, 0.83), "lenkrad": (-0.16, 0.36, 0.67, 0.36),
         "innen": (0.5, 0.66, 0.5, 1.0, 0.98, 0.18, 0.45, 0.1), "tafel": (0.55, 0.71, 0.1), "seite": (-0.6, 0.35, 0.18, 0.5), "seiteX": (0.7, 1.2), "dach": (0.22, 1.35, 1.95, 0.4),
         "lichter": [(-0.85, -2.4, 0.62), (0.85, -2.4, 0.62)], "felge": 5}
# Kanzel: Frontscheibe bis weit um die Ecke, Fenster in den Türen
SCHEIBE = [(-0.455, 0.9), (-0.35, 1.045), (0, 1.11), (0.35, 1.045), (0.455, 0.9), (0.468, 0.66), (0.445, 0.42), (0.35, 0.3), (0, 0.255), (-0.35, 0.3), (-0.445, 0.42), (-0.468, 0.66)]
RAHMEN = [(-0.49, 0.9), (-0.375, 1.085), (0, 1.155), (0.375, 1.085), (0.49, 0.9), (0.5, 0.62), (0.47, 0.34), (0.36, 0.2), (0, 0.15), (-0.36, 0.2), (-0.47, 0.34), (-0.5, 0.62)]
FENSTER = [(0.62, 0.69), (0.5, 0.805), (0.34, 0.888), (0.1, 0.925), (-0.2, 0.922), (-0.34, 0.87), (-0.36, 0.735), (0.1, 0.69)]
HECK = [(-0.93, 0.66), (-0.64, 0.66), (-0.5, 0.5), (0.5, 0.5), (0.64, 0.66), (0.93, 0.66), (0.935, 0.05), (-0.935, 0.05)]


def kanzel(rahmen=RAHMEN, scheibe=SCHEIBE, fenster=FENSTER, dunkel="schwarzglanz"):
    """dunkles Feld um die Frontscheibe, Scheiben"""
    return [oeffnung("oben", 0.6, 1.4, 0.0022, rahmen, 0.05, dunkel, dunkel), *scheiben([], [(scheibe, 0.5, 1.6)], [], [(fenster, 0.2, 0.62)])]


def lufteinlass(a, umriss_x, z0, z1, y, tief=0.05, stoff_="karbon"):
    """Rahmen eines rechteckigen Ansaugmauls"""
    a.kasten(-umriss_x, umriss_x, y - tief, y, z0, z1, stoff_, 0.012)


def querrippen(a, x0, x1, ys, tief=0.045, stoff_="karbon", unter=0.004):
    """Lamellen in den Öffnungen oben auf den Kotflügeln, nach hinten geneigt; unter = so weit unter der Haut"""
    for y in ys:
        reihen = []
        for i in range(6):
            x = x0 + (x1 - x0) * i / 5
            z = a.haut_z(x, y)
            reihen.append([(x, y, z - unter), (x, y + 0.028, z - tief)])
        a.flaeche(reihen, stoff_, True)


def endplatten(a, umriss, x=0.985, stoff_="karbon", licht=None):
    """hohe Endplatten, die bis hinter das Hinterrad reichen; licht = Linienzug (y, z) der roten Leuchte an der Hinterkante"""
    a.platte(umriss, "seite", x, x + 0.013, stoff_, 0.003, True)
    if licht:
        for (y0, z0), (y1, z1) in zip(licht, licht[1:]):
            a.flaeche([[(x - 0.004, y0 - 0.003, z0), (x + 0.017, y0 - 0.003, z0)], [(x - 0.004, y1 - 0.003, z1), (x + 0.017, y1 - 0.003, z1)]], "rot", True)
            a.flaeche([[(x + 0.0145, y0, z0), (x + 0.0145, y0 + 0.012, z0)], [(x + 0.0145, y1, z1), (x + 0.0145, y1 + 0.012, z1)]], "rot", True)


def grundteile(a, t):
    """was alle diese Wagen haben; t = Stellen je Auto"""
    a.ablage([(-0.44, 0.9), (-0.33, 1.03), (0.0, 1.095), (0.33, 1.03), (0.44, 0.9)], 0.78, 0.66)
    # Bugflügel: Lippe quer davor, in der Mitte angehoben
    lippe = t.get("lippe", ((0.0, 2.6, 0.1), (0.35, 2.59, 0.09), (0.7, 2.52, 0.065), (0.985, 2.38, 0.052)))
    a.blatt([(-x, y, z, y - 1.99, 0.0) for x, y, z in lippe[::-1] if x] + [(x, y, z, y - 1.99, 0.0) for x, y, z in lippe], "karbon", False, 0.03, 0.03)
    y = lippe[-1][1]
    a.platte([(2.0, 0.05), (y - 0.03, 0.05), (y - 0.05, 0.095), (y - 0.16, 0.13), (2.0, 0.14)], "seite", 0.975, 0.985, "karbon", 0.0, True)
    # Stege zwischen Lippe und Nase
    for x in t.get("stege", (0.2, 0.47)):
        a.platte([(2.4, 0.075), (2.16, 0.075), (2.14, 0.34), (2.33, 0.34)], "seite", x - 0.007, x + 0.007, "karbon", 0.0, True)
    for z in (0.17, 0.25):  # Achslenker im offenen Bug
        a.rohr([(0.2, 2.08, z + 0.02), (0.74, 2.05, z)], 0.011, "karbon", 6, True, 1.8)
    # Unterboden steht seitlich heraus, hinten hochgezogene Kante vor dem Rad
    a.platte([(0.84, 1.14), (0.98, 1.12), (1.0, 0.95), (1.0, -1.05), (0.95, -1.16), (0.84, -1.18)], "oben", 0.04, 0.054, "karbon", 0.003, True)
    a.platte([(-1.12, 0.045), (-0.72, 0.045), (-0.86, 0.09), (-1.1, 0.15)], "seite", 0.985, 0.995, "karbon", 0.0, True)
    # Luftauslass hinter dem Vorderrad: Leitflächen
    for y in t.get("leit", (1.0, 0.92)):
        a.platte([(y, 0.15), (y - 0.012, 0.15), (y - 0.03, 0.56), (y - 0.018, 0.56)], "seite", 0.67, 0.92, "karbon", 0.0, True)
    # Diffusor: zwei hohe Tunnel, Kiel in der Mitte, Finnen; neben dem Hinterrad nur so breit, wie Platz ist
    halb, hoch = t.get("diffusor", (0.93, 0.33))
    k = lambda u: 0.075 + (hoch - 0.075) * u ** 1.4
    reihen = []
    for i in range(10):
        y = -1.68 - 0.84 * i / 9
        b = halb if y < -2.03 else 0.6
        reihen.append([(b * (j / 7 - 1), y, k(i / 9)) for j in range(15)])
    a.flaeche(reihen, "karbon")
    for x in t.get("finnen", (0.0, 0.3, 0.62)):
        a.platte([(-1.95, 0.06), (-2.5, 0.06), (-2.525, 0.11), (-2.525, hoch + 0.012), (-2.3, k(0.75)), (-2.05, k(0.45))], "seite", x - 0.006, x + 0.006, "karbon", 0.0, x > 0)
    # Getriebe mit Aufprallkasten, Streben und Regenlicht
    a.kasten(-0.13, 0.13, -2.22, -1.72, 0.22, 0.45, "dunkelmetall", 0.03)
    a.kasten(-0.07, 0.07, -2.5, -2.2, 0.35, 0.46, "karbon", 0.012)
    a.kasten(-0.045, 0.045, -2.506, -2.49, 0.375, 0.435, "schwarz", 0.004)
    a.kasten(-0.03, 0.03, -2.512, -2.5, 0.388, 0.422, "rot", 0.003)
    for y0, z0, y1, z1 in ((-2.1, 0.45, -1.72, 0.47), (-1.85, 0.42, -1.72, 0.47), (-2.1, 0.27, -1.7, 0.24), (-1.8, 0.27, -1.7, 0.24)):
        a.rohr([(0.1, y0, z0), (0.62, y1, z1)], 0.013, "karbon", 8, True, 1.6)
    a.rohr([(0.12, -1.98, 0.44), (0.6, -1.7, 0.27)], 0.014, "metall", 8, True)
    # Finne, Flügel
    if "finne" in t:
        a.platte(t["finne"], "seite", -0.008, 0.008, t.get("finne_stoff", "lack"), 0.003)
    if "fluegel" in t:
        y, z, tiefe, x = t["fluegel"]
        a.fluegel(x, y, z, tiefe, -0.07, "karbon", 0.1, 0.05, 0.0)
        a.fluegel(x, y - tiefe * 0.95, z + 0.045, tiefe * 0.42, -0.38, "karbon", 0.08, 0.05, 0.0)
    # Spiegel auf den Kotflügeln
    x, y, z = t.get("spiegel", (0.83, 1.22, 0.92))
    spiegel(a, x, y, z, (x, y + 0.02, z - 0.09), t.get("spiegel_gross", (0.095, 0.06, 0.036)), t.get("spiegel_stoff", "lack"), t.get("spiegel_arm", 0.0095))
    wischer(a, [(0.03, 1.05), (0.01, 0.8), (-0.02, 0.5)])
    # Antennen, Dachkamera, Haubenhalter
    y = t.get("kamera", 0.0)
    if y is not None:
        z = t.get("kamera_z") or a.haut_z(0.0, y)
        a.rohr([(0.0, y, z - 0.02), (0.0, y - 0.01, z + 0.05)], 0.014, "schwarz", 10)
        a.kissen((0.0, y - 0.01, z + 0.062), (0.05, 0.04, 0.017), "schwarz")
    z = a.haut_z(0.19, 0.12)
    a.rohr([(0.19, 0.12, z - 0.02), (0.19, 0.09, z + 0.2)], 0.003, "schwarz", 5)
    for x, y in t.get("niete", ((0.3, 2.1), (0.36, 1.35), (0.6, -0.6), (0.6, 0.45))):
        a.niete(x, y, 0.011)


def linse(a, umriss, tief=0.012, strich=0.3, stoff_="led"):
    """Leuchtfeld: spiegelnder Grund, darin ein leuchtender Streifen an der Unterkante (umriss = 4 Ecken: innen oben, außen oben, außen unten, innen unten)"""
    a.auflegen(umriss, "vorn", tief, "reflektor", 1, 0.004, True, 0.04)
    io, ao, au, iu = umriss
    misch = lambda p, q, u: (p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u)
    a.auflegen([misch(misch(iu, io, strich), misch(au, ao, strich), 0.04), misch(misch(iu, io, strich), misch(au, ao, strich), 0.96), misch(misch(iu, io, 0.06), misch(au, ao, 0.06), 0.96), misch(misch(iu, io, 0.06), misch(au, ao, 0.06), 0.04)],
               "vorn", tief - 0.003, stoff_, 1, 0.004, True, 0.04)


def gtp(oeffnungen, anbauteile, linien=None, masse=None, fugen=(), kanzel_=None, vorn_oben=None, hinten_oben=None, auslass=None, bug=None, heck=HECK, schwelle=True, **neu):
    """Beschreibung eines Autos: bug = Öffnung unter der Nase (quer, hoch), vorn_oben/hinten_oben = Öffnungen auf den Kotflügeln (quer, längs)"""
    vorn_oben = vorn_oben or [(0.715, 1.66), (0.9, 1.64), (0.91, 1.3), (0.72, 1.28)]
    hinten_oben = hinten_oben or [(0.745, -1.42), (0.9, -1.42), (0.9, -1.78), (0.745, -1.78)]
    auslass = auslass or [(0.655, 1.1), (0.925, 1.1), (0.93, 0.86), (0.86, 0.76), (0.655, 0.72)]
    f = {
        "linien": {**copy.deepcopy(LINIEN), **(linien or {})}, "stellen": STELLEN,
        "kante": {"schweller": 0.85, "schulter": 0.55, "kamm": 0.45, "guertel": 0.25, "dach": 0.3},
        "querkanten": {1.08: (0.35, 9), 2.5: (0.5, 6)}, "endkante": (0.6, 0.85),
        "woelbung": {"bug": 0.2, "bug_ab": 1.9, "bug_weite": 0.6, "heck": 0.03, "heck_ab": -2.1},
        "raeder": RAEDER, "radhaus_innen": 0.62, "haube_ab": 0.95, "radkante": RADKANTE,
        "oeffnungen": [
            *([oeffnung("vorn", 2.02, 2.9, None, bug, 0.025)] if bug else []),
            oeffnung("oben", 0.14, 1.2, None, auslass, 0.04),
            oeffnung("oben", 0.66, 1.2, None, vorn_oben, 0.035),
            oeffnung("oben", 0.7, 1.2, None, hinten_oben, 0.035),
            *([oeffnung("seite", 0.6, 1.3, 0.05, [(1.1, 0.06), (1.1, 0.135), (0.4, 0.15), (-0.5, 0.21), (-1.0, 0.31), (-1.14, 0.31), (-1.14, 0.06)], 0.015, "karbon")] if schwelle else []),
            *(kanzel_ or kanzel()), oeffnung("vorn", -2.9, -2.02, None, heck, 0.025), *oeffnungen],
        "fugen": [([(0.66, 0.62), (0.4, 0.67), (-0.42, 0.67), (-0.46, 0.9), (-0.3, 0.985)], "seite", 0.2, 0.7), ([(0.006, 1.25), (0.4, 1.2), (0.6, 1.22)], "oben", 0.3, 1.2), ([(-0.95, 0.2), (-0.98, 0.7)], "seite", 0.7, 1.3), ([(0.62, -0.62), (0.006, -0.62)], "oben", 0.4, 1.3), *fugen],
        "anbauteile": anbauteile, "masse": {**copy.deepcopy(MASSE), **(masse or {})}, "splitter": "karbon",
    }
    f.update(neu)
    return f


__all__ = ["V", "H", "LINIEN", "MASSE", "RAEDER", "gtp", "grundteile", "kanzel", "querrippen", "endplatten", "linse", "lufteinlass", "oeffnung", "streifen", "waben", "kreis", "gitterlicht", "math"]
