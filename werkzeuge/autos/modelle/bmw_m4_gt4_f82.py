# BMW M4 GT4 (F82, 2018)
# Serienauto: Länge 4671 mm, Breite 1870 mm, Radstand 2812 mm. Form aus Fotos: niedrige breite Nieren, Doppelscheinwerfer, drei
# große Einlässe unten, zwei Auslässe in der Haube, Flügel auf zwei Stützen von unten.
from tourenwagen import heckteile
from bausteine import oeffnung, rennteile, serie, streifen, waben
from formen import kreis
from modelle.bmw_m4_gt3 import AUTO as GT3, TEILE as GT3_TEILE

NIERE = [(0.025, 0.65), (0.19, 0.668), (0.315, 0.645), (0.345, 0.585), (0.3, 0.52), (0.07, 0.512), (0.025, 0.545)]
LAMPE = [(0.385, 0.625), (0.55, 0.668), (0.8, 0.715), (0.945, 0.73), (0.95, 0.675), (0.86, 0.605), (0.64, 0.562), (0.45, 0.558)]
MITTE = [(-0.37, 0.41), (0.37, 0.41), (0.43, 0.2), (-0.43, 0.2)]
SEITE = [(0.5, 0.425), (0.78, 0.415), (0.91, 0.36), (0.87, 0.2), (0.56, 0.2)]
TEILE = {**GT3_TEILE, "splitter": (0.985, 1.95), "splitter_z": 0.092, "splitter_vor": 0.05, "canards": [((2.17, 0.38), (1.9, 0.48), 0.065)], "schweller": (0.99, 1.0, -1.0, 0.075, 0.09),
         "spiegel": (0.99, 0.5, 0.96), "diffusor": (-1.85, -2.36, 0.68, 0.27, (0.18, 0.44)), "fluegel": (-2.02, 1.19, 0.28, 0.86, (-2.1, 0.95), 0.42, 0.11), "stuetzen": "unten"}


def anbauteile(a):
    rennteile(a, TEILE)
    # Nieren: senkrechte Stäbe
    for k in range(6):
        x = 0.07 + k * 0.045
        y = a.haut_y(x, 0.58)
        a.platte([(y - 0.012, 0.525), (y - 0.04, 0.525), (y - 0.04, 0.65), (y - 0.012, 0.65)], "seite", x - 0.007, x + 0.007, "schwarzglanz", 0.0, True)
    waben(a, MITTE, 0.05, 1, 0.034)
    waben(a, SEITE, 0.06, 1, 0.034)
    waben(a, [(-x, z) for x, z in SEITE[::-1]], 0.06, 1, 0.034)
    # Doppelscheinwerfer: zwei Ringe mit Linse
    for x, z in ((0.585, 0.612), (0.765, 0.652)):
        a.auflegen(kreis(x, z, 0.042, 16, 0.9), "vorn", 0.02, "led", 1, 0.004, True, 0.05)
        a.auflegen(kreis(x, z, 0.033, 16, 0.9), "vorn", 0.017, "dunkelmetall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(x, z, 0.017, 10), "vorn", 0.013, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.3, 2.12), (0.66, 1.05)):
        a.niete(x, y, 0.016, "dunkelmetall")
    # Rückleuchten: rotes L
    streifen(a, [(0.5, 0.775), (0.72, 0.768), (0.9, 0.758), (0.915, 0.83)], 0.016, "vorn", 0.008, "rot", -1, True)
    a.kasten(-0.03, 0.03, -2.47, -2.43, 0.36, 0.42, "rot", 0.004)
    heckteile(a, 0.66, 0.78, (0.44, 1.0, 0.72), (), None, None)


AUTO = serie(GT3, (0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 16, 17, 21, 22, 23), [
    oeffnung("vorn", 1.9, 2.7, 0.055, NIERE, 0.025, "schwarz", "schwarzglanz"),
    oeffnung("vorn", 1.7, 2.7, 0.1, MITTE, 0.03),
    oeffnung("vorn", 1.5, 2.7, 0.09, SEITE, 0.03),
    oeffnung("vorn", 1.3, 2.8, 0.03, LAMPE, 0.015),
    oeffnung("oben", 0.3, 1.2, 0.04, [(0.24, 1.6), (0.52, 1.57), (0.53, 1.43), (0.26, 1.44)], 0.02),
    oeffnung("seite", 0.6, 1.3, 0.02, [(1.0, 0.44), (0.985, 0.64), (0.88, 0.655), (0.9, 0.6), (0.95, 0.58), (0.96, 0.44)], 0.012, "schwarzglanz"),
    oeffnung("vorn", -2.8, -1.8, 0.014, [(0.45, 0.85), (0.7, 0.866), (0.95, 0.85), (0.95, 0.73), (0.64, 0.742), (0.49, 0.77)], 0.015, "rotglas"),
], {"laengs": [(-9, -9.02), (-2.42, -2.44), (-1.89, -1.84), (-0.95, -0.9), (-0.5, -0.5), (0.4, 0.4), (0.95, 0.895), (1.95, 1.895), (2.4, 2.23), (9, 8.83)],
    "hoch": [(-9, -8.985), (0.8, 0.82), (1.3, 1.35), (9, 9.05)], "breit": (0.89, 0.36)},
    {"vorn": (0.785, 1.415, 0.333, 0.29), "hinten": (0.785, -1.397, 0.342, 0.3), "halb": 2.37, "felge": 3}, anbauteile=anbauteile)
