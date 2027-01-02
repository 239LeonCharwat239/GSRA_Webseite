# Euro NASCAR V8GP (Einheitskarosserie der europäischen Serie)
# Karosseriefamilie wie ARCA und zweite Liga (nascar_arca.py). Gesicht aus dem Bild der Simulation: ovaler Wabengrill zwischen
# großen klaren Leuchten, darunter breites trapezförmiges Maul mit Querstrebe, außen zwei Gitterfelder, helles Frontblech.
from formen import kreis
from nascar_arca import arca, oeffnung, streifen, waben

GRILL = [(-0.34, 0.6), (-0.2, 0.618), (0.2, 0.618), (0.34, 0.6), (0.37, 0.57), (0.33, 0.528), (0.2, 0.508), (-0.2, 0.508), (-0.33, 0.528), (-0.37, 0.57)]
MAUL = [(-0.4, 0.43), (0.4, 0.43), (0.44, 0.4), (0.37, 0.2), (-0.37, 0.2), (-0.44, 0.4)]
LAMPE = [(0.43, 0.6), (0.55, 0.635), (0.7, 0.665), (0.79, 0.672), (0.815, 0.62), (0.77, 0.56), (0.64, 0.515), (0.5, 0.505), (0.44, 0.53)]
FELD = [(0.5, 0.33), (0.66, 0.36), (0.79, 0.37), (0.8, 0.29), (0.7, 0.22), (0.5, 0.2)]
HECK = [(0.36, 0.83), (0.58, 0.845), (0.76, 0.84), (0.775, 0.76), (0.74, 0.715), (0.56, 0.715), (0.4, 0.74)]


def gesicht(a):
    waben(a, GRILL, 0.024, 1, 0.026)
    streifen(a, [*GRILL, GRILL[0]], 0.011, "vorn", -0.001, "metall")
    waben(a, MAUL, 0.05, 1, 0.022)
    streifen(a, [(-0.42, 0.375), (0.42, 0.375)], 0.028, "vorn", 0.012, "schwarzglanz")
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in FELD][::s], 0.01, 1, 0.022)
    for x, z, r in ((0.545, 0.568, 0.044), (0.665, 0.592, 0.042)):
        a.auflegen(kreis(x, z, r, 20), "vorn", 0.004, "metall", 1, 0.003, True, 0.03)
        a.auflegen(kreis(x, z, r * 0.7, 18), "vorn", 0.002, "led", 1, 0.003, True, 0.03)
    streifen(a, [(0.46, 0.528), (0.63, 0.535), (0.76, 0.582)], 0.01, "vorn", 0.004, "led", 1, True)
    # Hutze auf dem Dach für die Frischluft
    z = a.haut_z(0.0, -0.1)
    a.kissen((0.0, -0.12, z + 0.012), (0.17, 0.11, 0.03), "schwarz")
    # Heck
    for x0, x1 in ((0.4, 0.56), (0.585, 0.745)):
        a.auflegen([(x0, 0.82), (x1, 0.828), (x1, 0.735), (x0 + 0.015, 0.745)], "vorn", 0.0015, "rot" if x0 > 0.5 else "rotglas", -1, 0.004, True, 0.03)
    streifen(a, [(-0.79, 0.555), (0.79, 0.555)], 0.007, "vorn", -0.002, "schwarz", -1)


AUTO = arca(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.03, GRILL, 0.015), oeffnung("vorn", 1.4, 2.7, 0.06, MAUL, 0.015), oeffnung("vorn", 1.2, 2.7, 0.006, LAMPE, 0.012, "reflektor"),
                      oeffnung("vorn", 1.2, 2.7, 0.016, FELD, 0.012), oeffnung("vorn", -3.0, -2.2, 0.004, HECK, 0.012, "schwarzglanz")])
