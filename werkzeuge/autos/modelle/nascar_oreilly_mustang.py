# NASCAR O'Reilly Series (früher Xfinity) Ford Mustang (heutiges Gesicht)
# Gesicht aus den Bildern der Simulation: flacher sechseckiger Grill mit Rahmen, daneben kleine schräge Einlässe, breite dunkle
# Leuchten mit drei Schrägstäben, Maul mit seitlichen Einlässen, je drei senkrechte Rückleuchten.
from nascar_stahl import oeffnung, oreilly, streifen, waben

GRILL = [(-0.33, 0.6), (0.33, 0.6), (0.37, 0.535), (0.3, 0.465), (-0.3, 0.465), (-0.37, 0.535)]
NEBEN = [(0.385, 0.605), (0.46, 0.61), (0.44, 0.48), (0.36, 0.47), (0.405, 0.535)]
MAUL = [(-0.34, 0.41), (0.34, 0.41), (0.3, 0.225), (-0.3, 0.225)]
AUSSEN = [(0.4, 0.405), (0.72, 0.45), (0.735, 0.35), (0.56, 0.25), (0.37, 0.235)]
LAMPE = [(0.475, 0.605), (0.64, 0.64), (0.775, 0.655), (0.785, 0.575), (0.68, 0.53), (0.49, 0.5)]


def gesicht(a):
    waben(a, GRILL, 0.035, 1, 0.026)
    waben(a, MAUL, 0.05, 1, 0.024)
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in AUSSEN][::s], 0.03, 1, 0.026)
    streifen(a, [(0.0, 0.592), (0.325, 0.592), (0.36, 0.535), (0.295, 0.473), (0.0, 0.473)], 0.016, "vorn", 0.0, "schwarzglanz", 1, True)
    streifen(a, [(0.395, 0.596), (0.448, 0.6), (0.43, 0.488), (0.375, 0.48)], 0.012, "vorn", 0.0, "metall", 1, True)
    streifen(a, [(-0.23, 0.318), (0.23, 0.318)], 0.14, "vorn", 0.036, "schwarz", 1)
    waben(a, [(-0.22, 0.38), (0.22, 0.38), (0.22, 0.258), (-0.22, 0.258)], 0.033, 1, 0.018, 0.0018, "metall")
    for k in range(3):
        x = 0.545 + k * 0.07
        streifen(a, [(x, 0.54 + k * 0.012), (x + 0.03, 0.605 + k * 0.012)], 0.018, "vorn", 0.006, "led", 1, True)
    for k in range(3):
        x = 0.42 + k * 0.095
        streifen(a, [(x, 0.75), (x + 0.018, 0.865)], 0.04, "vorn", -0.0028, "rot", -1, True)


AUTO = oreilly(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.045, GRILL, 0.015), oeffnung("vorn", 1.4, 2.7, 0.03, NEBEN, 0.008), oeffnung("vorn", 1.4, 2.7, 0.06, MAUL, 0.015), oeffnung("vorn", 1.2, 2.7, 0.04, AUSSEN, 0.015),
                         oeffnung("vorn", 1.2, 2.7, 0.016, LAMPE, 0.012, "schwarzglanz")])
