# Aston Martin DBR9 (GT1)
# 4687 × 1978 × 1195 mm, Radstand 2741 mm (Wikipedia: Aston Martin DBR9). Klassischer breiter Kühler mit Querlamellen, liegende
# Leuchten, seitlicher Auslass mit Metallspange, sichelförmige Rückleuchten.
from bausteine import beide, linsen, oeffnung, rennserie, rennteile, streifen, waben
from formen import kreis
from modelle.aston_martin_vantage_gt3_evo import AUTO as GT3, TEILE as GT3_TEILE

KUEHLER = [(-0.3, 0.505), (-0.15, 0.525), (0.0, 0.53), (0.15, 0.525), (0.3, 0.505), (0.42, 0.44), (0.5, 0.36), (0.46, 0.32), (-0.46, 0.32), (-0.5, 0.36), (-0.42, 0.44)]
MAUL = [(-0.6, 0.275), (0.6, 0.275), (0.64, 0.18), (-0.64, 0.18)]
SEITE = [(0.72, 0.42), (0.88, 0.44), (0.92, 0.25), (0.75, 0.2)]
LAMPE = [(0.58, 0.55), (0.63, 0.635), (0.74, 0.7), (0.87, 0.73), (0.915, 0.69), (0.89, 0.6), (0.79, 0.54), (0.67, 0.52)]
TEILE = {**GT3_TEILE, "splitter_vor": 0.09, "canards": [((2.04, 0.25), (1.76, 0.36), 0.07)], "diffusor": (-1.6, -2.34, 0.82, 0.33, (0.2, 0.5)), "fluegel": (-1.96, 1.2, 0.38, 0.94, (-1.72, 0.93), 0.4, 0.19, (0.13, 0.1, 0.07))}


def anbauteile(a):
    rennteile(a, TEILE)
    for z, x in ((0.35, 0.47), (0.385, 0.46), (0.42, 0.42), (0.455, 0.37), (0.49, 0.29)):
        streifen(a, [(-x, z), (0.0, z + 0.006), (x, z)], 0.011, "vorn", 0.03, "metall")
    waben(a, MAUL, 0.05, 1, 0.034)
    linsen(a, [(0.7, 0.59), (0.8, 0.635)], 0.038, 0.95)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.3, 1.98), (0.62, 0.95)):
        a.niete(x, y, 0.017, "dunkelmetall")
    # Metallspange im seitlichen Auslass
    streifen(a, [(0.9, 0.6), (0.6, 0.612), (0.34, 0.618)], 0.018, "seite", 0.004, "metall", 1, True)
    a.auflegen(kreis(0.42, 0.18, 0.05, 20, 0.85), "seite", 0.004, "metall", 1, 0.004, True, 0.05)
    a.auflegen(kreis(0.42, 0.18, 0.038, 20, 0.85), "seite", 0.002, "schwarz", 1, 0.004, True, 0.05)
    a.auflegen(kreis(-0.95, 1.0, 0.052, 18, 0.9), "seite", 0.002, "dunkelmetall", 1, 0.004, True, 0.05)
    streifen(a, [(0.6, 0.79), (0.74, 0.782), (0.84, 0.74), (0.86, 0.67), (0.8, 0.62)], 0.018, "vorn", 0.006, "rot", -1, True)
    a.kasten(-0.03, 0.03, a.haut_y(0.0, 0.36, -1) - 0.02, a.haut_y(0.0, 0.36, -1) + 0.03, 0.34, 0.4, "rot", 0.004)
    for x in (0.0, 0.22, 0.44, 0.66):
        y = a.haut_y(x, 0.4, -1)
        a.platte([(y + 0.3, 0.1), (y - 0.03, 0.1), (y - 0.02, 0.36), (y + 0.2, 0.36)], "seite", x - 0.005, x + 0.005, "karbon", 0.0, x > 0)


AUTO = rennserie(GT3, (2, 3, 4, 5, 6, 8, 9, 10, 15, 16), [
    oeffnung("vorn", 1.75, 2.7, 0.1, KUEHLER, 0.03), oeffnung("vorn", 1.75, 2.7, 0.1, MAUL, 0.025), oeffnung("vorn", 1.5, 2.7, 0.08, SEITE, 0.025), oeffnung("vorn", 1.2, 2.7, 0.03, LAMPE, 0.035),
    oeffnung("oben", 0.3, 1.2, 0.09, [(0.12, 1.6), (0.36, 1.57), (0.42, 1.2), (0.18, 1.18)], 0.03),
    oeffnung("seite", 0.6, 1.3, 0.07, [(0.94, 0.66), (0.6, 0.665), (0.34, 0.65), (0.36, 0.585), (0.6, 0.55), (0.8, 0.42), (0.9, 0.34)], 0.025),
    oeffnung("vorn", -2.7, -1.5, 0.014, [(0.56, 0.818), (0.75, 0.81), (0.87, 0.765), (0.895, 0.67), (0.82, 0.585), (0.77, 0.61), (0.815, 0.675), (0.8, 0.73), (0.72, 0.755), (0.57, 0.765)], 0.015, "rotglas"),
    oeffnung("vorn", -2.7, -1.6, 0.018, [(-0.36, 0.74), (0.36, 0.74), (0.32, 0.6), (-0.32, 0.6)], 0.02, "lack", "lack"),
], {"laengs": [(-9, -9.07), (-1.345, -1.371), (-0.4, -0.4), (0.4, 0.4), (1.36, 1.37), (9, 9.01)], "hoch": [(-9, -9), (0.9, 0.89), (1.215, 1.195), (9, 8.98)], "breit": (0.93, 0.7)},
    {"vorn": (0.825, 1.37, 0.34, 0.3), "hinten": (0.82, -1.371, 0.355, 0.32), "halb": 2.3, "felge": 8}, anbauteile=anbauteile)
