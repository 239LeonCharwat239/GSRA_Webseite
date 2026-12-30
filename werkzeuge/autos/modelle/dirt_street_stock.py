# Dirt Street Stock
# Radstand rund 2,74 m, Länge rund 5,0 m (eigenes Wissen): amerikanische Limousine aus glatten Blechen, offene Fenster,
# breites Kühlerband mit runden Leuchten, Lippe unter der Front, Luftfilter auf der Haube, Stahlräder.
from bausteine import linsen, oeffnung, streifen, waben
from dirt import street

GRILL = [(-0.44, 0.565), (0.44, 0.565), (0.44, 0.455), (-0.44, 0.455)]
LAMPE = [(0.47, 0.565), (0.77, 0.55), (0.79, 0.47), (0.47, 0.455)]


def gesicht(a):
    waben(a, GRILL, 0.025, 1, 0.026)
    streifen(a, [(-0.43, 0.51), (0.43, 0.51)], 0.014, "vorn", 0.008, "metall", 1)
    linsen(a, [(0.56, 0.51), (0.69, 0.51)], 0.038, 0.95, 0.012, "led")
    # Lippe unter der Front
    a.platte([(-0.8, 2.47), (0.8, 2.47), (0.9, 2.32), (0.94, 1.85), (-0.94, 1.85), (-0.9, 2.32)], "oben", 0.1, 0.165, "k-blau", 0.01)
    streifen(a, [(0.36, 0.84), (0.76, 0.835)], 0.08, "vorn", 0.0, "rot", -1, True)


AUTO = street(gesicht, [oeffnung("vorn", 1.6, 2.8, 0.04, GRILL, 0.012), oeffnung("vorn", 1.6, 2.8, 0.03, LAMPE, 0.012), oeffnung("vorn", -2.9, -2.1, 0.01, [(0.32, 0.9), (0.8, 0.895), (0.8, 0.775), (0.32, 0.78)], 0.01, "schwarz")])
