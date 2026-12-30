# Lotus 79 (Formel 1, 1978)
# Radstand 2743 mm, Spur 1702/1626 mm (Wikipedia: Lotus 79). Der erste echte Wagen mit Bodeneffekt: flache Schaufelnase, breite
# gerade Seitenkästen mit Schürzen bis zum Boden, schmaler Rumpf, großer Heckflügel auf einem Mittelträger.
from einsitzer import buegel, einsitzer, getriebe, windschutz

V, H = (0.851, 1.3, 0.29, 0.3), (0.813, -1.443, 0.33, 0.46)


def mehr(a):
    windschutz(a, 0.1, 0.27, 75)
    buegel(a, 1.0, -0.47, 0.18, "schwarz", None)
    getriebe(a, -1.3, -1.75, 0.13, 0.14, 0.46, "metall")
    # Schürzen, Kühlschlitze oben auf den Kästen, Ölkühler
    a.platte([(0.5, 0.03), (-1.0, 0.03), (-1.0, 0.09), (0.5, 0.09)], "seite", 0.915, 0.925, "schwarz", 0.0, True)
    for k in range(6):
        a.kasten(0.46, 0.8, -0.28 - k * 0.062, -0.255 - k * 0.062, 0.5, 0.5465 - k * 0.0006, "schwarz", 0.0, True)
    a.platte([(-1.62, 0.4), (-1.9, 0.44), (-1.98, 0.8), (-1.72, 0.8)], "seite", -0.012, 0.012, "metall", 0.003)
    for x in (0.11,):
        a.rohr([(x, -1.05, 0.48), (x + 0.05, -1.4, 0.5), (x + 0.05, -1.78, 0.47)], 0.036, "metall", 14, True)
        a.rohr([(x + 0.05, -1.7, 0.4775), (x + 0.05, -1.784, 0.47)], 0.031, "schwarz", 14, True)


AUTO = einsitzer(
    V, H, [(2.2, 0.3, 0.17, 0.21, 0.1), (1.95, 0.31, 0.175, 0.3, 0.15), (1.6, 0.27, 0.18, 0.41, 0.2), (1.25, 0.26, 0.17, 0.52, 0.2), (0.88, 0.265, 0.14, 0.62, 0.2)],
    [(-0.5, 0.33, 0.07, 0.66, 0.86, 0.15), (-0.7, 0.3, 0.07, 0.62, 0.8, 0.14), (-1.05, 0.24, 0.08, 0.55, 0.66, 0.12), (-1.38, 0.17, 0.12, 0.46, 0.52, 0.09)], 2.15, 12,
    kasten={"vorn": 0.58, "hinten": -1.12, "breit": 0.93, "oben": 0.545, "schnitt": 0.09, "schmal": 0.9, "fall": 0.92, "lang": 0.9, "unten": 0.05, "rund": 0.06},
    front={"halb": 0.78, "y": 2.14, "z": 0.17, "tiefe": 0.27, "klappen": 1, "platte": 0.13, "innen": 0.3, "endplatte": "lack", "traeger": False, "klappe": "k-gelb"},
    heck={"halb": 0.52, "y": -1.7, "z": 0.82, "tiefe": 0.33, "klappen": 1, "platte": (0.05, 0.11, 0.24), "fuss": None, "stoff": "lack"},
    flur={"halb": 0.9, "vorn": 0.42, "hinten": -1.02, "heck": (0.5, 0.0, 0.2)}, rohr=True, lager=(0.24, 0.2, 0.42, 0.14, 0.2, 0.42), leuchte=(-1.84, 0.34, 0.03, 0.03), mehr=mehr, seiteX=(0.6, 1.0))
