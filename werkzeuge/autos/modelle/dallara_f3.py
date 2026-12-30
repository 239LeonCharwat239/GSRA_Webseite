# Dallara F3 (Formel 3, Bauart 2012)
# 4351 × 1845 mm, Radstand 2800 mm (Wikipedia: Dallara F3 cars). Ohne Halo: hohe schmale Nase über einem kurzen Frontflügel mit
# großen Endplatten, schmale Airbox mit seitlichem Schnorchel, flache Kästen, zwei Heckflügelblätter.
from einsitzer import einsitzer, getriebe, hutze, kamera

V, H = (0.8, 1.3, 0.275, 0.2), (0.785, -1.5, 0.285, 0.25)


def mehr(a):
    getriebe(a, -1.34, -2.02, 0.13, 0.1, 0.5)
    hutze(a, 0.17, -0.46, -1.15, 0.86, 0.055, 0.045)
    kamera(a, -0.6, 0.985)
    a.rohr([(0.3, -1.0, 0.4), (0.37, -1.08, 0.41)], 0.03, "metall", 16)


AUTO = einsitzer(
    V, H, [(2.03, 0.075, 0.19, 0.265), (1.85, 0.105, 0.215, 0.36), (1.6, 0.13, 0.24, 0.46), (1.3, 0.155, 0.25, 0.55), (0.88, 0.205, 0.18, 0.628)],
    [(-0.5, 0.345, 0.05, 0.69, 0.93, 0.085), (-0.68, 0.3, 0.05, 0.66, 0.92, 0.08), (-1.1, 0.2, 0.06, 0.56, 0.77, 0.045), (-1.42, 0.12, 0.12, 0.46, 0.62, 0.025)], 2.18, 6,
    kasten={"vorn": 0.42, "hinten": -1.22, "breit": 0.62, "oben": 0.54, "schnitt": 0.2},
    front={"halb": 0.68, "y": 2.12, "z": 0.085, "tiefe": 0.25, "klappen": 2, "platte": 0.21, "endplatte": "lack", "klappe": "karbon"},
    heck={"halb": 0.44, "y": -1.82, "z": 0.8, "tiefe": 0.27, "unten": 0.42, "platte": (0.05, 0.12, 0.4)},
    flur={"halb": 0.68, "vorn": 0.5, "hinten": -1.08, "heck": (0.42, -0.4, 0.2)}, luft=(0.06, 0.83, 0.905, 0.1), leuchte=(-2.12, 0.3, 0.035, 0.045), mehr=mehr)
