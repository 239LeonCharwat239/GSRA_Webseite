# Dallara IL-15 (Indy NXT, früher Indy Lights)
# 4900 × 1900 mm (Wikipedia: Dallara IL-15), Radstand rund 2,97 m. Halo, kantige Nase mit Keil, Leitkörper vor den Hinterrädern,
# bogenförmiger Unterboden bis an die Räder, hohe Endplatten hinten.
from einsitzer import einsitzer, getriebe, kamera

V, H = (0.82, 1.4, 0.325, 0.25), (0.79, -1.57, 0.335, 0.345)


def mehr(a):
    getriebe(a, -1.4, -2.15, 0.13, 0.11, 0.5)
    # Leitkörper vor den Hinterrädern
    a.schale([[(0.62, y, 0.05), (x, y, 0.05), (x, y, z), (0.62, y, z + 0.05)] for y, x, z in ((-0.55, 0.78, 0.16), (-0.85, 0.93, 0.3), (-1.12, 0.95, 0.36), (-1.17, 0.94, 0.34))], "lack", True, 2, 0.7)
    a.rohr([(0.0, -0.6, 1.0), (0.0, -0.62, 1.06)], 0.012, "schwarz", 8)


AUTO = einsitzer(
    V, H, [(2.36, 0.08, 0.13, 0.2, 0.2), (2.15, 0.11, 0.15, 0.3, 0.2), (1.8, 0.14, 0.18, 0.43, 0.2), (1.4, 0.17, 0.2, 0.55, 0.2), (0.9, 0.22, 0.16, 0.64, 0.2)],
    [(-0.5, 0.345, 0.05, 0.69, 1.0, 0.075), (-0.68, 0.31, 0.05, 0.66, 0.98, 0.07), (-1.1, 0.21, 0.06, 0.57, 0.8, 0.045), (-1.5, 0.12, 0.12, 0.46, 0.62, 0.025)], 2.45, 11,
    kasten={"vorn": 0.42, "hinten": -1.35, "breit": 0.72, "oben": 0.55, "schnitt": 0.24},
    front={"halb": 0.86, "y": 2.36, "z": 0.09, "tiefe": 0.28, "klappen": 1, "platte": 0.21, "innen": 0.12, "pfeil": 0.18, "endplatte": "lack", "traeger": False},
    heck={"halb": 0.46, "y": -2.0, "z": 0.86, "tiefe": 0.29, "unten": 0.4, "platte": (0.1, 0.13, 0.42), "fuss": (0.09, -0.3, 0.5)},
    flur={"halb": 0.86, "vorn": 0.45, "hinten": -1.12, "heck": (0.5, -0.5, 0.24)}, bogen=True, luft=(0.07, 0.86, 0.98, 0.1), leuchte=(-2.3, 0.33, 0.04, 0.045), mehr=mehr)
