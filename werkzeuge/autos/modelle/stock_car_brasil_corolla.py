# Stock Car Brasil, Toyota Corolla
# Gesicht aus den Bildern der Simulation: schwarzes Band von Leuchte zu Leuchte, darunter ein breites Maul fast über die ganze
# Front mit Wabengitter, seitlich nach vorn gezogene Kanten, schmale Leuchten, Rückleuchten durch ein Band verbunden.
from brasil import brasil, oeffnung, streifen, waben

BAND = [(-0.5, 0.65), (0.0, 0.612), (0.5, 0.65), (0.5, 0.605), (0.2, 0.56), (-0.2, 0.56), (-0.5, 0.605)]
MAUL = [(-0.5, 0.5), (0.5, 0.5), (0.72, 0.44), (0.66, 0.3), (0.5, 0.22), (-0.5, 0.22), (-0.66, 0.3), (-0.72, 0.44)]
LAMPE = [(0.5, 0.655), (0.66, 0.705), (0.87, 0.775), (0.895, 0.735), (0.84, 0.665), (0.68, 0.612), (0.5, 0.6)]
HECK = [(-0.84, 0.92), (0.84, 0.92), (0.865, 0.81), (0.72, 0.775), (0.5, 0.835), (-0.5, 0.835), (-0.72, 0.775), (-0.865, 0.81)]


def gesicht(a):
    waben(a, MAUL, 0.05, 1, 0.045, 0.003)
    a.kasten(-0.3, 0.3, a.haut_y(0.2, 0.42) - 0.045, a.haut_y(0.2, 0.42) - 0.01, 0.395, 0.45, "schwarzglanz", 0.006)
    streifen(a, [(0.52, 0.5), (0.74, 0.45), (0.86, 0.52), (0.88, 0.6)], 0.014, "vorn", -0.006, "schwarzglanz", 1, True)
    streifen(a, [(0.56, 0.625), (0.7, 0.665), (0.86, 0.73)], 0.012, "vorn", 0.01, "led", 1, True)
    for x, z in ((0.6, 0.655), (0.68, 0.68), (0.76, 0.708)):
        a.auflegen([(x - 0.024, z - 0.014), (x + 0.024, z - 0.002), (x + 0.024, z + 0.016), (x - 0.024, z + 0.004)], "vorn", 0.012, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    streifen(a, [(0.52, 0.88), (0.82, 0.888), (0.835, 0.83), (0.72, 0.805)], 0.016, "vorn", 0.004, "rot", -1, True)
    streifen(a, [(-0.5, 0.88), (0.5, 0.88)], 0.01, "vorn", 0.004, "metall", -1)


AUTO = brasil(gesicht, [
    oeffnung("vorn", 1.4, 2.7, 0.02, BAND, 0.012, "schwarzglanz", "schwarzglanz"), oeffnung("vorn", 1.3, 2.7, 0.085, MAUL, 0.025),
    oeffnung("vorn", 1.3, 2.7, 0.026, LAMPE, 0.01), oeffnung("vorn", -2.7, -1.6, 0.011, HECK, 0.012, "rotglas"),
])
