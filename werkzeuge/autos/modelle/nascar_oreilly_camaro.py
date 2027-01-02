# NASCAR O'Reilly Series (früher Xfinity) Chevrolet Camaro
# Gesicht aus den Bildern der Simulation: schmale schräge Leuchten, dazwischen flacher Schlitz und dunkles Querband, darunter
# breites dunkles Maul mit senkrechten hellen Spangen außen.
from nascar_stahl import oeffnung, oreilly, streifen, waben

SCHLITZ = [(-0.42, 0.575), (0.42, 0.575), (0.46, 0.535), (-0.46, 0.535)]
MAUL = [(-0.6, 0.49), (0.6, 0.49), (0.56, 0.35), (0.42, 0.215), (-0.42, 0.215), (-0.56, 0.35)]
LAMPE = [(0.47, 0.585), (0.62, 0.62), (0.77, 0.64), (0.775, 0.575), (0.66, 0.54), (0.49, 0.525)]


def gesicht(a):
    waben(a, MAUL, 0.05, 1, 0.024)
    waben(a, SCHLITZ, 0.025, 1, 0.02)
    streifen(a, [(-0.6, 0.468), (0.6, 0.468)], 0.05, "vorn", 0.006, "schwarzglanz", 1)
    for z in (0.4, 0.335):
        streifen(a, [(-0.52, z), (0.52, z)], 0.012, "vorn", 0.028, "schwarzglanz", 1)
    streifen(a, [(-0.24, 0.31), (0.24, 0.31)], 0.13, "vorn", 0.034, "schwarz", 1)
    waben(a, [(-0.23, 0.365), (0.23, 0.365), (0.23, 0.255), (-0.23, 0.255)], 0.031, 1, 0.018, 0.0018, "metall")
    streifen(a, [(0.5, 0.555), (0.64, 0.582), (0.765, 0.603)], 0.014, "vorn", 0.005, "led", 1, True)
    streifen(a, [(0.545, 0.6), (0.6, 0.575)], 0.02, "vorn", 0.005, "reflektor", 1, True)
    for x in (0.42, 0.55):
        streifen(a, [(x, 0.85), (x + 0.09, 0.847), (x + 0.09, 0.775), (x, 0.775), (x, 0.85)], 0.016, "vorn", -0.0028, "rot", -1, True)


AUTO = oreilly(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.03, SCHLITZ, 0.01), oeffnung("vorn", 1.4, 2.7, 0.06, MAUL, 0.02), oeffnung("vorn", 1.2, 2.7, 0.016, LAMPE, 0.012, "schwarzglanz"),
                         oeffnung("vorn", 1.2, 2.7, 0.03, [(0.67, 0.45), (0.77, 0.45), (0.755, 0.3), (0.64, 0.28)], 0.012)])
