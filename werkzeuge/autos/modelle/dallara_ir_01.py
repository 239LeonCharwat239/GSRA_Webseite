# Dallara iR-01 (freier Entwurf für die Simulation: leichter Zehnzylinder-Einsitzer)
# Maße geschätzt nach den Bildern der Simulation: Radstand rund 3,1 m, Breite rund 1,95 m. Tropfenförmige Nase, die in den
# geschwungenen Frontflügel übergeht, Haube vor dem Fahrer mit Scheibe, hohe Airbox, breite Reifen auf schwarzen Rädern.
from einsitzer import einsitzer, finne, getriebe, windschutz

V, H = (0.81, 1.45, 0.335, 0.33), (0.785, -1.65, 0.34, 0.39)


def mehr(a):
    getriebe(a, -1.5, -2.15, 0.13, 0.12, 0.48)
    windschutz(a, 0.17, 0.275, 80)
    finne(a, [(-0.78, None), (-1.2, 0.9), (-1.7, 0.84), (-1.7, 0.6), (-1.0, 0.7)])
    for x, z in ((0.17, 0.5), (0.17, 0.44)):
        a.rohr([(x, -1.3, z), (x + 0.05, -1.62, z + 0.02)], 0.03, "metall", 14, True)


AUTO = einsitzer(
    V, H, [(2.42, 0.06, 0.13, 0.18, 0.6), (2.2, 0.12, 0.14, 0.28, 0.6), (1.85, 0.16, 0.17, 0.41, 0.5), (1.45, 0.185, 0.2, 0.54, 0.4), (0.9, 0.23, 0.17, 0.655, 0.3)],
    [(-0.5, 0.345, 0.05, 0.7, 1.03, 0.09), (-0.7, 0.3, 0.05, 0.67, 1.0, 0.085), (-1.2, 0.18, 0.06, 0.55, 0.78, 0.04), (-1.58, 0.1, 0.12, 0.44, 0.58, 0.02)], 2.45, 11,
    kasten={"vorn": 0.45, "hinten": -1.45, "breit": 0.72, "oben": 0.57, "schnitt": 0.3, "schmal": 0.26, "fall": 0.5},
    front={"halb": 0.86, "y": 2.4, "z": 0.095, "tiefe": 0.3, "klappen": 2, "platte": 0.2, "innen": 0.13, "pfeil": 0.25, "traeger": False, "mitte": 0.03, "stoff": "karbon"},
    heck={"halb": 0.45, "y": -1.98, "z": 0.88, "tiefe": 0.3, "unten": 0.42, "platte": (0.1, 0.12, 0.46)},
    flur={"halb": 0.78, "vorn": 0.5, "hinten": -1.18, "heck": (0.48, -0.5, 0.26)}, luft=(0.085, 0.87, 1.01, 0.14), leuchte=(-2.25, 0.32, 0.04, 0.05), mehr=mehr)
