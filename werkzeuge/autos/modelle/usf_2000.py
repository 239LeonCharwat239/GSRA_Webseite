# USF 2000 (Tatuus USF-17)
# Radstand 2750 mm, Spur 1560/1510 mm (Wikipedia: Tatuus F4-T014, Spalte USF-17). Wie der Indy Pro 2000, aber mit freiem
# Überrollbügel ohne Airbox, schmaleren Rädern und kleinerem Heckflügel.
from einsitzer import einsitzer, getriebe
from formelwagen import kamera

V, H = (0.775, 1.25, 0.275, 0.19), (0.755, -1.5, 0.28, 0.235)


def mehr(a):
    getriebe(a, -1.36, -2.02, 0.13, 0.1, 0.49)
    a.kissen((0.0, -0.53, 0.945), (0.075, 0.05, 0.04), "schwarz", False, None, 2)
    kamera(a, -0.56, 1.02, "schwarz")


AUTO = einsitzer(
    V, H, [(2.24, 0.075, 0.13, 0.195, 0.2), (2.0, 0.115, 0.15, 0.29, 0.2), (1.6, 0.15, 0.18, 0.42, 0.2), (1.25, 0.18, 0.2, 0.525, 0.2), (0.88, 0.22, 0.17, 0.62, 0.2)],
    [(-0.5, 0.345, 0.05, 0.69, 0.945, 0.075), (-0.6, 0.32, 0.05, 0.67, 0.88, 0.09), (-0.8, 0.27, 0.05, 0.62, 0.75, 0.1), (-1.44, 0.12, 0.12, 0.47, 0.57, 0.04)], 2.22, 9,
    kasten={"vorn": 0.4, "hinten": -1.2, "breit": 0.64, "oben": 0.55, "schnitt": 0.2},
    front={"halb": 0.77, "y": 2.24, "z": 0.09, "tiefe": 0.28, "klappen": 1, "platte": 0.22, "endplatte": "lack", "traeger": False},
    heck={"halb": 0.44, "y": -1.82, "z": 0.8, "tiefe": 0.25, "unten": 0.44, "platte": (0.05, 0.12, 0.42)},
    flur={"halb": 0.68, "vorn": 0.48, "hinten": -1.06, "heck": (0.42, -0.4, 0.19)}, leuchte=(-2.1, 0.31, 0.035, 0.045), mehr=mehr)
