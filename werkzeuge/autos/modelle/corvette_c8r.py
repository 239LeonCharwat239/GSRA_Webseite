# Chevrolet Corvette C8.R (GTE)
# 4630 × 2050 × 1148 mm, Radstand 2723 mm (Wikipedia: Chevrolet Corvette C8.R). Grundform wie der Z06 GT3.R; eigene Merkmale:
# breite dunkle Fronteinlässe, zwei getrennte Auslässe in der Haube, ein Leitblech je Seite, Flügel weiter hinten.
from bausteine import linsen, oeffnung, rennserie, rennteile, streifen, waben
from formen import auspuff, kreis, lamellen
from modelle.corvette_z06_gt3r import AUTO as GT3, TEILE as GT3_TEILE

LAMPE = [(0.56, 0.585), (0.7, 0.66), (0.86, 0.715), (0.945, 0.715), (0.93, 0.635), (0.8, 0.578), (0.64, 0.562)]
SEITE = [(0.52, 0.47), (0.93, 0.475), (0.945, 0.24), (0.6, 0.2)]
MITTE = [(-0.36, 0.38), (0.36, 0.38), (0.46, 0.18), (-0.46, 0.18)]
TEILE = {**GT3_TEILE, "splitter_vor": 0.09, "canards": [((2.04, 0.29), (1.76, 0.42), 0.075)], "fluegel": (-2.02, 1.19, 0.37, 0.95, (-1.8, 0.93), 0.4, 0.18, (0.12, 0.085, 0.065)), "diffusor": (-1.65, -2.36, 0.8, 0.36, (0.28, 0.42, 0.56))}


def anbauteile(a):
    rennteile(a, TEILE)
    waben(a, MITTE, 0.05, 1, 0.034)
    waben(a, SEITE, 0.06, 1, 0.034)
    waben(a, [(-x, z) for x, z in SEITE[::-1]], 0.06, 1, 0.034)
    linsen(a, [(0.7, 0.612), (0.79, 0.638)], 0.026, 0.8)
    streifen(a, [(0.62, 0.592), (0.76, 0.6), (0.9, 0.645), (0.925, 0.7)], 0.011, "vorn", 0.012, "led", 1, True)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    lamellen(a, 0.1, 0.4, 1.66, 1.36, 5, 0.03)
    for x, y in ((0.34, 2.02), (0.56, 1.25)):
        a.niete(x, y, 0.016, "dunkelmetall")
    for x0, x1 in ((0.52, 0.68), (0.73, 0.9)):
        streifen(a, [(x0 + 0.02, 0.8), (x1 - 0.02, 0.803), (x1 + 0.005, 0.755)], 0.014, "vorn", 0.008, "rot", -1, True)
    waben(a, [(0.5, 0.62), (0.88, 0.62), (0.84, 0.48), (0.5, 0.48)], 0.03, -1, 0.036)
    waben(a, [(-0.88, 0.62), (-0.5, 0.62), (-0.5, 0.48), (-0.84, 0.48)], 0.03, -1, 0.036)
    auspuff(a, 0.24, a.haut_y(0.24, 0.42, -1) - 0.02, 0.42, 0.05)
    a.kasten(-0.03, 0.03, a.haut_y(0.0, 0.42, -1) - 0.03, a.haut_y(0.0, 0.42, -1) + 0.02, 0.38, 0.45, "rot", 0.004)
    a.auflegen(kreis(-0.64, 0.915, 0.05, 18, 0.8), "seite", 0.002, "dunkelmetall", 1, 0.004, True, 0.05)


AUTO = rennserie(GT3, (2, 3, 4, 5, 6, 7, 15), [oeffnung("vorn", 1.7, 2.6, 0.12, MITTE, 0.02), oeffnung("vorn", 1.4, 2.6, 0.1, SEITE, 0.02), oeffnung("vorn", 1.1, 2.6, 0.03, LAMPE, 0.01),
                                               oeffnung("oben", 0.2, 1.2, 0.09, [(0.07, 1.7), (0.4, 1.68), (0.46, 1.34), (0.1, 1.3)], 0.025), oeffnung("oben", 0.5, 1.2, 0.045, [(0.73, 1.5), (0.89, 1.46), (0.89, 1.06), (0.75, 1.04)], 0.025)],
                 {"hoch": [(-9, -9), (0.75, 0.745), (1.18, 1.15), (9, 8.97)]}, {"halb": 2.33, "felge": 2}, anbauteile=anbauteile)
