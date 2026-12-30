# Super Formula Lights (Dallara 320, Einheitswagen der zweiten japanischen Liga)
# 4934 × 1875 mm, Radstand 2866 mm (Wikipedia: Dallara 320). Halo, breite flache Nase, hohe dreieckige Airbox, lange Finne bis
# zum Heckflügel, tief unterschnittene Kästen, große schlichte Endplatten.
from einsitzer import einsitzer, finne, getriebe, kamera

V, H = (0.81, 1.32, 0.2875, 0.23), (0.785, -1.546, 0.295, 0.28)


def mehr(a):
    getriebe(a, -1.42, -2.2, 0.13, 0.1, 0.48)
    finne(a, [(-0.78, None), (-1.3, 0.985), (-1.86, 0.95), (-1.9, 0.66), (-1.5, 0.58), (-0.8, 0.8)])
    kamera(a, -0.6, 1.03)


AUTO = einsitzer(
    V, H, [(2.36, 0.12, 0.17, 0.235, 0.2), (2.1, 0.15, 0.2, 0.32, 0.2), (1.75, 0.165, 0.225, 0.43, 0.2), (1.32, 0.185, 0.22, 0.54, 0.2), (0.88, 0.225, 0.16, 0.628, 0.2)],
    [(-0.5, 0.345, 0.05, 0.69, 0.985, 0.1), (-0.7, 0.31, 0.05, 0.66, 0.985, 0.095), (-1.15, 0.2, 0.06, 0.55, 0.84, 0.05), (-1.5, 0.12, 0.12, 0.45, 0.66, 0.025)], 2.46, 9,
    kasten={"vorn": 0.44, "hinten": -1.35, "breit": 0.7, "oben": 0.575, "schnitt": 0.26},
    front={"halb": 0.88, "y": 2.42, "z": 0.085, "tiefe": 0.28, "klappen": 2, "platte": 0.22, "innen": 0.17, "pfeil": 0.16, "endplatte": "lack"},
    heck={"halb": 0.46, "y": -2.06, "z": 0.83, "tiefe": 0.29, "unten": 0.43, "platte": (0.06, 0.13, 0.44), "kerben": 3},
    flur={"halb": 0.76, "vorn": 0.52, "hinten": -1.12, "heck": (0.48, -0.55, 0.24)}, bogen=True, luft=(0.09, 0.84, 0.965, 0.12), leuchte=(-2.36, 0.29, 0.04, 0.045), mehr=mehr)
