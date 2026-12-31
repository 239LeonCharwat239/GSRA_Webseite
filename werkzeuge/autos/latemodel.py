# Late Models für Asphalt: Super Late Model und Late Model Stock. Flache Kunststoffkarosserie mit glatten hohen Flanken, ohne
# Türen und Außenspiegel, Netz im Fahrerfenster, angesetzte Schwellerbleche, gebogener Spoiler auf vielen Streben.
# Maße aus dem Handbuch des Late Model Stock: 5054 mm lang, Radstand 2667 mm; Umrisse, Fenster und Höhen aus der Seitenansicht
# des Handbuchs abgemessen. Aus Foto: Breite über die Räder rund 1,9 m (die 1638 mm des Handbuchs passen nur zur Spurweite) und
# die Form des Super Late Model, das zur selben Karosserieklasse gehört und dessen Maße nirgends angegeben sind.
import numpy as np

from bausteine import antennen, kaefig, oeffnung, rennwagen, streifen, waben
from nascar_gen4 import bogenspoiler, tankdeckel
from nascar_stahl import RADKANTE, fensternetz, scheibe_vorn

STOCK = {
    "linien": {
        "schweller": [(2.32, 0.8, 0.125), (2.1, 0.9, 0.11), (1.72, 0.925, 0.105), (0.93, 0.925, 0.19), (-0.93, 0.925, 0.222), (-1.72, 0.925, 0.22), (-2.2, 0.91, 0.305), (-2.65, 0.87, 0.4)],
        "breit": [(2.32, 0.81, 0.22), (2.1, 0.905, 0.33), (1.85, 0.935, 0.42), (1.55, 0.945, 0.5), (1.3335, 0.945, 0.53), (0.9, 0.94, 0.53), (-0.9, 0.94, 0.55), (-1.3335, 0.945, 0.58), (-1.9, 0.935, 0.6), (-2.3, 0.915, 0.6), (-2.65, 0.885, 0.58)],
        "schulter": [(2.32, 0.75, 0.325), (2.16, 0.81, 0.465), (2.0, 0.85, 0.57), (1.85, 0.87, 0.637), (1.6, 0.89, 0.722), (1.3335, 0.9, 0.78), (0.9, 0.9, 0.803), (0.4, 0.895, 0.8), (-0.65, 0.895, 0.808), (-1.3335, 0.9, 0.845), (-1.9, 0.895, 0.866), (-2.3, 0.88, 0.873), (-2.65, 0.86, 0.862)],
        "guertel": [(2.32, 0.55, 0.366), (2.16, 0.6, 0.507), (2.0, 0.63, 0.605), (1.85, 0.65, 0.673), (1.6, 0.67, 0.759), (1.3335, 0.69, 0.814), (0.9, 0.72, 0.836), (0.55, 0.735, 0.842), (0.2, 0.74, 0.836), (-0.65, 0.74, 0.838), (-1.3335, 0.74, 0.872), (-1.9, 0.735, 0.89), (-2.3, 0.72, 0.895), (-2.65, 0.71, 0.885)],
        "dach": [(2.32, 0.3, 0.376), (2.16, 0.33, 0.518), (2.0, 0.35, 0.616), (1.85, 0.37, 0.686), (1.6, 0.4, 0.773), (1.3335, 0.43, 0.83), (0.9, 0.5, 0.852), (0.6, 0.64, 0.857), (0.4, 0.625, 0.948), (0.1, 0.587, 1.095), (-0.1, 0.572, 1.148), (-0.45, 0.566, 1.172), (-0.8, 0.56, 1.158), (-1.2, 0.55, 1.082), (-1.55, 0.55, 0.985), (-1.9, 0.56, 0.905), (-2.2, 0.56, 0.9), (-2.65, 0.56, 0.892)],
        "mitte": [(2.32, 0.38), (2.16, 0.525), (2.0, 0.625), (1.85, 0.696), (1.6, 0.785), (1.3335, 0.843), (0.9, 0.865), (0.6, 0.876), (0.4, 0.97), (0.1, 1.126), (-0.1, 1.186), (-0.45, 1.222), (-0.8, 1.206), (-1.2, 1.12), (-1.55, 1.012), (-1.9, 0.914), (-2.2, 0.905), (-2.65, 0.896)],
    },
    "stellen": [2.32, 2.27, 2.16, 2.0, 1.75, 1.3335, 0.95, 0.6, 0.36, 0.08, -0.12, -0.5, -0.88, -1.3335, -1.65, -1.9, -2.25, -2.65],
    "kante": {"schweller": 0.75, "schulter": 0.5, "guertel": 0.3, "dach": 0.4},
    "querkanten": {0.6: (0.7, 6), -0.12: (0.3, 7), -1.9: (0.5, 6), 2.32: (0.3, 6), -2.65: (0.75, 5)},
    "woelbung": {"bug": 0.3, "bug_ab": 1.6, "bug_weite": 0.62, "heck": 0.06, "heck_ab": -2.05, "heck_weite": 0.55, "heck_neigung": 0.48},
    "raeder": [(1.3335, 0.345, 0.405), (-1.3335, 0.345, 0.41)], "haube_ab": 0.55,
    "scheiben": {"vorn": (0.52, 0.64, -0.12, 0.66, 0.545), "hinten": [(-0.5, -1.02), (0.0, -0.98), (0.5, -1.02), (0.505, -1.8), (0.0, -1.86), (-0.505, -1.8)],
                 "fenster": [(0.41, 0.862), (0.07, 1.055), (-0.04, 1.105), (-0.63, 1.13), (-0.64, 0.868)], "seite": [(-0.79, 0.9), (-1.13, 0.925), (-1.32, 1.02), (-1.14, 1.072), (-0.79, 1.112)]},
    "fugen": [([(0.006, 1.94), (0.4, 1.9), (0.6, 1.74), (0.63, 1.35), (0.655, 0.68)], "oben", 0.4, 1.2), ([(-0.74, 0.8), (-0.74, 0.24)], "seite", 0.6, 1.3), ([(0.006, -1.94), (0.66, -1.94), (0.67, -2.4)], "oben", 0.7, 1.2)],
    "sicken": [(0.42, 0.06, 0.012, 0.75, 1.9)],
    "masse": {"vorn": (0.79, 1.3335, 0.345, 0.27), "hinten": (0.79, -1.3335, 0.345, 0.27), "halb": 2.527, "auge": (-0.33, -0.34, 1.0), "lenkrad": (-0.33, 0.08, 0.8, 0.42), "innen": (0.78, 0.79, 0.24, 0.66, 1.15, -0.04, 0.63, 0.08), "tafel": (0.32, 0.85, 0.125),
              "seite": (-0.6, 0.4, 0.26, 0.78), "seiteX": (0.6, 1.15), "dach": (0.42, -0.85, -0.05, 1.05), "lichter": [(-0.6, -2.6, 0.75), (0.6, -2.6, 0.75)], "felge": 4},
}


def fenster(s, rand=0.018):
    """Scheiben: Front- und Heckscheibe mit schwarzem Rand, Seitenfenster schmal eingefasst"""
    def weit(u, d):
        mx, my = sum(p[0] for p in u) / len(u), sum(p[1] for p in u) / len(u)
        return [(x + (d if x > mx else -d), y + (d if y > my else -d)) for x, y in u]
    seite, mitte, oben, b, bo = s["vorn"]
    return [{"umrisse": [(scheibe_vorn(seite - 0.012, mitte + 0.015, oben - 0.1, b + 0.016, bo - 0.008), "oben", 0.7, 1.5), (weit(s["hinten"], 0.026), "oben", 0.8, 1.5), (weit(s["fenster"], rand), "seite", 0.42, 1.3), (weit(s["seite"], rand), "seite", 0.42, 1.3)],
             "tiefe": 0.0035, "r": 0.018, "boden": "schwarz", "wand": "schwarz"},
            {"umrisse": [(scheibe_vorn(seite, mitte, oben, b, bo), "oben", 0.7, 1.5), (s["hinten"], "oben", 0.8, 1.5), (s["fenster"], "seite", 0.42, 1.3), (s["seite"], "seite", 0.42, 1.3)],
             "tiefe": 0.008, "r": 0.016, "boden": "glas", "wand": "schwarz"}]


def schwellerblech(a, x=0.945, werkstoff="schwarz"):
    """angesetzte Bleche unter den Türen mit Aussparung für den Wagenheber und Nietenreihe"""
    u = [(-0.965, 0.222), (0.9, 0.192), (0.905, 0.095), (-0.14, 0.108), (-0.185, 0.152), (-0.43, 0.156), (-0.48, 0.112), (-0.975, 0.118)]
    a.platte(u, "seite", x - 0.012, x, werkstoff, 0.003, True)
    for y in np.arange(-0.9, 0.88, 0.2):
        for s in (1, -1):
            a.rohr([(s * (x - 0.004), y, 0.186 - y * 0.012), (s * (x + 0.003), y, 0.186 - y * 0.012)], 0.0065, "metall", 8)


def auspuffloch(a, y, z, r=0.068):
    """seitlicher Auspuff rechts: ovale schwarze Öffnung in der Tür mit Rohrende"""
    x = a.haut_x(y, z)
    a.rohr([(x - 0.004, y, z), (x + 0.003, y, z)], r, "schwarz", 26)
    a.rohr([(x - 0.004, y - 0.012, z - 0.004), (x + 0.0045, y - 0.012, z - 0.004)], r * 0.7, "dunkelmetall", 22)
    a.rohr([(x - 0.004, y - 0.012, z - 0.004), (x + 0.0055, y - 0.012, z - 0.004)], r * 0.6, "schwarz", 22)


def late_model(basis, gesicht, eigene, spoiler=(-2.49, -2.2, 0.82, 0.12, 0.045, (-0.7, -0.47, -0.24, 0.0, 0.24, 0.47, 0.7)), lippe=("lack", 0.075), auspuff=(-0.49, 0.345), tank=None, blech="schwarzglanz"):
    s = basis["scheiben"]

    def anbauteile(a):
        f = a.f["masse"]
        seite, mitte, _, b, _ = s["vorn"]
        a.ablage([(-b, seite), (-b * 0.65, mitte - 0.03), (0.0, mitte), (b * 0.65, mitte - 0.03), (b, seite)], f["innen"][3] - 0.07, f["innen"][1] - 0.01)
        a.splitter(0.9, 1.72, 0.085, 0.112, lippe[1], 0.2, False)
        schwellerblech(a)
        kaefig(a, 0.5, -0.66, -1.35, 0.6)
        antennen(a, -2.0, -0.55)
        a.kasten(-0.42, 0.42, -2.3, -1.8, 0.2, 0.42, "schwarz", 0.03)
        y1, z1 = s["fenster"][3]
        fensternetz(a, [(-0.05, 0.885), (-0.05, 1.075), (y1 + 0.02, z1 - 0.02), (y1 + 0.02, 0.89)], 0.06)
        for x, y in ((0.18, 1.88), (0.42, 1.78)):
            a.niete(x, y, 0.012, "metall")
        if auspuff:
            auspuffloch(a, *auspuff)
        if tank:
            tankdeckel(a, *tank)
        gesicht(a)
        bogenspoiler(a, *spoiler, blech=blech)
    f = {"endkante": (0.5, 0.7), "radhaus_innen": 0.5, "fuge": 0.005, "splitter": lippe[0], "radkante": RADKANTE, "absatz": [], **{k: v for k, v in basis.items() if k != "scheiben"},
         "oeffnungen": [*fenster(s), *eigene], "anbauteile": anbauteile}
    return rennwagen(f, 0, 0, 0, 0.25, False)


__all__ = ["late_model", "STOCK", "oeffnung", "streifen", "waben"]
