# NASCAR Next Gen Toyota Camry XSE
# Gesicht aus den Bildern der Simulation: glatte Nase mit schmalem Schlitz, hakenförmige Leuchten, darunter großes
# trapezförmiges Maul bis an die Seiten.
from nascar import nextgen, oeffnung, streifen, waben

MAUL = [(-0.6, 0.41), (0.6, 0.41), (0.72, 0.3), (0.68, 0.17), (-0.68, 0.17), (-0.72, 0.3)]
SCHLITZ = [(-0.46, 0.5), (0.46, 0.5), (0.5, 0.465), (-0.5, 0.465)]
LAMPE = [(0.5, 0.585), (0.7, 0.62), (0.89, 0.655), (0.9, 0.6), (0.89, 0.49), (0.83, 0.48), (0.82, 0.57), (0.68, 0.56), (0.52, 0.54)]


def gesicht(a):
    waben(a, MAUL, 0.06, 1, 0.032)
    streifen(a, [(-0.62, 0.33), (0.62, 0.33)], 0.016, "vorn", 0.03, "schwarzglanz", 1)
    streifen(a, [(0.54, 0.565), (0.7, 0.59), (0.855, 0.622), (0.862, 0.5)], 0.016, "vorn", 0.008, "led", 1, True)
    streifen(a, [(-0.82, 0.86), (0.82, 0.86)], 0.022, "vorn", -0.001, "schwarzglanz", -1)
    streifen(a, [(0.44, 0.86), (0.82, 0.86), (0.8, 0.77), (0.6, 0.77)], 0.02, "vorn", -0.0035, "rot", -1, True)


AUTO = nextgen(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.08, MAUL, 0.02), oeffnung("vorn", 1.4, 2.7, 0.04, SCHLITZ, 0.01), oeffnung("vorn", 1.3, 2.7, 0.02, LAMPE, 0.01, "schwarzglanz")])
