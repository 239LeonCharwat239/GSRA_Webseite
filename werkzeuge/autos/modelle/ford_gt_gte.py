# Ford GT GTE (LM GTE Pro)
# 4763 × 2045 × 1030 mm, Radstand 2710 mm (Maße des Rennwagens aus eigenem Wissen; Straßenwagen 4762 × 2004 × 1110 mm, Radstand
# 2710 mm: Wikipedia, Ford GT). Tropfenkabine, frei stehende Streben von der Kabine zu den hinteren Kotflügeln, runde
# Rücklichter, zwei Endrohre in der Mitte.
from bausteine import antennen, kaefig, linsen, oeffnung, rennserie, rundlicht, schweller, streifen, unterboden, waben, wischer
from formen import auspuff, heckfluegel, lamellen, spiegel
from originale import ORIGINALE

BASIS = ORIGINALE["ferrari-296-gt3"]
LAMPE = [(0.5, 0.475), (0.62, 0.56), (0.78, 0.66), (0.9, 0.735), (0.925, 0.69), (0.89, 0.595), (0.78, 0.52), (0.6, 0.455)]
MAUL = [(0.05, 0.36), (0.56, 0.375), (0.6, 0.2), (0.12, 0.18)]
SEITE = [(0.7, 0.4), (0.88, 0.42), (0.91, 0.22), (0.72, 0.19)]


def anbauteile(a):
    a.ablage([(-0.66, 0.955), (-0.4, 1.06), (0.0, 1.09), (0.4, 1.06), (0.66, 0.955)], 0.86, 0.755)
    a.splitter(0.99, 1.76, 0.056, 0.074, 0.1, 0.2)
    a.leitblech((2.04, 0.27), (1.7, 0.4), 0.08)
    schweller(a, 1.005, 0.84, -0.96, 0.06, 0.078, 0.13)
    waben(a, MAUL, 0.05, 1, 0.036)
    waben(a, [(-x, z) for x, z in MAUL[::-1]], 0.05, 1, 0.036)
    streifen(a, [(0.555, 0.47), (0.72, 0.528), (0.85, 0.612), (0.9, 0.7)], 0.012, "vorn", 0.014, "led", 1, True)
    linsen(a, [(0.665, 0.548), (0.75, 0.602), (0.825, 0.655)], 0.024)
    a.auflegen(LAMPE, "vorn", 0.004, "glas", 1, 0.004, True, 0.05)
    kaefig(a, 1.0, -0.36, -0.95)
    lamellen(a, 0.1, 0.38, 1.68, 1.42, 4, 0.035)
    for x, y in ((0.33, 2.03), (0.6, 1.12)):
        a.niete(x, y, 0.016, "dunkelmetall")
    wischer(a, [(0.05, 1.03), (0.03, 0.76), (0.0, 0.46)])
    antennen(a, -0.5, -0.05)
    spiegel(a, 0.985, 0.62, 0.905, (0.85, 0.62, 0.78), (0.1, 0.062, 0.05))
    # freie Strebe: vom Dach über den Kanal zum hinteren Kotflügel
    a.schale([[(x - b, y, z - h), (x + b, y, z - h), (x + b, y, z + h), (x - b, y, z + h)] for x, y, z, b, h in
              ((0.5, -0.36, 1.075, 0.03, 0.03), (0.575, -0.62, 1.055, 0.034, 0.024), (0.66, -0.92, 1.01, 0.04, 0.02), (0.745, -1.25, 0.955, 0.05, 0.02), (0.78, -1.5, 0.92, 0.055, 0.022))], "lack", True, 2, 0.35)
    # Heck: runde Leuchten, hohe Endrohre in der Mitte, großer Diffusor
    rundlicht(a, 0.72, 0.755, 0.078)
    waben(a, [(0.2, 0.7), (0.6, 0.7), (0.6, 0.56), (0.2, 0.56)], 0.012, -1, 0.04, 0.0026, "dunkelmetall")
    waben(a, [(-0.6, 0.7), (-0.2, 0.7), (-0.2, 0.56), (-0.6, 0.56)], 0.012, -1, 0.04, 0.0026, "dunkelmetall")
    auspuff(a, 0.085, a.haut_y(0.085, 0.64, -1) - 0.05, 0.64, 0.064)
    a.kasten(-0.03, 0.03, -2.225, -2.19, 0.46, 0.53, "rot", 0.006)
    unterboden(a, -1.6, -2.32, 0.8, 0.38, (0.16, 0.36, 0.58))
    heckfluegel(a, 0.95, -2.02, 1.19, 0.35, 0.33, (-1.78, 0.93), 0.18)


AUTO = rennserie(BASIS, (2, 3, 4, 5, 9, 13, 16, 17, 18), [
    oeffnung("vorn", 1.85, 2.6, 0.13, MAUL, 0.025), oeffnung("vorn", 1.6, 2.6, 0.09, SEITE, 0.025), oeffnung("vorn", 1.2, 2.7, 0.032, LAMPE, 0.018),
    oeffnung("oben", 0.3, 1.2, 0.09, [(0.08, 1.74), (0.42, 1.7), (0.4, 1.38), (0.12, 1.4)], 0.03),
    # tiefer Kanal zwischen Kabine und Kotflügel, vorn der offene Einlass
    oeffnung("oben", 0.62, 1.3, 0.2, [(0.66, -0.38), (0.82, -0.42), (0.8, -0.9), (0.72, -1.3), (0.61, -1.32), (0.6, -0.9)], 0.03, "schwarz", "lack"),
    oeffnung("seite", 0.6, 1.3, 0.14, [(-0.42, 0.79), (-0.66, 0.83), (-0.7, 0.7), (-0.6, 0.5), (-0.48, 0.45), (-0.42, 0.55)], 0.03),
    oeffnung("vorn", -2.7, -1.85, 0.03, [(-0.62, 0.72), (0.62, 0.72), (0.66, 0.58), (0.56, 0.46), (-0.56, 0.46), (-0.66, 0.58)], 0.04),
], {"laengs": [(-9, -9.12), (-1.38, -1.43), (-0.4, -0.4), (0.4, 0.4), (1.28, 1.28), (9, 9.04)], "hoch": [(-9, -9), (0.75, 0.735), (1.19, 1.085), (9, 8.895)]},
    {"vorn": (0.85, 1.28, 0.34, 0.31), "hinten": (0.84, -1.43, 0.355, 0.32), "halb": 2.4, "felge": 2}, anbauteile=anbauteile)
