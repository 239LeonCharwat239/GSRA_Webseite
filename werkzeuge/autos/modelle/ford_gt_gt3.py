# Ford GT (GT2/GT3, Straßenwagen von 2005)
# 4643 × 1953 × 1125 mm, Radstand 2710 mm (aus eigenem Wissen, nicht auf einer Herstellerseite geprüft). Mittelmotor-Klassiker:
# stehende ovale Leuchten mit zwei runden Scheinwerfern, zwei große Nüstern in der Haube, je zwei runde Rücklichter.
from bausteine import antennen, kaefig, linsen, oeffnung, rennserie, rundlicht, schweller, streifen, unterboden, waben, wischer
from formen import auspuff, heckfluegel, kreis, lamellen, spiegel
from originale import ORIGINALE

LAMPE = [(0.66, 0.505), (0.65, 0.59), (0.7, 0.69), (0.78, 0.755), (0.86, 0.755), (0.89, 0.68), (0.86, 0.58), (0.79, 0.505), (0.72, 0.475)]
MAUL = [(-0.5, 0.345), (0.5, 0.345), (0.56, 0.19), (-0.56, 0.19)]
SEITE = [(0.66, 0.39), (0.87, 0.4), (0.9, 0.22), (0.68, 0.19)]


def anbauteile(a):
    a.ablage([(-0.66, 0.955), (-0.4, 1.06), (0.0, 1.09), (0.4, 1.06), (0.66, 0.955)], 0.86, 0.755)
    a.splitter(0.985, 1.76, 0.056, 0.074, 0.06, 0.2)
    a.leitblech((2.02, 0.27), (1.7, 0.39), 0.075)
    schweller(a, 1.005, 0.84, -0.96, 0.06, 0.078, 0.1)
    waben(a, MAUL, 0.05, 1, 0.036)
    waben(a, SEITE, 0.05, 1, 0.036)
    waben(a, [(-x, z) for x, z in SEITE[::-1]], 0.05, 1, 0.036)
    linsen(a, [(0.745, 0.565), (0.795, 0.675)], 0.05, 1.0, 0.024)
    a.auflegen(LAMPE, "vorn", 0.004, "glas", 1, 0.004, True, 0.05)
    kaefig(a, 1.0, -0.36, -0.95)
    lamellen(a, 0.1, 0.4, 1.7, 1.46, 3, 0.03)
    lamellen(a, 0.75, 0.885, 1.5, 1.1, 5, 0.018)
    for x, y in ((0.33, 2.03), (0.6, 1.12)):
        a.niete(x, y, 0.016, "dunkelmetall")
    wischer(a, [(0.05, 1.03), (0.03, 0.76), (0.0, 0.46)])
    antennen(a, -0.5, -0.05)
    spiegel(a, 0.985, 0.62, 0.905, (0.85, 0.62, 0.78), (0.1, 0.062, 0.05))
    # Heck: zwei runde Leuchten je Seite, breites Gitter, zwei Endrohre hoch in der Mitte
    rundlicht(a, 0.56, 0.755, 0.062)
    rundlicht(a, 0.73, 0.75, 0.062)
    waben(a, [(-0.55, 0.65), (0.55, 0.65), (0.55, 0.54), (-0.55, 0.54)], 0.02, -1, 0.04, 0.0026, "dunkelmetall")
    auspuff(a, 0.085, a.haut_y(0.085, 0.72, -1) - 0.03, 0.735, 0.055)
    a.kasten(-0.03, 0.03, -2.225, -2.19, 0.44, 0.51, "rot", 0.006)
    a.auflegen(kreis(-0.72, 0.83, 0.05, 18), "seite", 0.002, "dunkelmetall", 1, 0.004, True, 0.05)
    unterboden(a, -1.65, -2.28, 0.8, 0.32, (0.2, 0.5))
    heckfluegel(a, 0.93, -1.95, 1.17, 0.35, 0.33, (-1.78, 0.93), 0.15)


AUTO = rennserie(ORIGINALE["ferrari-296-gt3"], (2, 3, 4, 5, 9, 16, 17, 18), [
    oeffnung("vorn", 1.85, 2.6, 0.12, MAUL, 0.03), oeffnung("vorn", 1.6, 2.6, 0.08, SEITE, 0.025), oeffnung("vorn", 1.2, 2.7, 0.032, LAMPE, 0.035),
    oeffnung("oben", 0.3, 1.2, 0.1, [(0.07, 1.76), (0.42, 1.73), (0.46, 1.42), (0.09, 1.42)], 0.05),
    # Einlässe: einer tief in der Seite vor dem Hinterrad, einer oben neben der Heckscheibe
    oeffnung("seite", 0.6, 1.3, 0.13, [(-0.5, 0.63), (-0.8, 0.66), (-0.86, 0.5), (-0.74, 0.3), (-0.58, 0.28), (-0.56, 0.42)], 0.035),
    oeffnung("vorn", -2.7, -1.85, 0.03, [(-0.6, 0.67), (0.6, 0.67), (0.6, 0.5), (-0.6, 0.5)], 0.03),
], {"laengs": [(-9, -9.05), (-1.38, -1.41), (-0.4, -0.4), (0.4, 0.4), (1.28, 1.3), (9, 9.02)], "hoch": [(-9, -9), (0.75, 0.75), (1.19, 1.125), (9, 8.935)], "breit": (0.9, 0.78)},
    {"vorn": (0.82, 1.3, 0.34, 0.29), "hinten": (0.815, -1.41, 0.355, 0.31), "halb": 2.34, "felge": 12}, anbauteile=anbauteile)
