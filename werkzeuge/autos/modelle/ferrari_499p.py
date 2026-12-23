# Ferrari 499P (Hypercar)
# Form aus den Bildern der Simulation: weich gerundete Kotflügel mit schmalem Lichtstreifen oben und großem dunklem Gitter
# darunter, breite flache Nase, zwei Flügel übereinander am Heck, der untere mit Leuchtband.
from prototypen import grundteile, oeffnung, prototyp, streifen, waben

LAMPE = [(0.6, 0.6), (0.93, 0.655), (0.945, 0.605), (0.92, 0.57), (0.62, 0.535)]
GITTER = [(0.64, 0.5), (0.9, 0.53), (0.91, 0.27), (0.68, 0.24)]
MAUL = [(-0.55, 0.255), (0.55, 0.255), (0.6, 0.14), (-0.6, 0.14)]
HECK = [(-0.9, 0.56), (0.9, 0.56), (0.93, 0.3), (-0.93, 0.3)]


def anbauteile(a):
    grundteile(a, {"finne": [(-0.7, 1.05), (-1.4, 0.88), (-2.1, 0.7), (-2.3, 0.66), (-2.3, 1.04), (-2.1, 1.1), (-1.0, 1.13)], "fluegel": (-2.2, 1.03, 0.28, "karbon"), "hutze": (0.16, 1.14), "stuetzen": (),
                   "endplatte": [(-2.02, 0.84), (-2.22, 1.1), (-2.62, 1.15), (-2.63, 0.98), (-2.55, 0.8), (-2.3, 0.8)]})
    # unterer Flügel mit Leuchtband zwischen den Endplatten
    a.fluegel(0.9, -2.28, 0.835, 0.24, -0.1, "lack", 0.09, 0.05, 0.0)
    a.kasten(-0.89, 0.89, -2.535, -2.515, 0.858, 0.872, "rot", 0.002)
    streifen(a, [(0.625, 0.565), (0.78, 0.598), (0.925, 0.622)], 0.022, "vorn", 0.01, "led", 1, True)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in GITTER][::s], 0.05, 1, 0.03)
    waben(a, MAUL, 0.09, 1, 0.034)
    waben(a, HECK, 0.05, -1, 0.045)


AUTO = prototyp([
    oeffnung("vorn", 1.9, 2.8, 0.13, MAUL, 0.02),
    oeffnung("vorn", 1.7, 2.8, 0.022, LAMPE, 0.015),
    oeffnung("vorn", 1.7, 2.8, 0.09, GITTER, 0.03),
    oeffnung("seite", 0.6, 1.3, 0.1, [(0.52, 0.55), (0.1, 0.55), (0.0, 0.35), (0.44, 0.3)], 0.04),
    oeffnung("vorn", -2.8, -2.0, 0.07, HECK, 0.03),
], anbauteile, {
    "dach": [(2.52, 0.34, 0.31), (2.4, 0.35, 0.395), (2.2, 0.35, 0.468), (1.95, 0.35, 0.53), (1.7, 0.35, 0.574), (1.4, 0.36, 0.612), (1.12, 0.42, 0.655), (0.92, 0.455, 0.742), (0.6, 0.455, 0.875), (0.25, 0.44, 0.972), (-0.1, 0.425, 1.008), (-0.5, 0.4, 0.998),
             (-0.9, 0.35, 0.952), (-1.35, 0.28, 0.868), (-1.7, 0.22, 0.79), (-2.1, 0.15, 0.69), (-2.52, 0.1, 0.6)],
}, kante={"schweller": 0.8, "schulter": 0.4, "kamm": 0.35, "guertel": 0.1, "dach": 0.2})
