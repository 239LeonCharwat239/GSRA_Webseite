# McLaren MP4-30 (Formel 1, 2015)
# 5070 × 1800 × 950 mm, Radstand 3520 mm (Wikipedia: McLaren MP4-30). Ohne Halo: kurze tiefe Nase mit „Daumen“, schmale
# Reifen auf 13-Zoll-Rädern, sehr eng geschnittenes Heck, schmaler hoher Heckflügel.
from einsitzer import einsitzer, finne, getriebe, kamera

V, H = (0.777, 1.68, 0.33, 0.245), (0.737, -1.84, 0.33, 0.325)


def mehr(a):
    getriebe(a, -1.56, -2.24, 0.1, 0.12, 0.44)
    finne(a, [(-0.78, None), (-1.4, 0.92), (-1.85, 0.8), (-1.86, 0.56), (-1.4, 0.6), (-1.0, 0.8)])
    kamera(a, -0.62, 1.05)
    for y0, y1, x, h in ((0.98, 0.72, 0.46, 0.36), (0.82, 0.58, 0.6, 0.4)):
        a.platte([(y0, 0.05), (y1, 0.046), (y1 - 0.02, h), (y1 + 0.1, h + 0.02), (y0 - 0.02, h * 0.55)], "seite", x, x + 0.006, "karbon", 0.0, True)


AUTO = einsitzer(
    V, H, [(2.5, 0.05, 0.15, 0.215, 0.5), (2.36, 0.09, 0.19, 0.31, 0.4), (2.05, 0.125, 0.25, 0.44, 0.3), (1.7, 0.155, 0.28, 0.55, 0.3), (1.3, 0.185, 0.24, 0.62, 0.3), (0.9, 0.22, 0.18, 0.655, 0.3)],
    [(-0.5, 0.335, 0.05, 0.7, 1.02, 0.09), (-0.72, 0.28, 0.05, 0.65, 1.01, 0.085), (-1.25, 0.15, 0.06, 0.51, 0.8, 0.04), (-1.7, 0.085, 0.13, 0.4, 0.55, 0.018)], 2.54, 9,
    kasten={"vorn": 0.52, "hinten": -1.62, "breit": 0.68, "oben": 0.6, "schnitt": 0.32, "schmal": 0.2, "fall": 0.46},
    front={"halb": 0.82, "y": 2.54, "z": 0.09, "tiefe": 0.23, "klappen": 4, "platte": 0.2, "lang": -0.05, "innen": 0.25, "pfeil": 0.14, "endplatte": "lack", "klappe": "karbon"},
    heck={"halb": 0.4, "y": -2.06, "z": 0.8, "tiefe": 0.27, "platte": (0.07, 0.13, 0.46), "kerben": 3},
    flur={"halb": 0.7, "vorn": 0.58, "hinten": -1.4, "heck": (0.5, -0.5, 0.18)}, luft=(0.085, 0.87, 1.0, 0.13), leuchte=(-2.32, 0.32, 0.035, 0.055), lager=(0.15, 0.28, 0.5, 0.09, 0.18, 0.36), mehr=mehr)
