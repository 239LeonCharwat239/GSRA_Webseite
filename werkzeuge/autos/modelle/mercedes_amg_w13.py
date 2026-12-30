# Mercedes-AMG F1 W13 (Formel 1, 2022)
# Länge über 5000, Breite 2000, Höhe 970 mm, Radstand unter 3600 mm, 18-Zoll-Räder (Wikipedia: Mercedes-AMG F1 W13). Fast ohne
# Seitenkästen: hochkant stehende schmale Einlässe, breiter freiliegender Unterboden mit Kante, runder Heckflügel, vier Elemente
# im Frontflügel, die in die Nase laufen, Abdeckungen über den Vorderrädern.
from einsitzer import einsitzer, finne, getriebe, kamera

V, H = (0.8475, 1.74, 0.36, 0.305), (0.7975, -1.84, 0.36, 0.405)


def mehr(a):
    getriebe(a, -1.56, -2.3, 0.11, 0.12, 0.46)
    finne(a, [(-0.78, None), (-1.5, 0.94), (-1.98, 0.86), (-2.0, 0.6), (-1.5, 0.6), (-1.0, 0.8)])
    kamera(a, -0.62, 1.05)
    # Unterboden: Leitkanten vorn und hochgezogener Rand
    for x, h in ((0.36, 0.34), (0.5, 0.31), (0.64, 0.27), (0.78, 0.22)):
        a.platte([(1.0, 0.07), (0.4, 0.046), (0.4, h * 0.55), (0.7, h), (0.98, h)], "seite", x, x + 0.007, "karbon", 0.0, True)
    # Spiegelflügel über dem Kasten und Windleitbleche über den Vorderrädern
    a.blatt([(0.3, 0.42, 0.63, 0.12, 0.05), (0.74, 0.36, 0.55, 0.1, 0.05)], "lack", True)
    a.platte([(1.98, 0.72), (1.72, 0.765), (1.5, 0.75), (1.44, 0.68), (1.52, 0.7), (1.74, 0.735)], "seite", 0.69, 0.7, "karbon", 0.0, True)
    a.platte([(1.5, 0.3), (1.44, 0.68), (1.5, 0.735), (1.56, 0.7), (1.56, 0.4)], "seite", 0.69, 0.697, "karbon", 0.0, True)


AUTO = einsitzer(
    V, H, [(2.66, 0.1, 0.13, 0.2, 0.4), (2.4, 0.135, 0.17, 0.33, 0.35), (2.1, 0.16, 0.21, 0.45, 0.3), (1.75, 0.18, 0.24, 0.555, 0.3), (1.3, 0.2, 0.22, 0.625, 0.3), (0.9, 0.23, 0.17, 0.66, 0.3)],
    [(-0.5, 0.34, 0.05, 0.7, 1.03, 0.095), (-0.72, 0.31, 0.05, 0.67, 1.02, 0.09), (-1.25, 0.21, 0.06, 0.56, 0.83, 0.05), (-1.72, 0.1, 0.13, 0.42, 0.58, 0.02)], 2.72, 7,
    kasten={"vorn": 0.32, "hinten": -1.62, "breit": 0.5, "oben": 0.62, "schnitt": 0.24, "schmal": 0.3, "fall": 0.52, "innen": 0.2},
    front={"halb": 0.96, "y": 2.7, "z": 0.1, "tiefe": 0.25, "klappen": 3, "platte": 0.28, "lang": -0.06, "innen": 0.09, "pfeil": 0.3, "endplatte": "lack", "traeger": False, "mitte": 0.03, "klappe": "karbon"},
    heck={"halb": 0.5, "y": -2.12, "z": 0.8, "tiefe": 0.3, "platte": (0.06, 0.08, 0.46), "unten": 0.4},
    flur={"halb": 0.8, "vorn": 0.72, "hinten": -1.34, "heck": (0.56, -0.7, 0.3)}, bogen=True, luft=(0.09, 0.87, 1.01, 0.13), leuchte=(-2.42, 0.33, 0.035, 0.055), lager=(0.17, 0.26, 0.5, 0.1, 0.18, 0.38), mehr=mehr)
