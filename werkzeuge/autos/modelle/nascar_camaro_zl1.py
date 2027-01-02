# NASCAR Next Gen Chevrolet Camaro ZL1 (auch die Fassung 2026)
# Gesicht aus den Bildern der Simulation: schmaler schwarzer Schlitz zwischen flachen Leuchten, darunter großes Maul mit
# waagerechten Streben, senkrechte Kiemen außen.
from nascar import nextgen, oeffnung, streifen, waben

SCHLITZ = [(-0.5, 0.56), (0.5, 0.56), (0.52, 0.51), (0.4, 0.485), (-0.4, 0.485), (-0.52, 0.51)]
MAUL = [(-0.5, 0.45), (0.5, 0.45), (0.62, 0.36), (0.56, 0.18), (-0.56, 0.18), (-0.62, 0.36)]
LAMPE = [(0.54, 0.575), (0.7, 0.61), (0.88, 0.64), (0.89, 0.585), (0.74, 0.545), (0.56, 0.515)]


def gesicht(a):
    waben(a, MAUL, 0.06, 1, 0.03)
    for z in (0.39, 0.32, 0.25):
        streifen(a, [(-0.55, z), (0.55, z)], 0.012, "vorn", 0.03, "schwarzglanz", 1)
    streifen(a, [(0.57, 0.545), (0.72, 0.575), (0.875, 0.61)], 0.016, "vorn", 0.008, "led", 1, True)
    for x in (0.52, 0.66):
        streifen(a, [(x, 0.87), (x + 0.1, 0.868), (x + 0.1, 0.8), (x, 0.8), (x, 0.87)], 0.016, "vorn", -0.0028, "rot", -1, True)


AUTO = nextgen(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.05, SCHLITZ, 0.012), oeffnung("vorn", 1.4, 2.7, 0.08, MAUL, 0.02), oeffnung("vorn", 1.3, 2.7, 0.02, LAMPE, 0.01, "schwarzglanz"),
                         oeffnung("vorn", 1.3, 2.7, 0.06, [(0.74, 0.46), (0.86, 0.49), (0.88, 0.24), (0.72, 0.2)], 0.015)])
