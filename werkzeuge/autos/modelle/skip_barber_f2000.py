# Skip Barber Formula 2000 (Schulwagen)
# Radstand rund 2,6 m, Breite rund 1,65 m (gerundete Angaben der Schule). Schmale runde Nase, kleiner Frontflügel, hoher
# Überrollbügel mit Kopfstütze, kantige kurze Kästen, einfacher Heckflügel auf zwei Trägern, silberne Fünfspeichenräder.
from einsitzer import buegel, einsitzer, getriebe, windschutz

V, H = (0.735, 1.28, 0.285, 0.19), (0.73, -1.32, 0.29, 0.23)


def mehr(a):
    windschutz(a, 0.08, 0.265, 75)
    buegel(a, 1.1, -0.5, 0.15, "schwarz", -0.95, 0.72)
    getriebe(a, -1.02, -1.62, 0.13, 0.12, 0.44, "metall")
    a.rohr([(0.24, -0.9, 0.36), (0.34, -1.05, 0.36), (0.35, -1.62, 0.36)], 0.03, "metall", 14)


AUTO = einsitzer(
    V, H, [(2.05, 0.1, 0.17, 0.28, 0.9), (1.85, 0.15, 0.17, 0.375, 0.8), (1.55, 0.19, 0.17, 0.465, 0.6), (1.25, 0.215, 0.16, 0.54, 0.5), (0.88, 0.24, 0.13, 0.63, 0.4)],
    [(-0.5, 0.345, 0.06, 0.69, 0.92, 0.12), (-0.68, 0.32, 0.06, 0.66, 0.84, 0.13), (-0.95, 0.25, 0.08, 0.56, 0.66, 0.11), (-1.18, 0.17, 0.12, 0.45, 0.5, 0.08)], 2.03, 12,
    kasten={"vorn": 0.26, "hinten": -0.95, "breit": 0.6, "oben": 0.46, "schnitt": 0.07, "schmal": 0.66, "fall": 0.8, "rund": 0.06},
    front={"halb": 0.66, "y": 2.02, "z": 0.12, "tiefe": 0.24, "klappen": 0, "platte": 0.12, "innen": 0.1, "endplatte": "karbon", "stoff": "karbon", "traeger": False},
    heck={"halb": 0.46, "y": -1.66, "z": 0.78, "tiefe": 0.3, "klappen": 0, "platte": (0.05, 0.1, 0.16), "stoff": "karbon", "endplatte": "karbon", "fuss": (0.08, -0.34, 0.42)},
    flur={"halb": 0.6, "vorn": 0.3, "hinten": -0.9, "heck": (0.4, 0.0, 0.2)}, rohr=True, lager=(0.17, 0.18, 0.42, 0.12, 0.17, 0.38), leuchte=(-1.7, 0.32, 0.03, 0.035), mehr=mehr)
