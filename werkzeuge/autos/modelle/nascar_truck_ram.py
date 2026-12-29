# NASCAR Truck Series Ram
# Gesicht aus den Bildern der Simulation: flacher breiter Grill mit feinem Gitter, der unten schmaler wird, schmale waagerechte
# Leuchten mit zwei Lichtstäben, unteres Maul mit feinem Gitter, kleine Zusatzleuchten.
from nascar_stahl import oeffnung, streifen, truck, waben

GRILL = [(-0.61, 0.765), (0.61, 0.765), (0.63, 0.6), (0.53, 0.565), (0.46, 0.5), (-0.46, 0.5), (-0.53, 0.565), (-0.63, 0.6)]
MAUL = [(-0.58, 0.375), (0.58, 0.375), (0.63, 0.29), (0.52, 0.205), (-0.52, 0.205), (-0.63, 0.29)]
LAMPE = [(0.655, 0.765), (0.86, 0.748), (0.878, 0.66), (0.67, 0.655)]


def gesicht(a):
    waben(a, GRILL, 0.022, 1, 0.022)
    waben(a, MAUL, 0.035, 1, 0.022)
    streifen(a, [(-0.36, 0.29), (0.36, 0.29)], 0.05, "vorn", 0.02, "schwarz", 1)
    streifen(a, [(-0.46, 0.485), (0.46, 0.485)], 0.012, "vorn", -0.002, "schwarzglanz", 1)
    streifen(a, [(0.68, 0.737), (0.852, 0.725)], 0.016, "vorn", 0.004, "led", 1, True)
    streifen(a, [(0.69, 0.685), (0.86, 0.684)], 0.016, "vorn", 0.004, "led", 1, True)
    streifen(a, [(0.725, 0.395), (0.815, 0.397)], 0.028, "vorn", 0.004, "reflektor", 1, True)


AUTO = truck(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.035, GRILL, 0.015), oeffnung("vorn", 1.4, 2.7, 0.05, MAUL, 0.02), oeffnung("vorn", 1.2, 2.7, 0.012, LAMPE, 0.01, "schwarzglanz"),
                       oeffnung("vorn", 1.2, 2.7, 0.015, [(0.7, 0.43), (0.84, 0.43), (0.83, 0.365), (0.71, 0.365)], 0.012, "schwarzglanz")])
