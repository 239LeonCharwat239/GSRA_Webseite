# Ferrari 296 Challenge
# Länge 4565 mm, Breite 1958 mm, Radstand 2600 mm (conceptcarz.com); Form aus Fotos: glatte Kotflügel ohne Karbonfelder,
# lackierte Lamellen in der Haube, breiter Splitter in Wagenfarbe.
from bausteine import serie
from originale import ORIGINALE, ferrari_296_gt3

def anbauteile(a):
    ferrari_296_gt3(a, True)


AUTO = serie(ORIGINALE["ferrari-296-gt3"], (0, 6, 7, 8), (),
             {"laengs": [(-9, -8.97), (-0.92, -0.89), (-0.5, -0.5), (0.3, 0.3), (0.84, 0.81), (9, 8.97)], "breit": (0.9, 0.63)},
             {"vorn": (0.82, 1.25, 0.335, 0.28), "hinten": (0.81, -1.35, 0.35, 0.32), "halb": 2.29, "felge": 4}, anbauteile=anbauteile, splitter="lack")
