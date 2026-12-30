# Dallara DW12 (IndyCar 2012 bis 2014)
# 5012–5123 × 1918–1943 × 1016 mm, Radstand 2984–3086 mm (Wikipedia: Dallara DW12). Breite Schultern vor den Hinterrädern,
# Verkleidungen hinter den Hinterrädern, dreieckige Airbox, geschwungener Frontflügel, breiter flacher Heckflügel.
from einsitzer import einsitzer, getriebe

V, H = (0.83, 1.46, 0.33, 0.25), (0.79, -1.56, 0.345, 0.355)


def mehr(a):
    getriebe(a, -1.42, -2.15, 0.13, 0.12, 0.5)
    # Leitkörper vor den Hinterrädern und Verkleidung dahinter
    a.schale([[(0.62, y, 0.05), (x, y, 0.05), (x, y, z), (0.62, y, z + 0.06)] for y, x, z in ((-0.3, 0.76, 0.12), (-0.7, 0.93, 0.27), (-1.05, 0.965, 0.4), (-1.13, 0.955, 0.4))], "lack", True, 2, 0.7)
    a.schale([[(0.6, y, zu), (0.95, y, zu), (0.96, y, zo), (0.62, y, zo)] for y, zu, zo in ((-1.95, 0.2, 0.5), (-2.05, 0.2, 0.53), (-2.32, 0.32, 0.5))], "lack", True, 2, 0.75)
    a.rohr([(0.1, -2.02, 0.4), (0.62, -2.08, 0.42)], 0.012, "karbon", 8, True)
    a.rohr([(0.0, 0.74, 0.64), (0.0, 0.74, 0.74)], 0.006, "schwarz", 8)


AUTO = einsitzer(
    V, H, [(2.38, 0.075, 0.16, 0.235, 0.6), (2.12, 0.12, 0.185, 0.345, 0.5), (1.75, 0.15, 0.215, 0.455, 0.5), (1.4, 0.18, 0.215, 0.55, 0.4), (0.9, 0.23, 0.165, 0.645, 0.3)],
    [(-0.5, 0.345, 0.05, 0.7, 1.0, 0.1), (-0.7, 0.32, 0.05, 0.67, 0.99, 0.095), (-1.15, 0.22, 0.06, 0.57, 0.79, 0.055), (-1.52, 0.12, 0.12, 0.46, 0.62, 0.025)], 2.5, 6,
    kasten={"vorn": 0.34, "hinten": -1.4, "breit": 0.82, "oben": 0.52, "schnitt": 0.14, "schmal": 0.42},
    front={"halb": 0.88, "y": 2.44, "z": 0.1, "tiefe": 0.3, "klappen": 2, "platte": 0.23, "innen": 0.12, "pfeil": 0.12, "endplatte": "lack"},
    heck={"halb": 0.52, "y": -2.0, "z": 0.78, "tiefe": 0.3, "platte": (0.1, 0.12, 0.4)},
    flur={"halb": 0.92, "vorn": 0.42, "hinten": -1.12, "heck": (0.5, -0.55, 0.27)}, luft=(0.09, 0.86, 0.98, 0.13), leuchte=(-2.26, 0.34, 0.04, 0.045), mehr=mehr)
