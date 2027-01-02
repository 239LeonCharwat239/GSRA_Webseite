# Stock Car Brasil, Chevrolet Cruze
# Gesicht aus den Bildern der Simulation: schmaler oberer Grill, großes sechseckiges Maul mit Querstreben und hellem Rahmen,
# lange schmale Leuchten mit Lichthaken, dreieckige Einlässe außen.
from brasil import brasil, oeffnung, streifen, waben

OBEN = [(-0.38, 0.645), (0.38, 0.645), (0.43, 0.615), (0.34, 0.585), (-0.34, 0.585), (-0.43, 0.615)]
MAUL = [(-0.42, 0.545), (0.42, 0.545), (0.52, 0.46), (0.44, 0.28), (0.36, 0.24), (-0.36, 0.24), (-0.44, 0.28), (-0.52, 0.46)]
LAMPE = [(0.47, 0.64), (0.62, 0.69), (0.86, 0.765), (0.89, 0.72), (0.84, 0.64), (0.68, 0.585), (0.5, 0.57)]
SEITE = [(0.64, 0.45), (0.86, 0.4), (0.86, 0.27), (0.66, 0.3)]
HECK = [(0.46, 0.9), (0.66, 0.93), (0.85, 0.925), (0.865, 0.8), (0.7, 0.755), (0.5, 0.78)]


def gesicht(a):
    for z in (0.3, 0.355, 0.41, 0.465, 0.515):
        b = 0.4 + max(0.0, 0.09 - abs(z - 0.46) * 0.7)
        streifen(a, [(-b, z + 0.008), (0.0, z - 0.006), (b, z + 0.008)], 0.013, "vorn", 0.03, "schwarzglanz")
    streifen(a, [*MAUL, MAUL[0]], 0.012, "vorn", -0.004, "metall")
    waben(a, OBEN, 0.03, 1, 0.022)
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in SEITE][::s], 0.05, 1, 0.034)
    streifen(a, [(0.82, 0.735), (0.74, 0.655), (0.58, 0.603)], 0.013, "vorn", 0.01, "led", 1, True)
    for x, z in ((0.6, 0.643), (0.69, 0.672)):
        a.auflegen([(x - 0.03, z - 0.018), (x + 0.03, z - 0.006), (x + 0.03, z + 0.02), (x - 0.03, z + 0.008)], "vorn", 0.012, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    streifen(a, [(0.54, 0.872), (0.82, 0.892), (0.83, 0.825), (0.7, 0.79), (0.56, 0.805)], 0.016, "vorn", 0.004, "rot", -1, True)


AUTO = brasil(gesicht, [
    oeffnung("vorn", 1.4, 2.7, 0.04, OBEN, 0.01), oeffnung("vorn", 1.4, 2.7, 0.085, MAUL, 0.02), oeffnung("vorn", 1.3, 2.7, 0.06, SEITE, 0.02),
    oeffnung("vorn", 1.3, 2.7, 0.026, LAMPE, 0.01), oeffnung("vorn", -2.7, -1.6, 0.011, HECK, 0.012, "rotglas"),
])
