# Williams FW31 (Formel 1, 2009)
# Radstand 3100 mm (Wikipedia: Williams FW31), Länge rund 4,8 m. Hohe breite Nase, sehr breiter tiefer Frontflügel, schmaler
# hoher Heckflügel, spitze Airbox, sonst ohne Leitbleche.
from einsitzer import einsitzer, getriebe, kamera

V, H = (0.777, 1.5, 0.33, 0.245), (0.727, -1.6, 0.33, 0.325)


def mehr(a):
    getriebe(a, -1.4, -2.08, 0.11, 0.12, 0.46)
    kamera(a, -0.62, 1.05, "weiss")
    a.platte([(0.8, 0.05), (0.56, 0.046), (0.54, 0.4), (0.64, 0.42), (0.78, 0.22)], "seite", 0.56, 0.566, "lack", 0.0, True)


AUTO = einsitzer(
    V, H, [(2.32, 0.095, 0.25, 0.33, 0.6), (2.1, 0.135, 0.28, 0.44, 0.5), (1.8, 0.155, 0.3, 0.53, 0.4), (1.45, 0.175, 0.29, 0.6, 0.35), (0.9, 0.22, 0.18, 0.655, 0.3)],
    [(-0.5, 0.335, 0.05, 0.7, 1.03, 0.08), (-0.7, 0.29, 0.05, 0.66, 1.01, 0.075), (-1.15, 0.17, 0.06, 0.53, 0.78, 0.035), (-1.52, 0.095, 0.13, 0.42, 0.56, 0.018)], 2.41, 6,
    kasten={"vorn": 0.48, "hinten": -1.46, "breit": 0.68, "oben": 0.6, "schnitt": 0.3, "schmal": 0.24, "fall": 0.48},
    front={"halb": 0.88, "y": 2.42, "z": 0.09, "tiefe": 0.25, "klappen": 2, "platte": 0.24, "innen": 0.25, "pfeil": 0.05, "endplatte": "lack"},
    heck={"halb": 0.37, "y": -1.92, "z": 0.86, "tiefe": 0.27, "platte": (0.07, 0.12, 0.5)},
    flur={"halb": 0.7, "vorn": 0.56, "hinten": -1.16, "heck": (0.48, -0.5, 0.18)}, luft=(0.08, 0.88, 1.01, 0.13), leuchte=(-2.18, 0.32, 0.035, 0.05), lager=(0.16, 0.3, 0.52, 0.1, 0.18, 0.36), mehr=mehr)
