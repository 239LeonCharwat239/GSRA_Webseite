# Ford Fiesta RS WRC (Rallycross)
# Schrägheck, 3963 × 1820 mm, Radstand 2480 mm (Wikipedia). Schmales Band über dem großen Trapezmaul, weit nach hinten gezogene
# Leuchten, kantige Kotflügelverbreiterungen, großer Dachflügel, blaue Felgen in den Bildern der Simulation.
from modelle.renault_clio_cup import FENSTER, FORM, RAND
from rallye import HOCH, dachhutze, doppelfluegel, rallyeteile, schmutzfaenger, waben
from tourenwagen import oeffnung, streifen, tourenwagen

GRILL = [(-0.42, 0.665), (0.42, 0.665), (0.46, 0.615), (-0.46, 0.615)]
MAUL = [(-0.4, 0.525), (0.4, 0.525), (0.6, 0.225), (-0.6, 0.225)]
LAMPE = [(0.5, 0.6), (0.6, 0.68), (0.76, 0.775), (0.87, 0.805), (0.885, 0.74), (0.82, 0.64), (0.68, 0.575)]
SEITE = [(0.67, 0.46), (0.88, 0.5), (0.9, 0.32), (0.76, 0.25)]


def anbauteile(a):
    rallyeteile(a, kaefig=(0.95, -0.35, -1.45))
    waben(a, GRILL, 0.03, 1, 0.022)
    waben(a, MAUL, 0.07, 1, 0.034)
    for z, x in ((0.43, 0.47), (0.33, 0.53)):
        streifen(a, [(-x, z), (x, z)], 0.022, "vorn", 0.02, "schwarzglanz", 1)
    streifen(a, [(0.56, 0.62), (0.66, 0.7), (0.8, 0.775)], 0.014, "vorn", 0.01, "led", 1, True)
    for x, z in ((0.67, 0.635), (0.79, 0.71)):
        a.auflegen([(x - 0.035, z - 0.028), (x + 0.035, z - 0.01), (x + 0.03, z + 0.026), (x - 0.03, z + 0.01)], "vorn", 0.012, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    dachhutze(a, 0.02, 0.17, 0.08)
    schmutzfaenger(a)
    z = a.haut_z(0.0, -1.6)
    doppelfluegel(a, -1.72, z + 0.05, 0.62, 0.27, [(0.36, -1.62, z)], platte=(0.2, 0.13), abstand=0.14)
    streifen(a, [(0.76, 1.12), (0.82, 0.97), (0.8, 0.84)], 0.03, "vorn", 0.004, "rot", -1, True)


AUTO = tourenwagen([
    oeffnung("vorn", 1.4, 2.7, 0.04, GRILL, 0.012), oeffnung("vorn", 1.4, 2.7, 0.09, MAUL, 0.02), oeffnung("vorn", 1.2, 2.7, 0.025, LAMPE, 0.012), oeffnung("vorn", 1.3, 2.7, 0.05, SEITE, 0.02),
    oeffnung("oben", 0.5, 1.3, 0.04, [(0.16, 1.56), (0.42, 1.52), (0.44, 1.3), (0.18, 1.33)], 0.02),
    oeffnung("vorn", -2.7, -1.5, 0.012, [(0.7, 1.16), (0.8, 1.13), (0.88, 0.95), (0.86, 0.8), (0.72, 0.8)], 0.02, "rotglas"),
    oeffnung("vorn", -2.7, -1.8, 0.02, [(-0.27, 0.74), (0.27, 0.74), (0.24, 0.62), (-0.24, 0.62)], 0.02, "mulde", "mulde"),
    oeffnung("vorn", -2.7, -1.7, 0.03, [(-0.68, 0.44), (0.68, 0.44), (0.74, 0.26), (-0.74, 0.26)], 0.03, "karbon"),
], anbauteile, FORM, {"vorn": (0.79, 1.24, 0.325, 0.23), "hinten": (0.79, -1.24, 0.325, 0.23), "halb": 1.99, "felge": 4}, FENSTER, RAND, (-1.62, -2.06, 0.5, 0.46), (-0.2, -0.95),
    {"laengs": [(-9, -8.72), (-2.3, -1.94), (-1.75, -1.655), (-0.9, -0.805), (0.9, 0.81), (1.75, 1.66), (2.24, 1.99), (9, 8.75)], "hoch": [(-9, -9 + HOCH), (9, 9 + HOCH)], "breit": (0.7, 0.86)})
