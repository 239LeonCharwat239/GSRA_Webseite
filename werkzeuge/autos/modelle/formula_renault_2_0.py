# Formula Renault 2.0 (Tatuus, Bauart 2013)
# Radstand 2730 mm, Länge rund 4,3 m, Breite rund 1,75 m (Angaben aus der Serie, gerundet). Ohne Halo: hoch angesetzte
# gewölbte Nase zwischen zwei Trägern, wuchtige Airbox, kurze Kästen, Heckflügel mit einem breiten Oberteil.
from einsitzer import einsitzer, finne, getriebe, kamera

V, H = (0.76, 1.27, 0.27, 0.2), (0.735, -1.46, 0.285, 0.25)


def mehr(a):
    getriebe(a, -1.36, -2.0, 0.13, 0.1, 0.5)
    finne(a, [(-0.78, None), (-1.4, 0.86), (-1.62, 0.8), (-1.6, 0.6), (-1.0, 0.7)])


AUTO = einsitzer(
    V, H, [(1.98, 0.09, 0.24, 0.32, 0.5), (1.82, 0.12, 0.255, 0.405, 0.4), (1.55, 0.145, 0.27, 0.49, 0.3), (1.25, 0.17, 0.26, 0.56), (0.88, 0.21, 0.18, 0.63)],
    [(-0.5, 0.345, 0.05, 0.7, 0.965, 0.11), (-0.7, 0.31, 0.05, 0.68, 0.955, 0.1), (-1.1, 0.2, 0.06, 0.58, 0.8, 0.06), (-1.42, 0.12, 0.12, 0.47, 0.63, 0.03)], 2.15, 6,
    kasten={"vorn": 0.4, "hinten": -1.2, "breit": 0.63, "oben": 0.6, "schnitt": 0.16},
    front={"halb": 0.7, "y": 2.13, "z": 0.09, "tiefe": 0.26, "klappen": 1, "platte": 0.2, "endplatte": "lack"},
    heck={"halb": 0.45, "y": -1.8, "z": 0.79, "tiefe": 0.29, "unten": 0.43, "platte": (0.06, 0.12, 0.42)},
    flur={"halb": 0.67, "vorn": 0.48, "hinten": -1.06, "heck": (0.42, -0.4, 0.2)}, luft=(0.085, 0.84, 0.945, 0.12), leuchte=(-2.08, 0.3, 0.035, 0.045), mehr=mehr)
