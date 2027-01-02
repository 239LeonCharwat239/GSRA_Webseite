# Audi RS 3 LMS TCR (zweite Generation)
# Limousine mit breiten Kotflügeln. Form aus den Bildern der Simulation: sechseckiger Grill mit Waben, schmale schräge Leuchten,
# große senkrechte Einlässe außen, Flügel auf zwei Stützen.
from tourenwagen import TEILE, heckteile, oeffnung, rennteile, streifen, tourenwagen, waben

GRILL = [(-0.4, 0.6), (0.4, 0.6), (0.5, 0.5), (0.42, 0.3), (0.34, 0.24), (-0.34, 0.24), (-0.42, 0.3), (-0.5, 0.5)]
LAMPE = [(0.46, 0.63), (0.62, 0.68), (0.82, 0.72), (0.84, 0.65), (0.72, 0.6), (0.62, 0.55), (0.52, 0.55)]
SEITE = [(0.6, 0.47), (0.82, 0.53), (0.86, 0.44), (0.8, 0.22), (0.62, 0.22), (0.68, 0.36)]


def anbauteile(a):
    rennteile(a, {**TEILE, "canards": [((2.02, 0.3), (1.76, 0.4), 0.05)]})
    waben(a, GRILL, 0.045, 1, 0.045, 0.003)
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in SEITE][::s], 0.05, 1, 0.045, 0.003)
    streifen(a, [(0.5, 0.572), (0.6, 0.578), (0.7, 0.622), (0.82, 0.672)], 0.011, "vorn", 0.01, "led", 1, True)
    for x, z in ((0.6, 0.635), (0.69, 0.66), (0.77, 0.685)):
        a.auflegen([(x - 0.025, z - 0.02), (x + 0.025, z - 0.01), (x + 0.03, z + 0.018), (x - 0.02, z + 0.012)], "vorn", 0.012, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    streifen(a, [(0.42, 0.875), (0.6, 0.88), (0.78, 0.862), (0.74, 0.8)], 0.014, "vorn", 0.005, "rot", -1, True)
    heckteile(a, 0.68, 0.8, (0.33, 0.99, 0.745), [(0.56, 0.31, 0.046), (-0.56, 0.31, 0.046)], 0.47)
    # Einlässe an den Ecken der Heckschürze
    streifen(a, [(0.66, 0.54), (0.8, 0.56)], 0.05, "vorn", -0.001, "schwarz", -1, True)


AUTO = tourenwagen([
    oeffnung("vorn", 1.4, 2.7, 0.07, GRILL, 0.015),
    oeffnung("vorn", 1.3, 2.7, 0.07, SEITE, 0.02),
    oeffnung("vorn", 1.3, 2.7, 0.025, LAMPE, 0.01),
    oeffnung("oben", 0.6, 1.2, 0.03, [[(0.18, 1.55), (0.46, 1.5), (0.45, 1.36), (0.2, 1.38)]], 0.02),
    oeffnung("vorn", -2.7, -1.7, 0.012, [(0.36, 0.905), (0.62, 0.912), (0.82, 0.885), (0.79, 0.77), (0.56, 0.79), (0.4, 0.82)], 0.015, "rotglas"),
    oeffnung("vorn", -2.7, -1.8, 0.02, [(-0.26, 0.72), (0.26, 0.72), (0.23, 0.6), (-0.23, 0.6)], 0.02, "mulde", "mulde"),
    oeffnung("vorn", -2.7, -1.7, 0.02, [(-0.72, 0.42), (0.72, 0.42), (0.76, 0.24), (-0.76, 0.24)], 0.03, "karbon"),
], anbauteile)
