# NASCAR O'Reilly Series (früher Xfinity) Toyota Supra
# Gesicht aus den Bildern der Simulation: glatte spitze Nase ohne oberen Grill, lange schmale Leuchten, darunter drei große
# Einlässe mit Wabengitter, der mittlere trapezförmig, die äußeren als Dreiecke.
from nascar_stahl import oeffnung, oreilly, streifen, waben

MITTE = [(-0.27, 0.45), (0.27, 0.45), (0.35, 0.225), (-0.35, 0.225)]
AUSSEN = [(0.44, 0.47), (0.735, 0.5), (0.74, 0.4), (0.6, 0.27), (0.42, 0.235), (0.385, 0.33)]
LAMPE = [(0.5, 0.6), (0.64, 0.655), (0.785, 0.69), (0.795, 0.63), (0.68, 0.575), (0.53, 0.535)]


def gesicht(a):
    waben(a, MITTE, 0.045, 1, 0.026)
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in AUSSEN][::s], 0.03, 1, 0.036)
    streifen(a, [(-0.24, 0.325), (0.24, 0.325)], 0.14, "vorn", 0.03, "schwarz", 1)
    waben(a, [(-0.23, 0.387), (0.23, 0.387), (0.23, 0.265), (-0.23, 0.265)], 0.027, 1, 0.018, 0.0018, "metall")
    streifen(a, [(0.545, 0.555), (0.68, 0.592), (0.785, 0.642)], 0.013, "vorn", 0.005, "led", 1, True)
    for k in range(3):
        x = 0.58 + k * 0.062
        streifen(a, [(x, 0.597 + k * 0.018), (x + 0.028, 0.612 + k * 0.018)], 0.03, "vorn", 0.006, "reflektor", 1, True)
    streifen(a, [(0.36, 0.84), (0.58, 0.855), (0.7, 0.835)], 0.03, "vorn", -0.0028, "rot", -1, True)
    streifen(a, [(0.45, 0.8), (0.68, 0.8)], 0.016, "vorn", -0.0028, "rot", -1, True)


AUTO = oreilly(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.055, MITTE, 0.015), oeffnung("vorn", 1.2, 2.7, 0.04, AUSSEN, 0.02), oeffnung("vorn", 1.2, 2.7, 0.016, LAMPE, 0.012, "schwarzglanz")])
