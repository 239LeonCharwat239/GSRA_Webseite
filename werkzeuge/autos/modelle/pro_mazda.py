# Pro Mazda (früher Star Mazda, Rohrrahmen mit Kreiskolbenmotor)
# Radstand rund 2,64 m, Breite rund 1,75 m (gerundete Angaben aus der Serie). Schlanke hohe Nase, runde Airbox weit oben,
# großer Heckflügel mit hohen Endplatten, Auspuff rechts.
from einsitzer import einsitzer, getriebe

V, H = (0.77, 1.25, 0.28, 0.23), (0.745, -1.39, 0.295, 0.28)


def mehr(a):
    getriebe(a, -1.26, -1.9, 0.13, 0.1, 0.48)
    a.rohr([(0.32, -0.95, 0.4), (0.44, -1.15, 0.42), (0.45, -1.32, 0.43)], 0.035, "metall", 16)


AUTO = einsitzer(
    V, H, [(2.12, 0.075, 0.18, 0.25, 0.5), (1.9, 0.115, 0.205, 0.345, 0.4), (1.6, 0.145, 0.225, 0.445, 0.4), (1.25, 0.175, 0.225, 0.545, 0.3), (0.88, 0.215, 0.17, 0.628, 0.3)],
    [(-0.5, 0.345, 0.05, 0.69, 1.02, 0.095), (-0.68, 0.31, 0.05, 0.66, 1.0, 0.095), (-1.05, 0.21, 0.06, 0.56, 0.76, 0.06), (-1.36, 0.12, 0.12, 0.46, 0.6, 0.03)], 2.18, 6,
    kasten={"vorn": 0.36, "hinten": -1.18, "breit": 0.66, "oben": 0.52, "schnitt": 0.14},
    front={"halb": 0.72, "y": 2.16, "z": 0.09, "tiefe": 0.26, "klappen": 1, "platte": 0.2, "endplatte": "lack"},
    heck={"halb": 0.45, "y": -1.72, "z": 0.82, "tiefe": 0.28, "unten": 0.44, "platte": (0.06, 0.14, 0.4)},
    flur={"halb": 0.7, "vorn": 0.44, "hinten": -1.0, "heck": (0.42, -0.4, 0.2)}, luft=(0.08, 0.87, 0.995, 0.12), leuchte=(-1.98, 0.3, 0.035, 0.045), mehr=mehr)
