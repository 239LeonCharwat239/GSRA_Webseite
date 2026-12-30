# Ferrari 488 GTE
# 4614 × 2050 × 1090 mm, Radstand 2710 mm, Reifen 30/68-18 und 31/71-18 (Wikipedia: Ferrari 488). Wie der 488 GT3, aber flacher,
# mit vorstehendem Splitter, größerem Diffusor und weiter hinten stehendem Flügel.
from bausteine import oeffnung, rennserie
from modelle.ferrari_488_gt3 import AUTO as GT3, OEFFNUNGEN, anbauteile as gt3
from originale import ORIGINALE


def anbauteile(a):
    gt3(a, True)


AUTO = rennserie(ORIGINALE["ferrari-296-gt3"], (2, 3, 4, 5, 6, 7, 9, 16, 17, 18), [*OEFFNUNGEN, oeffnung("oben", 0.6, 1.2, 0.05, [(0.74, 1.52), (0.89, 1.48), (0.89, 1.1), (0.76, 1.08)], 0.03)],
                 {"laengs": [(-9, -9.03), (-1.38, -1.41), (-0.4, -0.4), (0.4, 0.4), (1.28, 1.3), (9, 9.02)], "hoch": [(-9, -9), (0.75, 0.74), (1.19, 1.125), (9, 8.935)]},
                 {"vorn": (0.85, 1.3, 0.34, 0.31), "hinten": (0.84, -1.41, 0.355, 0.32), "halb": 2.35, "felge": 4}, anbauteile=anbauteile)
