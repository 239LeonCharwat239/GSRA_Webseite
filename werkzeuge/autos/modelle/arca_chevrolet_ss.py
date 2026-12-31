# ARCA Chevrolet SS
# Gesicht aus den Bildern der Simulation: flacher oberer Grill mit hellem Rahmen, große eckige Leuchten, darunter breites
# Maul mit hellem Rahmen, außen dunkle Felder mit Lichtstab. Heck: zweiteilige Leuchten, schwarzer Stoßfänger mit Doppelrohren.
from formen import kreis
from nascar_arca import arca, oeffnung, streifen, waben

GRILL = [(-0.36, 0.612), (0.36, 0.612), (0.385, 0.585), (0.33, 0.51), (0.24, 0.496), (-0.24, 0.496), (-0.33, 0.51), (-0.385, 0.585)]
MAUL = [(-0.4, 0.425), (0.4, 0.425), (0.43, 0.39), (0.375, 0.215), (0.32, 0.185), (-0.32, 0.185), (-0.375, 0.215), (-0.43, 0.39)]
LAMPE = [(0.435, 0.602), (0.55, 0.628), (0.69, 0.655), (0.79, 0.668), (0.81, 0.625), (0.77, 0.575), (0.66, 0.532), (0.53, 0.51), (0.455, 0.508)]
FELD = [(0.53, 0.33), (0.66, 0.385), (0.79, 0.42), (0.805, 0.33), (0.75, 0.24), (0.6, 0.2), (0.5, 0.2)]
HECK = [(0.36, 0.835), (0.58, 0.85), (0.76, 0.845), (0.78, 0.79), (0.75, 0.735), (0.56, 0.73), (0.4, 0.75)]


def gesicht(a):
    waben(a, GRILL, 0.028, 1, 0.022)
    waben(a, MAUL, 0.05, 1, 0.022)
    streifen(a, [*GRILL, GRILL[0]], 0.011, "vorn", -0.001, "metall")
    streifen(a, [*MAUL, MAUL[0]], 0.012, "vorn", -0.001, "metall")
    for z in (0.33, 0.265):
        streifen(a, [(-0.36, z), (0.36, z)], 0.02, "vorn", 0.022, "schwarzglanz")
    # Leuchten: Reflektor mit zwei Linsen, orange Ecke
    for x, z, r in ((0.55, 0.57, 0.036), (0.655, 0.595, 0.034)):
        a.auflegen(kreis(x, z, r, 20), "vorn", 0.004, "schwarzglanz", 1, 0.003, True, 0.03)
        a.auflegen(kreis(x, z, r * 0.72, 18), "vorn", 0.002, "led", 1, 0.003, True, 0.03)
    a.auflegen([(0.735, 0.585), (0.79, 0.612), (0.795, 0.655), (0.75, 0.65)], "vorn", 0.004, "ledorange", 1, 0.003, True, 0.03)
    streifen(a, [(0.45, 0.6), (0.6, 0.632), (0.78, 0.66)], 0.008, "vorn", 0.004, "weiss", 1, True)
    streifen(a, [(0.59, 0.305), (0.76, 0.36)], 0.018, "vorn", 0.006, "led", 1, True)
    # Heck
    a.auflegen([(0.385, 0.822), (0.545, 0.836), (0.535, 0.745), (0.42, 0.765)], "vorn", 0.0015, "rotglas", -1, 0.004, True, 0.03)
    a.auflegen([(0.57, 0.838), (0.752, 0.834), (0.765, 0.79), (0.74, 0.747), (0.56, 0.744)], "vorn", 0.0015, "rot", -1, 0.004, True, 0.03)
    streifen(a, [(0.44, 0.792), (0.74, 0.79)], 0.014, "vorn", -0.001, "reflektor", -1, True)
    streifen(a, [(0.47, 0.526), (0.62, 0.529), (0.765, 0.531)], 0.013, "vorn", 0.0008, "rot", -1, True)
    for x in (0.545, 0.635):
        a.auflegen(kreis(x, 0.49, 0.04, 22), "vorn", 0.0, "metall", -1, 0.004, True, 0.03)
        a.auflegen(kreis(x, 0.49, 0.03, 20), "vorn", -0.0015, "schwarz", -1, 0.004, True, 0.03)


AUTO = arca(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.035, GRILL, 0.012), oeffnung("vorn", 1.4, 2.7, 0.06, MAUL, 0.012), oeffnung("vorn", 1.2, 2.7, 0.006, LAMPE, 0.01, "reflektor"),
                      oeffnung("vorn", 1.2, 2.7, 0.012, FELD, 0.012, "schwarzglanz"), oeffnung("vorn", -3.0, -2.2, 0.004, HECK, 0.012, "schwarzglanz"),
                      oeffnung("vorn", -3.0, -2.2, 0.003, [(-0.78, 0.545), (0.78, 0.545), (0.79, 0.44), (0.5, 0.425), (-0.5, 0.425), (-0.79, 0.44)], 0.02, "schwarz")])
