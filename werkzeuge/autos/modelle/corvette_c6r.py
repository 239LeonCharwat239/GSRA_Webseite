# Chevrolet Corvette C6.R (GT1)
# 4511 × 1999 × 1163 mm, Radstand 2685 mm (Wikipedia: Chevrolet Corvette C6.R). Flache lange Haube mit einem großen Auslass, breite
# niedrige Nase, vier runde Rücklichter, Endrohre im Schweller, großer Heckflügel.
from bausteine import linsen, oeffnung, rennserie, rennteile, rundlicht, streifen, waben
from formen import kreis
from modelle.aston_martin_vantage_gt3_evo import AUTO as GT3, TEILE as GT3_TEILE

LAMPE = [(0.5, 0.55), (0.6, 0.635), (0.76, 0.71), (0.89, 0.735), (0.92, 0.68), (0.87, 0.6), (0.74, 0.55), (0.6, 0.515)]
MAUL = [(-0.42, 0.42), (0.42, 0.42), (0.58, 0.3), (0.52, 0.19), (-0.52, 0.19), (-0.58, 0.3)]
SEITE = [(0.66, 0.42), (0.88, 0.45), (0.93, 0.24), (0.7, 0.19)]
TEILE = {**GT3_TEILE, "splitter_vor": 0.1, "canards": [((2.04, 0.24), (1.76, 0.36), 0.07), ((2.02, 0.4), (1.8, 0.5), 0.06)], "diffusor": (-1.6, -2.34, 0.82, 0.34, (0.2, 0.5)), "fluegel": (-1.96, 1.2, 0.38, 0.95, (-1.72, 0.93), 0.4, 0.19, (0.13, 0.1, 0.07))}


def anbauteile(a):
    rennteile(a, TEILE)
    waben(a, MAUL, 0.05, 1, 0.036)
    waben(a, SEITE, 0.06, 1, 0.034)
    waben(a, [(-x, z) for x, z in SEITE[::-1]], 0.06, 1, 0.034)
    linsen(a, [(0.655, 0.595), (0.76, 0.635)], 0.036, 0.9)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.3, 1.98), (0.62, 0.95)):
        a.niete(x, y, 0.017, "dunkelmetall")
    for y in (0.5, 0.36):  # je zwei Endrohre im Schweller
        a.auflegen(kreis(y, 0.185, 0.05, 20, 0.85), "seite", 0.004, "metall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(y, 0.185, 0.038, 20, 0.85), "seite", 0.002, "schwarz", 1, 0.004, True, 0.05)
    a.auflegen(kreis(-0.95, 1.0, 0.052, 18, 0.9), "seite", 0.002, "dunkelmetall", 1, 0.004, True, 0.05)
    rundlicht(a, 0.44, 0.745, 0.056)
    rundlicht(a, 0.66, 0.735, 0.056)
    a.kasten(-0.03, 0.03, a.haut_y(0.0, 0.36, -1) - 0.02, a.haut_y(0.0, 0.36, -1) + 0.03, 0.34, 0.4, "rot", 0.004)
    for x in (0.0, 0.22, 0.44, 0.66):
        y = a.haut_y(x, 0.4, -1)
        a.platte([(y + 0.3, 0.1), (y - 0.03, 0.1), (y - 0.02, 0.36), (y + 0.2, 0.36)], "seite", x - 0.005, x + 0.005, "karbon", 0.0, x > 0)


AUTO = rennserie(GT3, (2, 3, 4, 5, 6, 8, 9, 10, 15, 16), [
    oeffnung("vorn", 1.75, 2.7, 0.12, MAUL, 0.03), oeffnung("vorn", 1.5, 2.7, 0.09, SEITE, 0.025), oeffnung("vorn", 1.2, 2.7, 0.03, LAMPE, 0.025),
    {"keil": ([(-0.4, 1.7), (0.4, 1.7), (0.5, 1.3), (0.4, 1.12), (-0.4, 1.12), (-0.5, 1.3)], [(1.72, 1.4), (1.7, 0.68), (1.2, 0.83), (1.1, 1.4)], 0.05)},
    oeffnung("oben", 0.3, 1.2, 0.13, [(-0.37, 1.68), (0.37, 1.68), (0.44, 1.44), (-0.44, 1.44)], 0.02),
    # Kerbe hinter dem Vorderrad, wie sie auch der Straßenwagen hat
    oeffnung("seite", 0.6, 1.3, 0.1, [(0.93, 0.68), (0.6, 0.6), (0.44, 0.47), (0.66, 0.42), (0.88, 0.32), (0.9, 0.5)], 0.03),
    oeffnung("vorn", -2.7, -1.5, 0.006, [(-0.86, 0.8), (0.86, 0.8), (0.86, 0.66), (-0.86, 0.66)], 0.03, "schwarzglanz"),
], {"laengs": [(-9, -9.0), (-1.345, -1.345), (0.4, 0.4), (1.36, 1.34), (2.28, 2.2), (9, 8.92)], "hoch": [(-9, -9), (0.7, 0.68), (0.9, 0.87), (1.215, 1.163), (9, 8.948)], "breit": (0.93, 0.8)},
    {"vorn": (0.83, 1.34, 0.335, 0.3), "hinten": (0.825, -1.345, 0.35, 0.32), "halb": 2.24, "felge": 5}, anbauteile=anbauteile)
