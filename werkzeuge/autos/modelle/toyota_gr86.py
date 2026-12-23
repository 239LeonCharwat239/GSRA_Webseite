# Toyota GR86 (Markenpokal)
# Coupé, 4265 × 1775 mm, Radstand 2575 mm. Form aus den Bildern der Simulation: breites trapezförmiges Maul mit Waben, runde
# eingezogene Leuchten, senkrechte Einlässe außen, lange Haube, Flügel auf dem Heckdeckel.
from tourenwagen import COUPE, COUPE_FENSTER, COUPE_FUGEN, COUPE_RAND, TEILE, oeffnung, rennteile, streifen, tourenwagen, waben

MAUL = [(-0.5, 0.46), (0.5, 0.46), (0.62, 0.36), (0.6, 0.22), (-0.6, 0.22), (-0.62, 0.36)]
LAMPE = [(0.5, 0.585), (0.6, 0.655), (0.72, 0.705), (0.84, 0.72), (0.86, 0.66), (0.8, 0.6), (0.68, 0.56), (0.56, 0.55)]


def anbauteile(a):
    rennteile(a, {**TEILE, "fluegel": (-1.98, 1.3, 0.24, 0.8, (-1.95, 1.02), 0.5, 0.11)})
    waben(a, MAUL, 0.07, 1, 0.036)
    streifen(a, [(-0.55, 0.42), (0.55, 0.42)], 0.012, "vorn", 0.02, "schwarzglanz", 1)
    # Tagfahrlicht als Haken, Projektorlinse
    streifen(a, [(0.54, 0.572), (0.68, 0.585), (0.79, 0.62), (0.835, 0.69)], 0.013, "vorn", 0.01, "led", 1, True)
    for r, w, t in ((0.036, "metall", 0.016), (0.026, "led", 0.012)):
        a.auflegen([(0.705 + r * p, 0.648 + r * q) for p, q in KREIS], "vorn", t, w, 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    # Rückleuchten: liegendes Hufeisen
    streifen(a, [(0.44, 0.9), (0.76, 0.9), (0.8, 0.84), (0.74, 0.78), (0.56, 0.78)], 0.02, "vorn", 0.004, "rot", -1, True)


import math

KREIS = [(math.cos(math.pi * k / 8), math.sin(math.pi * k / 8)) for k in range(16)]
AUTO = tourenwagen([
    oeffnung("vorn", 1.4, 2.7, 0.09, MAUL, 0.03),
    oeffnung("vorn", 1.3, 2.7, 0.028, LAMPE, 0.02),
    oeffnung("vorn", 1.3, 2.7, 0.05, [(0.74, 0.47), (0.86, 0.52), (0.87, 0.28), (0.72, 0.25)], 0.02),
    oeffnung("seite", 0.6, 1.3, 0.02, [(0.86, 0.68), (0.76, 0.7), (0.78, 0.5), (0.86, 0.47)], 0.01),
    oeffnung("vorn", -2.7, -1.6, 0.012, [(0.42, 0.93), (0.8, 0.93), (0.84, 0.84), (0.77, 0.745), (0.54, 0.745), (0.46, 0.83)], 0.02, "schwarzglanz"),
    oeffnung("vorn", -2.7, -1.8, 0.02, [(-0.27, 0.72), (0.27, 0.72), (0.24, 0.6), (-0.24, 0.6)], 0.02, "mulde", "mulde"),
    oeffnung("vorn", -2.7, -1.7, 0.02, [(-0.7, 0.44), (0.7, 0.44), (0.78, 0.22), (-0.78, 0.22)], 0.03, "karbon"),
], anbauteile, COUPE, {"vorn": (0.755, 1.285, 0.318, 0.235), "hinten": (0.755, -1.29, 0.318, 0.235), "halb": 2.17, "felge": 3, "seite": (-0.4, 0.5, 0.28, 0.8)}, COUPE_FENSTER, COUPE_RAND, (-0.86, -1.6, 0.48, 0.45), (-0.45,),
    {"laengs": [(-9, -8.85), (-2.3, -2.15), (-1.75, -1.705), (-0.9, -0.855), (0.9, 0.855), (1.75, 1.705), (2.24, 2.11), (9, 8.87)], "breit": (0.7, 0.7)}, fugen=COUPE_FUGEN)
