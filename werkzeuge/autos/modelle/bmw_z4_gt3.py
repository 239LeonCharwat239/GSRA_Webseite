# BMW Z4 GT3
# 4387 × 2012 × 1200 mm, Radstand 2509 mm (aus eigenem Wissen, nicht auf einer Herstellerseite geprüft). Sehr lange Haube, kurze
# Kuppel weit hinten, breite Nieren, geschwungene Leuchten mit Doppelringen, große Auslässe hinter den Vorderrädern.
from bausteine import beide, linsen, oeffnung, rennserie, rennteile, streifen, waben
from formen import gitter, kreis
from modelle.aston_martin_vantage_gt3_evo import AUTO as GT3, TEILE as GT3_TEILE

NIERE = [(0.018, 0.52), (0.17, 0.528), (0.31, 0.5), (0.345, 0.44), (0.29, 0.375), (0.04, 0.37), (0.018, 0.4)]
LAMPE = [(0.51, 0.555), (0.6, 0.625), (0.74, 0.685), (0.88, 0.722), (0.92, 0.7), (0.905, 0.62), (0.83, 0.56), (0.68, 0.525), (0.56, 0.52)]
MAUL = [(-0.52, 0.33), (0.52, 0.33), (0.58, 0.19), (-0.58, 0.19)]
SEITE = [(0.66, 0.43), (0.88, 0.47), (0.93, 0.25), (0.7, 0.19)]
TEILE = {**GT3_TEILE, "splitter_vor": 0.055, "canards": [((2.06, 0.25), (1.78, 0.38), 0.075)], "fluegel": (-1.96, 1.2, 0.36, 0.92, (-1.72, 0.93), 0.4, 0.16, (0.13, 0.1, 0.07))}


def anbauteile(a):
    rennteile(a, TEILE)
    for s in (1, -1):
        gitter(a, min(s * 0.03, s * 0.32), max(s * 0.03, s * 0.32), a.haut_y(0.18, 0.44) - 0.08, 0.375, 0.52, 0.04, 0.4)
    waben(a, MAUL, 0.05, 1, 0.034)
    waben(a, SEITE, 0.06, 1, 0.034)
    waben(a, [(-x, z) for x, z in SEITE[::-1]], 0.06, 1, 0.034)
    linsen(a, [(0.68, 0.595), (0.8, 0.638)], 0.04, 0.9, 0.02, "led")
    streifen(a, [(0.56, 0.565), (0.66, 0.632), (0.78, 0.678), (0.88, 0.697)], 0.01, "vorn", 0.014, "led", 1, True)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.3, 1.98), (0.62, 0.95)):
        a.niete(x, y, 0.017, "dunkelmetall")
    a.auflegen(kreis(0.62, 0.18, 0.056, 20, 0.8), "seite", 0.004, "metall", 1, 0.004, True, 0.05)
    a.auflegen(kreis(0.62, 0.18, 0.043, 20, 0.8), "seite", 0.002, "schwarz", 1, 0.004, True, 0.05)
    # Rückleuchten: liegendes L
    streifen(a, [(0.48, 0.79), (0.66, 0.782), (0.84, 0.75), (0.875, 0.68)], 0.014, "vorn", 0.008, "rot", -1, True)
    streifen(a, [(0.5, 0.762), (0.66, 0.754), (0.8, 0.728)], 0.009, "vorn", 0.008, "rot", -1, True)
    a.kasten(-0.03, 0.03, a.haut_y(0.0, 0.36, -1) - 0.02, a.haut_y(0.0, 0.36, -1) + 0.03, 0.34, 0.4, "rot", 0.004)


AUTO = rennserie(GT3, (2, 3, 4, 5, 6, 8, 10, 15, 16), [
    oeffnung("vorn", 1.75, 2.7, 0.1, NIERE, 0.025), oeffnung("vorn", 1.75, 2.7, 0.12, MAUL, 0.025), oeffnung("vorn", 1.5, 2.7, 0.09, SEITE, 0.025), oeffnung("vorn", 1.2, 2.7, 0.03, LAMPE, 0.03),
    # ein großer Auslass in der Mitte der Haube
    {"keil": ([(-0.34, 1.6), (0.34, 1.6), (0.4, 1.2), (0.34, 1.05), (-0.34, 1.05), (-0.4, 1.2)], [(1.62, 1.4), (1.6, 0.71), (1.12, 0.845), (1.02, 1.4)], 0.04)},
    oeffnung("oben", 0.3, 1.2, 0.12, [(-0.31, 1.58), (0.31, 1.58), (0.35, 1.38), (-0.35, 1.38)], 0.02),
    oeffnung("vorn", -2.7, -1.5, 0.014, [(0.44, 0.822), (0.66, 0.814), (0.86, 0.782), (0.93, 0.7), (0.92, 0.625), (0.86, 0.63), (0.8, 0.7), (0.46, 0.73)], 0.015, "rotglas"),
    oeffnung("vorn", -2.7, -1.6, 0.018, [(-0.34, 0.74), (0.34, 0.74), (0.3, 0.6), (-0.3, 0.6)], 0.02, "lack", "lack"),
], {"laengs": [(-9, -8.9), (-1.345, -1.245), (-0.9, -0.8), (0.5, 0.47), (0.9, 0.8), (1.36, 1.264), (9, 8.904)], "hoch": [(-9, -9), (0.9, 0.9), (1.215, 1.2), (9, 8.985)]},
    {"vorn": (0.84, 1.264, 0.34, 0.3), "hinten": (0.84, -1.245, 0.35, 0.31), "halb": 2.17, "felge": 3}, anbauteile=anbauteile)
