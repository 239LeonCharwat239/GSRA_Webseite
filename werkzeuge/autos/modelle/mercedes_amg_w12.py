# Mercedes-AMG F1 W12 (Formel 1, 2021)
# Breite 2000 mm, Radstand rund 3,7 m, Länge rund 5,7 m (gerundete, öffentlich genannte Werte). Halo, sehr schmales Heck, tief
# unterschnittene Kästen mit Leitblechen davor, gestufter Frontflügel mit vier Klappen, kleine Finne, breiter Heckflügel.
from einsitzer import einsitzer, finne, getriebe, kamera

V, H = (0.8475, 1.76, 0.335, 0.305), (0.795, -1.94, 0.335, 0.405)


def mehr(a):
    getriebe(a, -1.66, -2.4, 0.11, 0.12, 0.46)
    finne(a, [(-0.78, None), (-1.5, 0.93), (-2.02, 0.82), (-2.04, 0.58), (-1.5, 0.6), (-1.0, 0.8)])
    kamera(a, -0.62, 1.05)
    # Leitbleche vor den Kästen
    for y0, y1, x, h in ((1.12, 0.92, 0.42, 0.34), (1.0, 0.8, 0.54, 0.4), (0.88, 0.7, 0.66, 0.42), (0.76, 0.58, 0.78, 0.4)):
        a.platte([(y0, 0.05), (y1, 0.046), (y1 - 0.02, h), (y1 + 0.08, h + 0.02), (y0 - 0.02, h * 0.55)], "seite", x, x + 0.006, "karbon", 0.0, True)
    a.blatt([(0.3, 0.92, 0.5, 0.09, -0.1), (0.8, 0.76, 0.46, 0.08, -0.1)], "karbon", True)
    # Kamine der Spiegelhalter und T-Flügel
    a.blatt([(0.0, -1.9, 0.9, 0.06, -0.2), (0.32, -1.9, 0.88, 0.05, -0.2)], "karbon", True)


AUTO = einsitzer(
    V, H, [(2.62, 0.075, 0.23, 0.3, 0.3), (2.4, 0.105, 0.25, 0.39, 0.3), (2.1, 0.13, 0.27, 0.485, 0.25), (1.75, 0.16, 0.28, 0.575, 0.25), (1.3, 0.19, 0.24, 0.63, 0.25), (0.9, 0.225, 0.18, 0.66, 0.25)],
    [(-0.5, 0.335, 0.05, 0.7, 1.03, 0.095), (-0.72, 0.29, 0.05, 0.66, 1.02, 0.09), (-1.25, 0.17, 0.06, 0.53, 0.82, 0.045), (-1.8, 0.09, 0.13, 0.41, 0.56, 0.02)], 2.82, 9,
    kasten={"vorn": 0.58, "hinten": -1.72, "breit": 0.74, "oben": 0.6, "schnitt": 0.36, "schmal": 0.22, "fall": 0.48},
    front={"halb": 0.99, "y": 2.8, "z": 0.09, "tiefe": 0.24, "klappen": 4, "platte": 0.22, "innen": 0.25, "pfeil": 0.22, "endplatte": "karbon", "klappe": "karbon", "stoff": "karbon"},
    heck={"halb": 0.52, "y": -2.24, "z": 0.8, "tiefe": 0.3, "platte": (0.08, 0.13, 0.42), "kerben": 3},
    flur={"halb": 0.78, "vorn": 0.62, "hinten": -1.5, "heck": (0.52, -0.6, 0.22)}, bogen=True, luft=(0.095, 0.87, 1.01, 0.13), leuchte=(-2.52, 0.33, 0.035, 0.055), lager=(0.15, 0.28, 0.52, 0.1, 0.18, 0.38), mehr=mehr)
