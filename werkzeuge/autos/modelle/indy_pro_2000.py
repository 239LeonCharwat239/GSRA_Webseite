# Indy Pro 2000 (Tatuus PM-18)
# Radstand 2750 mm, Spur 1560/1510 mm (Wikipedia: Tatuus F4-T014, Schwestermodell USF-17). Ohne Halo: lange flache Nase, runde
# Airbox über dem Überrollbügel, breiter Frontflügel, Heckflügel mit breiten Endplatten.
from einsitzer import einsitzer, getriebe

V, H = (0.78, 1.25, 0.28, 0.225), (0.755, -1.5, 0.285, 0.27)


def mehr(a):
    getriebe(a, -1.36, -2.02, 0.13, 0.1, 0.49)


AUTO = einsitzer(
    V, H, [(2.24, 0.075, 0.13, 0.195, 0.2), (2.0, 0.115, 0.15, 0.29, 0.2), (1.6, 0.15, 0.18, 0.42, 0.2), (1.25, 0.18, 0.2, 0.525, 0.2), (0.88, 0.22, 0.17, 0.62, 0.2)],
    [(-0.5, 0.345, 0.05, 0.69, 0.985, 0.1), (-0.66, 0.31, 0.05, 0.66, 0.96, 0.1), (-1.1, 0.2, 0.06, 0.57, 0.76, 0.06), (-1.44, 0.12, 0.12, 0.47, 0.62, 0.03)], 2.24, 6,
    kasten={"vorn": 0.4, "hinten": -1.2, "breit": 0.65, "oben": 0.555, "schnitt": 0.2},
    front={"halb": 0.77, "y": 2.24, "z": 0.09, "tiefe": 0.29, "klappen": 2, "platte": 0.22, "endplatte": "lack", "traeger": False},
    heck={"halb": 0.46, "y": -1.82, "z": 0.8, "tiefe": 0.29, "unten": 0.43, "platte": (0.06, 0.15, 0.42)},
    flur={"halb": 0.7, "vorn": 0.48, "hinten": -1.06, "heck": (0.44, -0.42, 0.2)}, luft=(0.085, 0.85, 0.965, 0.12), leuchte=(-2.1, 0.31, 0.035, 0.045), mehr=mehr)
