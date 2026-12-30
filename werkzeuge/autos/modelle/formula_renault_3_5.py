# Formula Renault 3.5 (Dallara T12)
# 5070 × 1930 mm, Radstand 3125 mm, Spur 1630/1530 mm (Wikipedia: Dallara T12). Aufgebaut wie ein Formel-1-Wagen von 2012: hohe
# Nase, breiter gestufter Frontflügel, schmaler hoher Heckflügel mit tiefen Endplatten, hohe Airbox mit Finne.
from einsitzer import einsitzer, finne, getriebe, kamera

V, H = (0.815, 1.45, 0.33, 0.27), (0.765, -1.675, 0.33, 0.35)


def mehr(a):
    getriebe(a, -1.5, -2.2, 0.13, 0.12, 0.48)
    finne(a, [(-0.78, None), (-1.35, 0.985), (-1.7, 0.94), (-1.75, 0.6), (-1.35, 0.6), (-0.9, 0.8)])
    kamera(a, -0.62, 1.03)
    for y0, y1, x in ((0.86, 0.5, 0.5), (0.78, 0.44, 0.64)):
        a.platte([(y0, 0.05), (y1, 0.046), (y1, 0.42), (y1 + 0.12, 0.44), (y0 - 0.03, 0.2)], "seite", x, x + 0.006, "karbon", 0.0, True)


AUTO = einsitzer(
    V, H, [(2.38, 0.085, 0.29, 0.355, 0.4), (2.15, 0.12, 0.31, 0.45, 0.3), (1.8, 0.145, 0.325, 0.545, 0.2), (1.45, 0.165, 0.32, 0.605, 0.2), (0.9, 0.21, 0.19, 0.655, 0.2)],
    [(-0.5, 0.34, 0.05, 0.69, 0.99, 0.095), (-0.7, 0.29, 0.05, 0.66, 0.985, 0.09), (-1.2, 0.18, 0.06, 0.54, 0.82, 0.045), (-1.6, 0.1, 0.13, 0.42, 0.6, 0.02)], 2.53, 11,
    kasten={"vorn": 0.5, "hinten": -1.5, "breit": 0.7, "oben": 0.6, "schnitt": 0.28, "schmal": 0.3, "fall": 0.52},
    front={"halb": 0.88, "y": 2.5, "z": 0.09, "tiefe": 0.27, "klappen": 2, "platte": 0.2, "innen": 0.25, "pfeil": 0.14, "klappe": "lack", "endplatte": "lack"},
    heck={"halb": 0.37, "y": -2.02, "z": 0.86, "tiefe": 0.27, "unten": 0.36, "platte": (0.06, 0.11, 0.5), "kerben": 3},
    flur={"halb": 0.72, "vorn": 0.62, "hinten": -1.22, "heck": (0.46, -0.5, 0.2)}, luft=(0.09, 0.85, 0.97, 0.12), leuchte=(-2.36, 0.33, 0.04, 0.05), lager=(0.15, 0.3, 0.52, 0.1, 0.18, 0.38), mehr=mehr)
