# Ferrari 488 GT3 (auch EVO 2020)
# Länge 4633 mm, Breite 2045 mm, Radstand 2710 mm (Radstand: Wikipedia, Ferrari 488; Rest aus eigenem Wissen). Merkmale:
# aufrecht stehende schmale Leuchten, zwei große Auslässe in der Haube, geteilter Einlass im hinteren Kotflügel, runde Rücklichter.
from bausteine import antennen, kaefig, linsen, oeffnung, rennserie, rundlicht, schweller, streifen, unterboden, waben, wischer
from formen import auspuff, heckfluegel, lamellen, spiegel
from originale import ORIGINALE

LAMPE = [(0.63, 0.5), (0.73, 0.595), (0.795, 0.69), (0.85, 0.76), (0.89, 0.745), (0.895, 0.65), (0.84, 0.555), (0.74, 0.49), (0.67, 0.475)]
MAUL = [(-0.6, 0.355), (0.6, 0.355), (0.65, 0.17), (-0.65, 0.17)]
SEITE = [(0.7, 0.41), (0.87, 0.43), (0.9, 0.24), (0.73, 0.19)]


def anbauteile(a, gte=False):
    a.ablage([(-0.66, 0.955), (-0.4, 1.06), (0.0, 1.09), (0.4, 1.06), (0.66, 0.955)], 0.86, 0.755)
    a.splitter(0.99, 1.76, 0.056, 0.074, 0.09 if gte else 0.06, 0.2)
    a.leitblech((2.04, 0.27), (1.68, 0.38), 0.085)
    if not gte:
        a.leitblech((2.02, 0.42), (1.7, 0.52), 0.07)
    schweller(a, 1.005, 0.84, -0.96, 0.06, 0.078, 0.13)
    waben(a, MAUL, 0.045, 1, 0.04)
    for x in (0.0, 0.3, -0.3):  # Stege im Maul, in der Mitte das breite Leitstück
        y = a.haut_y(x, 0.3)
        d = 0.02 if x == 0 else 0.007
        a.platte([(y - 0.01, 0.17), (y - 0.075, 0.17), (y - 0.075, 0.355), (y - 0.02, 0.355)], "seite", x - d, x + d, "karbon")
    # Leuchten: Lichtlinie außen hoch, drei Linsen übereinander
    streifen(a, [(0.685, 0.492), (0.79, 0.545), (0.86, 0.63), (0.872, 0.725)], 0.011, "vorn", 0.012, "led", 1, True)
    linsen(a, [(0.725, 0.535), (0.785, 0.605), (0.835, 0.685)], 0.026)
    a.auflegen(LAMPE, "vorn", 0.004, "glas", 1, 0.004, True, 0.05)
    kaefig(a, 1.0, -0.36, -0.95)
    lamellen(a, 0.09, 0.36, 1.74, 1.5, 4, 0.03)
    lamellen(a, 0.75, 0.885, 1.56, 1.06, 6, 0.018)
    for x, y in ((0.33, 2.03), (0.6, 1.12)):
        a.niete(x, y, 0.016, "dunkelmetall")
    wischer(a, [(0.05, 1.03), (0.03, 0.76), (0.0, 0.46)])
    antennen(a, -0.5, -0.05)
    spiegel(a, 0.985, 0.62, 0.905, (0.85, 0.62, 0.78), (0.1, 0.062, 0.05))
    # Leitsteg im Einlass des hinteren Kotflügels
    a.platte([(-0.5, 0.655), (-0.86, 0.775), (-0.86, 0.762), (-0.5, 0.64)], "seite", 0.86, 0.955, "lack", 0.0, True)
    lamellen(a, 0.2, 0.42, -1.12, -1.3, 4, 0.02)
    # Heck: runde Leuchten, Gitter, zwei Endrohre
    rundlicht(a, 0.7, 0.755, 0.072)
    waben(a, [(-0.5, 0.71), (0.5, 0.71), (0.5, 0.62), (-0.5, 0.62)], 0.012, -1, 0.04, 0.0026, "dunkelmetall")
    auspuff(a, 0.4, a.haut_y(0.4, 0.55, -1) - 0.035, 0.55, 0.056)
    a.kasten(-0.045, 0.045, -2.225, -2.19, 0.5, 0.6, "schwarz", 0.006)
    a.kasten(-0.035, 0.035, -2.23, -2.2, 0.515, 0.585, "rot", 0.004)
    unterboden(a, -1.65, -2.3, 0.8, 0.36 if gte else 0.33, (0.2, 0.5))
    heckfluegel(a, 0.95 if gte else 0.935, -2.0 if gte else -1.96, 1.2 if gte else 1.18, 0.35, 0.33, (-1.78, 0.93), 0.18)


OEFFNUNGEN = [
    oeffnung("vorn", 1.85, 2.6, 0.13, MAUL, 0.025), oeffnung("vorn", 1.6, 2.6, 0.09, SEITE, 0.025), oeffnung("vorn", 1.2, 2.7, 0.032, LAMPE, 0.018),
    oeffnung("oben", 0.3, 1.2, 0.085, [(0.07, 1.79), (0.38, 1.77), (0.42, 1.48), (0.1, 1.44)], 0.03),
    # Einlass hinter der Tür: groß, läuft über den Kotflügel nach hinten aus
    oeffnung("seite", 0.6, 1.3, 0.14, [(-0.44, 0.8), (-0.7, 0.865), (-0.98, 0.86), (-0.8, 0.72), (-0.62, 0.55), (-0.5, 0.47), (-0.44, 0.55)], 0.03),
    oeffnung("vorn", -2.7, -1.85, 0.03, [(-0.56, 0.735), (0.56, 0.735), (0.62, 0.6), (0.54, 0.47), (-0.54, 0.47), (-0.62, 0.6)], 0.04),
]
AUTO = rennserie(ORIGINALE["ferrari-296-gt3"], (2, 3, 4, 5, 9, 16, 17, 18), OEFFNUNGEN, {"laengs": [(-9, -9.05), (-1.38, -1.41), (-0.4, -0.4), (0.4, 0.4), (1.28, 1.3), (9, 9.02)]},
                 {"vorn": (0.85, 1.3, 0.345, 0.3), "hinten": (0.845, -1.41, 0.355, 0.31), "halb": 2.35, "felge": 5}, anbauteile=anbauteile)
