# Hyundai Elantra N TCR
# Limousine, 4,71 m. Form aus den Bildern der Simulation: dreieckig zulaufender dunkler Grill bis unter die Leuchten, scharfe
# Kanten in den Türen, Auslässe in der Haube, durchgehende Rückleuchte, helle Räder.
from tourenwagen import TEILE, heckteile, oeffnung, rennteile, streifen, tourenwagen, waben

GRILL = [(-0.52, 0.6), (0.52, 0.6), (0.66, 0.52), (0.6, 0.26), (0.5, 0.21), (-0.5, 0.21), (-0.6, 0.26), (-0.66, 0.52)]
LAMPE = [(0.5, 0.625), (0.7, 0.67), (0.86, 0.71), (0.86, 0.655), (0.76, 0.6), (0.6, 0.575)]


def anbauteile(a):
    rennteile(a, {**TEILE, "fluegel": (-1.98, 1.26, 0.25, 0.84, (-1.98, 1.03), 0.5, 0.13)})
    waben(a, GRILL, 0.05, 1, 0.036)
    streifen(a, [(-0.58, 0.31), (0.58, 0.31)], 0.014, "vorn", 0.03, "schwarzglanz", 1)
    streifen(a, [(0.54, 0.61), (0.7, 0.64), (0.85, 0.682)], 0.014, "vorn", 0.01, "led", 1, True)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    streifen(a, [(-0.8, 0.9), (0.0, 0.905), (0.8, 0.9)], 0.014, "vorn", 0.005, "rot", -1)
    streifen(a, [(0.8, 0.9), (0.62, 0.79)], 0.016, "vorn", 0.005, "rot", -1, True)
    heckteile(a, 0.66, 0.8, (0.56, 1.0, 0.725), [(0.57, 0.31, 0.05), (-0.57, 0.31, 0.05)], 0.47)
    for s in (1, -1):
        streifen(a, [(s * 0.66, 0.5), (s * 0.8, 0.57)], 0.05, "vorn", -0.001, "schwarz", -1)


AUTO = tourenwagen([
    oeffnung("vorn", 1.4, 2.7, 0.07, GRILL, 0.02),
    oeffnung("vorn", 1.3, 2.7, 0.022, LAMPE, 0.01),
    oeffnung("vorn", 1.3, 2.7, 0.05, [(0.73, 0.46), (0.86, 0.5), (0.86, 0.26), (0.78, 0.24)], 0.015),
    oeffnung("oben", 0.6, 1.2, 0.035, [[(0.3, 1.4), (0.56, 1.36), (0.55, 1.27), (0.32, 1.3)]], 0.015),
    oeffnung("vorn", -2.7, -1.7, 0.012, [(-0.83, 0.925), (0.83, 0.925), (0.83, 0.87), (0.68, 0.77), (0.58, 0.77), (0.7, 0.88), (-0.7, 0.88), (-0.58, 0.77), (-0.68, 0.77), (-0.83, 0.87)], 0.01, "rotglas"),
    oeffnung("vorn", -2.7, -1.8, 0.02, [(-0.26, 0.7), (0.26, 0.7), (0.23, 0.58), (-0.23, 0.58)], 0.02, "mulde", "mulde"),
    oeffnung("vorn", -2.7, -1.7, 0.02, [(-0.72, 0.42), (0.72, 0.42), (0.76, 0.24), (-0.76, 0.24)], 0.03, "karbon"),
], anbauteile, masse={"vorn": (0.835, 1.36, 0.325, 0.255), "hinten": (0.835, -1.36, 0.325, 0.255), "halb": 2.37, "felge": 8},
    abbild={"laengs": [(-9, -9.09), (-2.3, -2.39), (-1.75, -1.775), (-0.9, -0.925), (0.0, 0.0), (0.9, 0.93), (1.75, 1.78), (2.24, 2.3), (9, 9.06)]})
