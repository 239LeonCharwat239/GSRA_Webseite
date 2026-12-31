# BMW M8 GTE
# 4980 × 2224 (mit Spiegeln) × 1212 mm, Radstand 2880 mm (Wikipedia: BMW M8 GTE). Flache lange Kabine, breite niedrige Nieren in
# einem Rahmen, darunter ein großes Maul, lange schmale Leuchten, L-förmige Rückleuchten.
from bausteine import linsen, oeffnung, rennserie, rennteile, streifen, waben
from modelle.bmw_m4_gt3 import AUTO as GT3, TEILE as GT3_TEILE

NIERE = [(0.018, 0.615), (0.2, 0.63), (0.4, 0.612), (0.475, 0.555), (0.41, 0.468), (0.06, 0.45), (0.018, 0.475)]
LAMPE = [(0.52, 0.6), (0.66, 0.665), (0.86, 0.725), (0.955, 0.72), (0.935, 0.64), (0.8, 0.585), (0.6, 0.552)]
MAUL = [(-0.52, 0.405), (0.52, 0.405), (0.6, 0.19), (-0.6, 0.19)]
SEITE = [(0.68, 0.45), (0.86, 0.47), (0.94, 0.4), (0.92, 0.2), (0.7, 0.2)]
TEILE = {**GT3_TEILE, "splitter_vor": 0.09, "canards": [((2.18, 0.28), (1.92, 0.4), 0.06)], "diffusor": (-1.75, -2.45, 0.78, 0.36, (0.2, 0.48)), "fluegel": (-2.14, 1.27, 0.37, 0.95, (-1.92, 0.95), 0.42, 0.18, (0.15, 0.1, 0.075))}


def anbauteile(a):
    rennteile(a, TEILE)
    for k in range(9):  # senkrechte Stäbe in den Nieren
        x = 0.05 + k * 0.045
        y = a.haut_y(x, 0.54)
        a.platte([(y - 0.012, 0.468), (y - 0.04, 0.468), (y - 0.04, 0.612 - k * 0.002), (y - 0.012, 0.612 - k * 0.002)], "seite", x - 0.006, x + 0.006, "schwarzglanz", 0.0, True)
    waben(a, MAUL, 0.05, 1, 0.036)
    waben(a, SEITE, 0.06, 1, 0.036)
    waben(a, [(-x, z) for x, z in SEITE[::-1]], 0.06, 1, 0.036)
    streifen(a, [(0.6, 0.572), (0.68, 0.585), (0.72, 0.655)], 0.012, "vorn", 0.014, "led", 1, True)
    streifen(a, [(0.76, 0.605), (0.88, 0.632), (0.93, 0.695)], 0.012, "vorn", 0.014, "led", 1, True)
    linsen(a, [(0.655, 0.622), (0.825, 0.665)], 0.022)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.3, 2.12), (0.66, 1.05)):
        a.niete(x, y, 0.016, "dunkelmetall")
    a.rohr([(0.86, 0.95, 0.19), (0.95, 0.9, 0.185), (1.005, 0.84, 0.18)], 0.047, "metall", 18, True, 1.3)
    a.rohr([(0.87, 0.945, 0.19), (0.95, 0.9, 0.185), (1.007, 0.838, 0.18)], 0.039, "schwarz", 18, True, 1.3)
    streifen(a, [(0.44, 0.812), (0.7, 0.824), (0.9, 0.808), (0.915, 0.7)], 0.014, "vorn", 0.008, "rot", -1, True)
    a.kasten(-0.03, 0.03, -2.47, -2.43, 0.36, 0.42, "rot", 0.004)


AUTO = rennserie(GT3, (2, 3, 4, 5, 9, 16, 17, 21, 22, 23), [
    oeffnung("vorn", -2.8, -1.7, 0.045, [(0.8, 0.66), (0.865, 0.66), (0.875, 0.56), (0.81, 0.55)], 0.02),
    oeffnung("vorn", 1.9, 2.7, 0.06, NIERE, 0.03, "schwarz", "schwarzglanz"), oeffnung("vorn", 1.7, 2.7, 0.12, MAUL, 0.03), oeffnung("vorn", 1.5, 2.7, 0.09, SEITE, 0.03), oeffnung("vorn", 1.3, 2.8, 0.03, LAMPE, 0.015),
    oeffnung("vorn", -2.8, -1.7, 0.014, [(0.41, 0.845), (0.7, 0.858), (0.95, 0.838), (0.95, 0.67), (0.87, 0.665), (0.84, 0.76), (0.44, 0.772)], 0.015, "rotglas"),
], {"laengs": [(-9, -9.02), (-1.447, -1.43), (-0.5, -0.5), (0.5, 0.5), (1.47, 1.45), (9, 8.98)], "hoch": [(-9, -9), (0.72, 0.72), (0.95, 0.91), (1.3, 1.215), (9, 8.915)]},
    {"vorn": (0.85, 1.45, 0.34, 0.31), "hinten": (0.845, -1.43, 0.355, 0.32), "halb": 2.47, "felge": 3}, anbauteile=anbauteile)
