# McLaren 570S GT4
# Länge 4606 mm, Höhe 1179 mm, Radstand 2674 mm (ultimatecarpage.com). Form aus Fotos: geschwungene Leuchten, zwei dreieckige
# Nüstern in der Haube, tief ausgeformte Tür mit großem Einlass dahinter, Flügel auf zwei Stützen.
from bausteine import oeffnung, rennteile, serie, streifen, waben
from formen import auspuff, kreis
from modelle.mclaren_720s_gt3_evo import AUTO as GT3, TEILE as GT3_TEILE

LAMPE = [(0.52, 0.462), (0.6, 0.545), (0.72, 0.617), (0.86, 0.683), (0.925, 0.68), (0.935, 0.6), (0.88, 0.51), (0.76, 0.455), (0.63, 0.438)]
MAUL = [(-0.88, 0.36), (-0.62, 0.325), (0.0, 0.31), (0.62, 0.325), (0.88, 0.36), (0.84, 0.16), (-0.84, 0.16)]
TEILE = {**GT3_TEILE, "splitter": (0.985, 1.68), "splitter_z": 0.092, "splitter_vor": 0.05, "canards": [((2.0, 0.39), (1.7, 0.5), 0.06)], "schweller": (0.99, 0.76, -1.06, 0.07, 0.086), "spiegel": (0.99, 0.55, 0.88),
         "diffusor": (-1.72, -2.28, 0.68, 0.32, (0.17, 0.43)), "fluegel": (-1.92, 1.1, 0.29, 0.88, (-1.9, 0.86), 0.4, 0.11), "stuetzen": "unten"}


def anbauteile(a):
    rennteile(a, TEILE)
    waben(a, [(-0.42, 0.3), (0.42, 0.3), (0.4, 0.175), (-0.42, 0.175)], 0.05, 1, 0.034)
    # Scheinwerfer: Bogen unten außen herum, zwei Linsen
    streifen(a, [(0.585, 0.468), (0.72, 0.482), (0.84, 0.538), (0.895, 0.62)], 0.012, "vorn", 0.014, "led", 1, True)
    for x, z in ((0.69, 0.545), (0.785, 0.593)):
        a.auflegen(kreis(x, z, 0.027, 14, 0.85), "vorn", 0.022, "metall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(x, z, 0.014, 10, 0.85), "vorn", 0.018, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.24, 1.86), (0.55, 1.2)):
        a.niete(x, y, 0.016, "dunkelmetall")
    streifen(a, [(0.4, 0.768), (0.62, 0.764), (0.86, 0.735)], 0.012, "vorn", 0.008, "rot", -1, True)
    waben(a, [(-0.2, 0.755), (0.2, 0.755), (0.2, 0.655), (-0.2, 0.655)], 0.02, -1, 0.034)
    waben(a, [(0.4, 0.735), (0.8, 0.705), (0.76, 0.6), (0.4, 0.62)], 0.02, -1, 0.034)
    waben(a, [(-0.8, 0.705), (-0.4, 0.735), (-0.4, 0.62), (-0.76, 0.6)], 0.02, -1, 0.034)
    auspuff(a, 0.13, a.haut_y(0.13, 0.5, -1) - 0.03, 0.5, 0.05)
    a.kasten(-0.026, 0.026, a.haut_y(0.0, 0.4, -1) - 0.026, a.haut_y(0.0, 0.4, -1), 0.37, 0.43, "rot", 0.004)


AUTO = serie(GT3, (0, 2, 3, 4, 5, 6, 8, 9, 12, 15), [
    oeffnung("vorn", 1.4, 2.6, 0.1, MAUL, 0.03),
    oeffnung("vorn", 1.1, 2.6, 0.035, LAMPE, 0.03),
    oeffnung("oben", 0.2, 1.2, 0.07, [(0.1, 1.62), (0.27, 1.6), (0.36, 1.42), (0.33, 1.36), (0.13, 1.47)], 0.025),
    # Einlass hinter der Tür, davor die dunkle Kehle
    oeffnung("seite", 0.6, 1.3, 0.13, [(-0.36, 0.75), (-0.62, 0.78), (-0.86, 0.72), (-0.74, 0.56), (-0.5, 0.4), (-0.4, 0.42), (-0.5, 0.58)], 0.035),
    oeffnung("seite", 0.6, 1.3, 0.022, [(0.46, 0.24), (0.1, 0.36), (-0.34, 0.54), (-0.37, 0.44), (0.0, 0.27), (0.3, 0.19)], 0.02),
], {"laengs": [(-9, -9), (0.2, 0.2), (0.72, 0.698), (1.7, 1.678), (2.22, 2.17), (9, 8.95)], "breit": (0.915, 0.55)},
    {"vorn": (0.815, 1.155, 0.33, 0.265), "hinten": (0.815, -1.519, 0.342, 0.3), "halb": 2.27, "felge": 5}, anbauteile=anbauteile)
