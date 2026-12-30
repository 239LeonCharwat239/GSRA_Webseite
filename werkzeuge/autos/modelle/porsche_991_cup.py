# Porsche 911 GT3 Cup (991)
# Länge 4564 mm, Breite 1852 mm (hinten), Radstand 2456 mm (aus eigenem Wissen, nicht auf einer Herstellerseite geprüft). Wie
# der Cup der Baureihe 992, aber schmaler und mit getrennten Rückleuchten.
from bausteine import oeffnung, serie
from modelle.porsche_911_gt3_r import LEUCHTEN
from modelle.porsche_992_cup import BASIS, NUESTERN
from originale import porsche_992_gt3r


def anbauteile(a):
    porsche_992_gt3r(a, True, "991")


SCHLITZ = oeffnung("oben", 0.3, 1.2, 0.03, [(-0.3, 1.97), (0.3, 1.97), (0.31, 1.94), (-0.31, 1.94)], 0.01)
AUTO = serie(BASIS, (0, 4, 5, 6, 7, 15), [SCHLITZ, LEUCHTEN], {"laengs": [(-9, -9), (0.2, 0.2), (0.98, 0.93), (9, 8.93)], "hoch": [(-9, -8.99), (0.8, 0.808), (9, 9.01)], "breit": (0.86, 0.42)},
             {"vorn": (0.775, 1.39, 0.33, 0.28), "hinten": (0.765, -1.067, 0.35, 0.3), "halb": 2.28, "felge": 1}, anbauteile=anbauteile, luke=BASIS["luke"])
