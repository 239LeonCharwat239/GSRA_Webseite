# NASCAR Truck Series Ford F-150
# Gesicht aus den Bildern der Simulation: großer sechseckiger Grill mit dunklem Rahmen, eckige Leuchten mit Lichtklammer und
# orangem Streifen, schmales Maul, kleine Mulden außen.
from nascar_stahl import oeffnung, streifen, truck, waben

GRILL = [(-0.5, 0.765), (0.5, 0.765), (0.61, 0.62), (0.52, 0.45), (-0.52, 0.45), (-0.61, 0.62)]
MAUL = [(-0.52, 0.335), (0.52, 0.335), (0.54, 0.215), (-0.54, 0.215)]
LAMPE = [(0.58, 0.755), (0.77, 0.765), (0.86, 0.74), (0.87, 0.5), (0.77, 0.475), (0.58, 0.48), (0.655, 0.62)]


def gesicht(a):
    waben(a, GRILL, 0.045, 1, 0.034)
    waben(a, MAUL, 0.05, 1, 0.026)
    for z, x in ((0.7, 0.55), (0.62, 0.6), (0.54, 0.565)):
        streifen(a, [(-x, z), (x, z)], 0.02, "vorn", 0.022, "dunkelmetall", 1)
    streifen(a, [(0.5, 0.75), (0.595, 0.62), (0.51, 0.465)], 0.026, "vorn", 0.004, "schwarzglanz", 1, True)
    streifen(a, [(0.695, 0.63), (0.86, 0.625)], 0.016, "vorn", 0.004, "ledgelb", 1, True)
    streifen(a, [(0.85, 0.725), (0.7, 0.735), (0.69, 0.66)], 0.016, "vorn", 0.004, "led", 1, True)
    streifen(a, [(0.69, 0.595), (0.7, 0.51), (0.85, 0.515)], 0.016, "vorn", 0.004, "led", 1, True)


AUTO = truck(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.055, GRILL, 0.02), oeffnung("vorn", 1.4, 2.7, 0.06, MAUL, 0.015), oeffnung("vorn", 1.2, 2.7, 0.012, LAMPE, 0.015, "schwarzglanz"),
                       oeffnung("vorn", 1.2, 2.7, 0.03, [(0.67, 0.385), (0.84, 0.39), (0.85, 0.32), (0.69, 0.315)], 0.012)])
