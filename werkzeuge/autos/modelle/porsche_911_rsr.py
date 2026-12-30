# Porsche 911 RSR (GTE, Baureihe 991, Motor vor der Hinterachse)
# Länge 4557 mm, Breite 2048 mm, Radstand 2516 mm (aus eigenem Wissen, nicht auf einer Herstellerseite geprüft). Breiter
# offener Vorderwagen, seitliche Endrohre vor den Hinterrädern, sehr hoher Diffusor, Heckflügel weit hinten.
from bausteine import oeffnung, rennserie, waben
from formen import kreis, lamellen
from modelle.porsche_911_gt3_r import LEUCHTEN, SCHLITZE
from originale import ORIGINALE, porsche_992_gt3r

BASIS = ORIGINALE["porsche-992-gt3r"]
MAUL = [(-0.62, 0.372), (0.62, 0.372), (0.7, 0.17), (-0.7, 0.17)]
SEITE = [(0.72, 0.4), (0.885, 0.385), (0.93, 0.2), (0.77, 0.19)]


def anbauteile(a):
    porsche_992_gt3r(a, False, "rsr")
    lamellen(a, 0.02, 0.34, 1.78, 1.5, 5, 0.035)
    waben(a, [(0.725, 0.385), (0.87, 0.375), (0.91, 0.21), (0.78, 0.2)], 0.05, 1, 0.036)
    waben(a, [(-0.87, 0.375), (-0.725, 0.385), (-0.78, 0.2), (-0.91, 0.21)], 0.05, 1, 0.036)
    # Endrohre im Schweller vor dem Hinterrad
    a.auflegen(kreis(-0.56, 0.27, 0.05, 20, 0.8), "seite", 0.002, "metall", 1, 0.004, True, 0.05)
    a.auflegen(kreis(-0.56, 0.27, 0.038, 20, 0.8), "seite", 0.0005, "schwarz", 1, 0.004, True, 0.05)
    for x in (0.0, 0.32, 0.6):
        y = a.haut_y(x, 0.45, -1)
        a.platte([(y + 0.3, 0.09), (y - 0.06, 0.09), (y - 0.05, 0.36), (y + 0.2, 0.42)], "seite", x - 0.005, x + 0.005, "karbon", 0.0, x > 0)


AUTO = rennserie(BASIS, (2, 3, 5, 15, 20), [oeffnung("vorn", 1.7, 2.6, 0.13, MAUL, 0.03), oeffnung("vorn", 1.5, 2.6, 0.1, SEITE, 0.02), oeffnung("oben", 0.3, 1.2, 0.12, [(-0.36, 1.84), (0.36, 1.84), (0.38, 1.5), (-0.38, 1.5)], 0.03),
                                            SCHLITZE, LEUCHTEN, oeffnung("vorn", -2.7, -1.7, 0.08, [(-0.66, 0.46), (0.66, 0.46), (0.72, 0.28), (-0.72, 0.28)], 0.03)],
                 {"laengs": [(-9, -8.96), (-2.1, -2.06), (-1.5, -1.509), (-0.6, -0.609), (0.4, 0.4), (9, 9)], "hoch": [(-9, -9), (0.8, 0.8), (1.26, 1.245), (9, 8.985)]},
                 {"vorn": (0.84, 1.44, 0.34, 0.31), "hinten": (0.84, -1.076, 0.355, 0.32), "halb": 2.28, "felge": 2}, anbauteile=anbauteile)
