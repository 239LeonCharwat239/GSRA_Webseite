# Porsche 911 GT3 R (991, Bauart 2019)
# Länge 4604 mm, Breite 2002 mm, Radstand 2456 mm (gerundete Angaben aus eigenem Wissen, nicht auf einer Herstellerseite
# geprüft). Grundform des 992 GT3 R; eigene Merkmale: zwei große Auslässe in der Haube, Schlitze auf den vorderen
# Kotflügeln, getrennte schmale Rückleuchten.
from bausteine import oeffnung, rennserie
from formen import lamellen
from originale import ORIGINALE, porsche_992_gt3r

BASIS = ORIGINALE["porsche-992-gt3r"]
LEUCHTEN = oeffnung("vorn", -2.7, -1.55, 0.012, [(0.37, 0.815), (0.6, 0.806), (0.93, 0.725), (0.925, 0.66), (0.75, 0.705), (0.5, 0.745), (0.37, 0.75)], 0.02, "rotglas")
HAUBE = oeffnung("oben", 0.3, 1.2, 0.09, [(0.055, 1.85), (0.31, 1.83), (0.36, 1.56), (0.06, 1.53)], 0.03)
SCHLITZE = {"umrisse": [([(0.745, y), (0.9, y - 0.02), (0.9, y - 0.055), (0.745, y - 0.035)], "oben", 0.55, 1.2) for y in (1.66, 1.58, 1.5, 1.42, 1.34, 1.26)], "tiefe": 0.03, "r": 0.007}


def anbauteile(a):
    porsche_992_gt3r(a, False, "991")
    lamellen(a, 0.075, 0.32, 1.8, 1.6, 4, 0.03)


AUTO = rennserie(BASIS, (4, 5, 6, 15), [HAUBE, SCHLITZE, LEUCHTEN], {"laengs": [(-9, -8.953), (-0.65, -0.603), (0.4, 0.4), (9, 9)], "breit": (0.9, 0.82)},
                 {"vorn": (0.82, 1.44, 0.34, 0.3), "hinten": (0.825, -1.02, 0.355, 0.31), "halb": 2.3, "felge": 1}, anbauteile=anbauteile)
