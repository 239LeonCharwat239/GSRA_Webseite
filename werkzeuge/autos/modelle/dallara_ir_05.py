# Dallara iR-05 (IndyCar bis 2011)
# Radstand rund 3,05 m, Länge rund 4,88 m, Breite rund 1,98 m (gerundete Angaben aus der Serie). Ohne Halo und Scheibe: schmale
# hohe Nase, runder Einlass über dem Überrollbügel, lange flache Kästen mit Kaminen, zweiteiliger Heckflügel.
from einsitzer import einsitzer, getriebe

V, H = (0.86, 1.5, 0.33, 0.25), (0.81, -1.55, 0.345, 0.36)


def mehr(a):
    getriebe(a, -1.42, -2.1, 0.13, 0.12, 0.5)
    for y0, y1 in ((-0.62, -0.86),):
        a.schale([[(0.4, y + d, z), (0.5, y + d, z - 0.02), (0.5, y + d - 0.1, z - 0.02), (0.4, y + d - 0.1, z)] for y, d, z in ((y0, 0.0, 0.5), (y0 - 0.06, 0.0, 0.62), (y0 - 0.1, 0.0, 0.7))], "lack", True, 2, 0.5)
    a.rohr([(0.0, 0.74, 0.64), (0.0, 0.74, 0.74)], 0.006, "schwarz", 8)


AUTO = einsitzer(
    V, H, [(2.36, 0.07, 0.21, 0.275, 0.7), (2.1, 0.115, 0.225, 0.375, 0.6), (1.75, 0.145, 0.24, 0.475, 0.5), (1.4, 0.175, 0.23, 0.56, 0.4), (0.9, 0.225, 0.17, 0.645, 0.3)],
    [(-0.5, 0.345, 0.05, 0.69, 1.03, 0.085), (-0.68, 0.31, 0.05, 0.66, 1.0, 0.085), (-1.1, 0.21, 0.06, 0.56, 0.76, 0.05), (-1.5, 0.12, 0.12, 0.45, 0.6, 0.025)], 2.44, 6,
    kasten={"vorn": 0.35, "hinten": -1.4, "breit": 0.78, "oben": 0.5, "schnitt": 0.12},
    front={"halb": 0.86, "y": 2.42, "z": 0.1, "tiefe": 0.27, "klappen": 1, "platte": 0.2, "innen": 0.11, "pfeil": 0.1, "endplatte": "lack"},
    heck={"halb": 0.52, "y": -1.95, "z": 0.8, "tiefe": 0.3, "platte": (0.08, 0.12, 0.42)},
    flur={"halb": 0.82, "vorn": 0.4, "hinten": -1.1, "heck": (0.5, -0.55, 0.26)}, luft=(0.065, 0.88, 1.01, 0.12), leuchte=(-2.2, 0.34, 0.04, 0.045), mehr=mehr)
