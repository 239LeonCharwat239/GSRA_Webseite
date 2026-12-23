# Porsche 911 GT3 Cup (992.1, ab 2021)
# Länge 4585 mm, Breite 1920 mm (vorn) / 1902 mm (hinten), Radstand 2459 mm (Porsche, technische Daten 2021). Grundform wie der
# GT3 R: schmalere Kotflügel ohne Auslass, serienmäßige Haube mit zwei Nüstern, glatte Schürze ohne Leitbleche.
from bausteine import oeffnung, serie
from formen import lamellen
from originale import ORIGINALE, porsche_992_gt3r


def anbauteile(a):
    porsche_992_gt3r(a, True)
    lamellen(a, 0.09, 0.3, 1.83, 1.67, 3, 0.022)


NUESTERN = oeffnung("oben", 0.3, 1.2, 0.05, [(0.07, 1.86), (0.29, 1.84), (0.33, 1.63), (0.08, 1.65)], 0.02)
ABBILD = {"laengs": [(-9, -9), (0.2, 0.2), (0.98, 0.932), (9, 8.952)], "hoch": [(-9, -8.99), (0.8, 0.808), (9, 9)], "breit": (0.9, 0.47)}
MASSE = {"vorn": (0.8, 1.392, 0.33, 0.3), "hinten": (0.79, -1.067, 0.355, 0.31), "halb": 2.3, "felge": 1}
BASIS = ORIGINALE["porsche-992-gt3r"]
AUTO = serie(BASIS, (0, 4, 5, 6, 7), [NUESTERN], ABBILD, MASSE, anbauteile=anbauteile, luke=BASIS["luke"])
