# BMW M2 CS Racing (F87)
# Coupé, 4461 × 1871 mm, Radstand 2693 mm. Form aus den Bildern der Simulation: zwei breite flache Nieren, eckige Leuchten mit
# je zwei Ringen, dreigeteilte Schürze mit großen Einlässen, kräftige Kotflügel.
from tourenwagen import COUPE, COUPE_FENSTER, COUPE_FUGEN, COUPE_RAND, TEILE, heckteile, oeffnung, rennteile, streifen, tourenwagen, waben

NIERE = [(0.03, 0.585), (0.27, 0.6), (0.34, 0.565), (0.31, 0.47), (0.24, 0.445), (0.05, 0.445), (0.03, 0.47)]
LAMPE = [(0.4, 0.585), (0.48, 0.635), (0.82, 0.72), (0.86, 0.68), (0.84, 0.6), (0.62, 0.555), (0.46, 0.545)]
MITTE = [(-0.42, 0.37), (0.42, 0.37), (0.48, 0.2), (-0.48, 0.2)]
SEITE = [(0.55, 0.38), (0.84, 0.5), (0.86, 0.3), (0.62, 0.22)]


def anbauteile(a):
    rennteile(a, {**TEILE, "fluegel": (-2.0, 1.28, 0.24, 0.82, (-1.97, 1.02), 0.5, 0.11)})
    for s in (1, -1):
        for k in range(6):
            x = s * (0.065 + k * 0.042)
            a.rohr([(x, a.haut_y(x, 0.57) - 0.022, 0.578), (x, a.haut_y(x, 0.46) - 0.022, 0.455)], 0.006, "schwarzglanz", 6)
        waben(a, [(s * x, z) for x, z in SEITE][::s], 0.07, 1, 0.034)
    waben(a, MITTE, 0.07, 1, 0.034)
    for x, z in ((0.58, 0.61), (0.725, 0.642)):  # Leuchtringe, unten gerade
        ring = [(x + 0.043 * math.cos(math.radians(w)), z + 0.036 * math.sin(math.radians(w))) for w in range(-40, 221, 20)]
        streifen(a, ring, 0.009, "vorn", 0.012, "led", 1, True)
        a.auflegen([(x + 0.02 * math.cos(math.pi * k / 6), z + 0.02 * math.sin(math.pi * k / 6)) for k in range(12)], "vorn", 0.014, "metall", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    streifen(a, [(0.46, 0.895), (0.78, 0.885), (0.81, 0.8), (0.66, 0.785)], 0.022, "vorn", 0.004, "rot", -1, True)
    heckteile(a, 0.7, 0.8, (0.43, 0.99, 0.76), [(0.3, 0.3, 0.04), (0.39, 0.3, 0.04), (-0.3, 0.3, 0.04), (-0.39, 0.3, 0.04)], 0.5)
    for s in (1, -1):
        streifen(a, [(s * 0.72, 0.6), (s * 0.79, 0.44)], 0.045, "vorn", -0.001, "schwarz", -1)


import math

AUTO = tourenwagen([
    oeffnung("vorn", 1.4, 2.7, 0.05, NIERE, 0.025),
    oeffnung("vorn", 1.4, 2.7, 0.09, MITTE, 0.02),
    oeffnung("vorn", 1.3, 2.7, 0.09, SEITE, 0.02),
    oeffnung("vorn", 1.3, 2.7, 0.028, LAMPE, 0.012),
    oeffnung("seite", 0.6, 1.3, 0.02, [(0.84, 0.72), (0.74, 0.735), (0.76, 0.62), (0.84, 0.6)], 0.01),
    oeffnung("vorn", -2.7, -1.6, 0.012, [(0.44, 0.925), (0.8, 0.915), (0.845, 0.86), (0.83, 0.77), (0.6, 0.755), (0.52, 0.85), (0.44, 0.86)], 0.015, "rotglas"),
    oeffnung("vorn", -2.7, -1.8, 0.02, [(-0.27, 0.74), (0.27, 0.74), (0.24, 0.62), (-0.24, 0.62)], 0.02, "mulde", "mulde"),
    oeffnung("vorn", -2.7, -1.7, 0.02, [(-0.7, 0.42), (0.7, 0.42), (0.76, 0.24), (-0.76, 0.24)], 0.03, "karbon"),
], anbauteile, COUPE, {"vorn": (0.795, 1.345, 0.325, 0.255), "hinten": (0.795, -1.348, 0.325, 0.265), "halb": 2.27, "felge": 3, "seite": (-0.4, 0.5, 0.28, 0.8)}, COUPE_FENSTER, COUPE_RAND, (-0.86, -1.6, 0.48, 0.45), (-0.45,),
    {"laengs": [(-9, -8.96), (-2.3, -2.26), (-1.75, -1.763), (-0.9, -0.913), (0.9, 0.915), (1.75, 1.765), (2.24, 2.2), (9, 8.96)], "breit": (0.7, 0.86)}, fugen=COUPE_FUGEN)
