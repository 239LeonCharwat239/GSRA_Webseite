# NASCAR Next Gen Ford Mustang Dark Horse
# Gesicht aus den Bildern der Simulation: breiter sechseckiger Grill oben, je drei schräge Lichtstäbe, flaches breites Maul
# darunter, drei senkrechte Balken je Rückleuchte.
from nascar import nextgen, oeffnung, streifen, waben

GRILL = [(-0.52, 0.575), (0.52, 0.575), (0.58, 0.51), (0.5, 0.4), (-0.5, 0.4), (-0.58, 0.51)]
MAUL = [(-0.6, 0.33), (0.6, 0.33), (0.66, 0.18), (-0.66, 0.18)]
LAMPE = [(0.6, 0.585), (0.76, 0.625), (0.89, 0.65), (0.9, 0.57), (0.78, 0.52), (0.62, 0.49)]


def gesicht(a):
    waben(a, GRILL, 0.055, 1, 0.034)
    waben(a, MAUL, 0.06, 1, 0.03)
    for k in range(3):
        x = 0.645 + k * 0.08
        streifen(a, [(x, 0.52 + k * 0.014), (x + 0.03, 0.59 + k * 0.014)], 0.022, "vorn", 0.008, "led", 1, True)
    for k in range(3):
        x = 0.5 + k * 0.11
        streifen(a, [(x, 0.77), (x + 0.02, 0.89)], 0.045, "vorn", -0.0028, "rot", -1, True)


AUTO = nextgen(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.07, GRILL, 0.015), oeffnung("vorn", 1.4, 2.7, 0.08, MAUL, 0.02), oeffnung("vorn", 1.3, 2.7, 0.02, LAMPE, 0.01, "schwarzglanz"),
                         oeffnung("vorn", 1.3, 2.7, 0.05, [(0.76, 0.43), (0.88, 0.46), (0.89, 0.24), (0.76, 0.2)], 0.015)])
