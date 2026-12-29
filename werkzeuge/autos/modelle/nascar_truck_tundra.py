# NASCAR Truck Series Toyota Tundra TRD Pro
# Gesicht aus den Bildern der Simulation: sehr großer trapezförmiger Wabengrill bis tief in die Stoßstange, schmaler Lichtstab
# darin, Querbalken unten, gestufte schmale Leuchten, dunkle Blöcke darunter.
from nascar_stahl import oeffnung, streifen, truck, waben

GRILL = [(-0.5, 0.775), (0.5, 0.775), (0.6, 0.655), (0.57, 0.36), (0.46, 0.215), (-0.46, 0.215), (-0.57, 0.36), (-0.6, 0.655)]
LAMPE = [(0.63, 0.765), (0.86, 0.745), (0.875, 0.665), (0.79, 0.655), (0.66, 0.67)]


def gesicht(a):
    waben(a, [(-0.5, 0.775), (0.5, 0.775), (0.6, 0.655), (0.58, 0.44), (-0.58, 0.44), (-0.6, 0.655)], 0.04, 1, 0.052, 0.004)
    waben(a, [(-0.56, 0.35), (0.56, 0.35), (0.46, 0.215), (-0.46, 0.215)], 0.045, 1, 0.026)
    streifen(a, [(-0.57, 0.395), (0.57, 0.395)], 0.07, "vorn", 0.014, "schwarzglanz", 1)
    streifen(a, [(-0.3, 0.7), (0.3, 0.7)], 0.075, "vorn", 0.018, "schwarzglanz", 1)
    streifen(a, [(-0.2, 0.63), (0.2, 0.63)], 0.015, "vorn", 0.026, "led", 1)
    streifen(a, [(0.5, 0.762), (0.59, 0.655), (0.56, 0.365), (0.462, 0.228)], 0.03, "vorn", 0.004, "schwarzglanz", 1, True)
    for k in range(3):
        x = 0.69 + k * 0.065
        streifen(a, [(x, 0.738 - k * 0.005), (x + 0.035, 0.736 - k * 0.005), (x + 0.035, 0.69 - k * 0.003)], 0.013, "vorn", 0.004, "led", 1, True)


AUTO = truck(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.06, GRILL, 0.02), oeffnung("vorn", 1.2, 2.7, 0.012, LAMPE, 0.01, "schwarzglanz"),
                       oeffnung("vorn", 1.2, 2.7, 0.02, [(0.72, 0.64), (0.86, 0.64), (0.85, 0.5), (0.74, 0.5)], 0.012)])
