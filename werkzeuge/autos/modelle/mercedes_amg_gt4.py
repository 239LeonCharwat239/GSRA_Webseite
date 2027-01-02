# Mercedes-AMG GT4
# Länge 4619 mm, Breite 1996 mm, Höhe 1284 mm, Radstand 2630 mm (ultimatecarpage.com). Form aus Fotos: Grill mit senkrechten
# Streben, darunter ein eigener breiter Einlass, glatte Haube, kleine Kiemen hinter dem Vorderrad, Flügel auf zwei Stützen.
from tourenwagen import heckteile
from bausteine import oeffnung, rennteile, serie, streifen, waben
from formen import kreis
from modelle.mercedes_amg_gt3 import AUTO as GT3, LAMPE, TEILE as GT3_TEILE

GRILL = [(-0.42, 0.602), (-0.2, 0.62), (0.0, 0.626), (0.2, 0.62), (0.42, 0.602), (0.53, 0.52), (0.565, 0.45), (0.5, 0.41), (-0.5, 0.41), (-0.565, 0.45), (-0.53, 0.52)]
UNTEN = [(-0.5, 0.345), (0.5, 0.345), (0.6, 0.2), (-0.6, 0.2)]
ECKE = [(0.67, 0.38), (0.84, 0.43), (0.92, 0.36), (0.9, 0.2), (0.72, 0.2)]
TEILE = {**GT3_TEILE, "splitter": (0.985, 1.9), "splitter_z": 0.092, "splitter_vor": 0.045, "canards": [((2.12, 0.4), (1.86, 0.48), 0.05)], "schweller": (0.99, 0.88, -0.84, 0.07, 0.086), "spiegel": (0.99, 0.02, 0.94),
         "diffusor": (-1.65, -2.32, 0.7, 0.25, (0.18, 0.44)), "fluegel": (-1.95, 1.17, 0.29, 0.88, (-2.0, 0.93), 0.4, 0.11), "stuetzen": "unten"}


def anbauteile(a):
    rennteile(a, TEILE)
    for k in range(-6, 7):
        x = k * 0.076
        y = a.haut_y(x, 0.5)
        oben = 0.605 - abs(x) ** 2 * 0.22
        a.platte([(y - 0.012, 0.42), (y - 0.034, 0.42), (y - 0.044, oben), (y - 0.02, oben)], "seite", x - 0.0075, x + 0.0075, "metall", 0.003)
    waben(a, UNTEN, 0.05, 1, 0.032)
    waben(a, ECKE, 0.05, 1, 0.032)
    waben(a, [(-x, z) for x, z in ECKE[::-1]], 0.05, 1, 0.032)
    streifen(a, [(0.665, 0.575), (0.7, 0.66), (0.775, 0.735), (0.845, 0.755)], 0.013, "vorn", 0.014, "led", 1, True)
    for x, z in ((0.755, 0.6), (0.815, 0.665)):
        a.auflegen(kreis(x, z, 0.032, 14), "vorn", 0.02, "metall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(x, z, 0.018, 10), "vorn", 0.016, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.36, 2.05), (0.42, 1.0)):
        a.niete(x, y, 0.018, "dunkelmetall")
    # Kiemen hinter dem Vorderrad: zwei Stäbe
    for z in (0.55, 0.6):
        streifen(a, [(0.84, z), (0.64, z + 0.012)], 0.014, "seite", -0.002, "metall", 1, True)
    streifen(a, [(0.43, 0.815), (0.62, 0.812), (0.8, 0.792)], 0.011, "vorn", 0.008, "rot", -1, True)
    streifen(a, [(0.45, 0.782), (0.62, 0.778), (0.78, 0.765)], 0.009, "vorn", 0.008, "rot", -1, True)
    a.kasten(-0.03, 0.03, -2.35, -2.31, 0.41, 0.45, "rot", 0.004)
    # Endrohre in der Mitte
    y = a.haut_y(0.1, 0.33, -1)
    a.rohr([(0.09, y + 0.1, 0.33), (0.09, y - 0.03, 0.33)], 0.045, "metall", 18, True)
    a.rohr([(0.09, y + 0.1, 0.33), (0.09, y - 0.032, 0.33)], 0.037, "schwarz", 18, True)
    heckteile(a, 0.63, 0.78, (0.4, 0.99, 0.7), (), None, None)


AUTO = serie(GT3, (0, 2, 3, 4, 6, 7, 8, 9), [
    oeffnung("vorn", 1.85, 2.7, 0.1, GRILL, 0.035),
    oeffnung("vorn", 1.7, 2.7, 0.09, UNTEN, 0.03),
    oeffnung("vorn", 1.5, 2.7, 0.08, ECKE, 0.03),
    oeffnung("oben", 0.3, 1.2, 0.03, [(0.2, 1.5), (0.36, 1.46), (0.35, 1.3), (0.22, 1.32)], 0.02),
    oeffnung("seite", 0.6, 1.3, 0.035, [(0.88, 0.655), (0.61, 0.645), (0.6, 0.5), (0.86, 0.49)], 0.03),
], {"laengs": [(-9, -8.94), (-2.32, -2.26), (-1.72, -1.72), (1.78, 1.78), (2.36, 2.3), (9, 8.94)], "hoch": [(-9, -8.985), (0.8, 0.82), (1.24, 1.278), (9, 9.038)], "breit": (0.9, 0.78)},
    {"vorn": (0.835, 1.34, 0.333, 0.3), "hinten": (0.835, -1.29, 0.342, 0.31), "halb": 2.33, "felge": 3}, anbauteile=anbauteile)
