# Ferrari 296 GT3
# Radstand 2660 mm, Breite 2050 mm, Spur 1726/1710 mm; Seitenlinien aus originale.py (daran hängt auch der 296 Challenge). Aus Foto
# (Bilder der Simulation von vorn, hinten und der Seite): Haube und Bug höher als beim Vorgänger dieser Datei, dunkle Dreiecks-
# Leuchten mit breitem weißem Keil innen, Stoßstange in Wagenfarbe mit breitem Maul und Lampen in den Seitenöffnungen, zwei
# Zusatzlampen auf der Nase, feine Schlitze in den Kotflügeln, ganzes Heck ab dem Rad schwarz mit tiefer Mulde und roter Lichtkante.
import copy

from bausteine import antennen, heckfluegel_gt, kaefig, oeffnung, schweller, streifen, unterboden, waben, wischer
from formen import auspuff, kreis, lamellen, spiegel
from originale import ORIGINALE

LAMPE = [(0.43, 0.53), (0.6, 0.622), (0.87, 0.735), (0.905, 0.68), (0.845, 0.585), (0.64, 0.515), (0.47, 0.5)]
MULDE = [(-0.86, 0.805), (0.86, 0.805), (0.925, 0.7), (0.86, 0.54), (0.7, 0.45), (-0.7, 0.45), (-0.86, 0.54), (-0.925, 0.7)]


def anbauteile(a):
    a.ablage([(-0.66, 0.955), (-0.4, 1.06), (0.0, 1.09), (0.4, 1.06), (0.66, 0.955)], 0.86, 0.755)
    a.splitter(0.99, 1.76, 0.056, 0.074, 0.065, 0.2)
    # aufgebogene Kante der Lippe
    vorn = [(x, a.haut_y(x, 0.2) + 0.055) for x in (0.0, 0.15, 0.3, 0.45, 0.6, 0.75)]
    a.flaeche([[(x, y, 0.07), (x, y + 0.012, 0.098)] for x, y in [(-x, y) for x, y in vorn[:0:-1]] + vorn], "karbon")
    # drei Leitflächen je Ecke, dahinter die senkrechte Platte vor dem Rad
    for von, bis, breit in (((2.05, 0.25), (1.7, 0.34), 0.085), ((2.03, 0.38), (1.71, 0.47), 0.08), ((1.98, 0.5), (1.7, 0.57), 0.055)):
        a.leitblech(von, bis, breit)
    a.platte([(1.78, 0.12), (1.69, 0.12), (1.69, 0.56), (1.73, 0.56)], "seite", 0.99, 1.0, "karbon", 0.0, True)
    schweller(a, 1.005, 0.84, -0.96, 0.06, 0.078, 0.13)
    # Maul mit Gitter, runde Lampengruppe in den Seitenöffnungen
    waben(a, [(-0.5, 0.36), (0.5, 0.36), (0.58, 0.18), (-0.58, 0.18)], 0.06, 1, 0.044)
    for x in (0.0, 0.3, -0.3):
        y = a.haut_y(x, 0.27)
        a.platte([(y - 0.02, 0.17), (y - 0.08, 0.17), (y - 0.08, 0.37), (y - 0.03, 0.37)], "seite", x - 0.006, x + 0.006, "karbon")
    a.auflegen(kreis(0.765, 0.285, 0.062, 18), "vorn", 0.035, "schwarzglanz", 1, 0.004, True, 0.05)
    for dx, dz in ((-0.026, 0.026), (0.026, 0.026), (-0.026, -0.026), (0.026, -0.026)):
        a.auflegen(kreis(0.765 + dx, 0.285 + dz, 0.0225, 10), "vorn", 0.03, "reflektor", 1, 0.004, True, 0.05)
        a.auflegen(kreis(0.765 + dx, 0.285 + dz, 0.015, 8), "vorn", 0.027, "led", 1, 0.004, True, 0.05)
    # Zusatzlampen auf der Nase
    y = a.haut_y(0.175, 0.44)
    a.kissen((0.175, y - 0.012, 0.448), (0.05, 0.05, 0.047), "schwarz", True)
    for dx, dz in ((-0.021, 0.018), (0.021, 0.018), (0.0, -0.018)):
        a.rohr([(0.175 + dx, y, 0.448 + dz), (0.175 + dx, y + 0.041, 0.448 + dz)], 0.0165, "led", 10, True)
    # Scheinwerfer: breiter weißer Keil innen, zwei Linsen, dunkles Wabenfeld außen
    a.auflegen([(0.47, 0.532), (0.6, 0.6), (0.755, 0.665), (0.745, 0.64), (0.62, 0.575), (0.53, 0.518)], "vorn", 0.01, "led", 1, 0.004, True, 0.03)
    for x, z in ((0.69, 0.575), (0.765, 0.605)):
        a.auflegen(kreis(x, z, 0.027, 14, 0.8), "vorn", 0.02, "metall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(x, z, 0.014, 10, 0.8), "vorn", 0.016, "led", 1, 0.004, True, 0.05)
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in ((0.79, 0.68), (0.865, 0.712), (0.89, 0.675), (0.835, 0.6), (0.8, 0.6))][::s], 0.02, 1, 0.022)
    a.auflegen(LAMPE, "vorn", 0.004, "glas", 1, 0.004, True, 0.05)
    kaefig(a, 1.0, -0.36, -0.95)
    for x, y in ((0.33, 2.03), (0.6, 1.12)):
        a.niete(x, y, 0.016, "dunkelmetall")
    wischer(a, [(0.05, 1.03), (0.03, 0.76), (0.0, 0.46)])
    antennen(a, -0.5, -0.05)
    spiegel(a, 0.985, 0.62, 0.905, (0.85, 0.62, 0.78), (0.1, 0.062, 0.05))
    # Motorraum
    lamellen(a, 0.2, 0.42, -1.12, -1.3, 4, 0.02)
    a.rohr([(0.34, -1.12, 0.93), (0.3, -1.5, 0.9), (0.25, -1.9, 0.88)], 0.014, "dunkelmetall", 8, True)
    # Heck: rote Lichtkante um die Mulde, zwei Leuchtbalken, Mittelteil, Gitter, Endrohre
    streifen(a, [(0.8, 0.822), (0.86, 0.82), (0.905, 0.78), (0.945, 0.7), (0.88, 0.53), (0.71, 0.435)], 0.013, "vorn", -0.002, "rot", -1, True, 0.025)
    a.auflegen([(0.56, 0.787), (0.845, 0.785), (0.855, 0.769), (0.565, 0.77)], "vorn", 0.035, "rot", -1)
    a.auflegen([(0.57, 0.754), (0.865, 0.752), (0.872, 0.738), (0.575, 0.739)], "vorn", 0.035, "rot", -1)
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in ((0.2, 0.71), (0.86, 0.71), (0.82, 0.55), (0.68, 0.47), (0.2, 0.47))][::s], 0.045, -1, 0.04, 0.0026, "dunkelmetall")
    y = a.haut_y(0.1, 0.65, -1)
    a.platte([(-0.19, 0.82), (0.19, 0.82), (0.15, 0.66), (0.15, 0.44), (-0.15, 0.44), (-0.15, 0.66)], "vorn", y - 0.006, y + 0.06, "schwarz", 0.012)
    a.kasten(-0.045, 0.045, y - 0.012, y, 0.57, 0.66, "schwarzglanz", 0.004)
    a.kasten(-0.035, 0.035, y - 0.016, y - 0.008, 0.58, 0.65, "rot", 0.004)
    auspuff(a, 0.3, a.haut_y(0.3, 0.62, -1) - 0.02, 0.62, 0.058)
    a.rohr([(0.3, a.haut_y(0.3, 0.62, -1) + 0.05, 0.62), (0.3, a.haut_y(0.3, 0.62, -1) + 0.02, 0.62)], 0.08, "schwarzglanz", 20, True)
    unterboden(a, -1.7, -2.3, 0.84, 0.33, (0.2, 0.5))
    # Platte zwischen Diffusor und Schürze
    a.kasten(-0.42, 0.42, a.haut_y(0.2, 0.4, -1) - 0.012, a.haut_y(0.2, 0.4, -1) + 0.03, 0.355, 0.425, "karbon", 0.008)
    heckfluegel_gt(a, -1.95, 1.2, 0.36, 0.93, (-1.72, 0.92), 0.36, 0.13, (0.15, 0.085, 0.06), 0.15)


AUTO = copy.deepcopy(ORIGINALE["ferrari-296-gt3"])
# Bug höher und stumpfer: an der Vorderkante 5 cm, zum Rad hin auslaufend
HOCH = lambda y: 0.05 * max(0.0, min(1.0, (y - 1.28) / 0.9))
for k in ("schulter", "kamm", "guertel", "dach"):
    AUTO["linien"][k] = [(y, x, z + HOCH(y)) for y, x, z in AUTO["linien"][k]]
AUTO["linien"]["mitte"] = [(y, z + HOCH(y)) for y, z in AUTO["linien"]["mitte"]]
alt = AUTO["oeffnungen"]
AUTO["oeffnungen"] = [alt[0], *alt[8:14], alt[14], alt[15],
    # Kinn schwarz, Maul, Seitenöffnungen
    oeffnung("vorn", 1.7, 2.6, 0.003, [(-0.95, 0.165), (0.95, 0.165), (0.95, 0.05), (-0.95, 0.05)], 0.01, "karbon"),
    oeffnung("vorn", 1.85, 2.6, 0.14, [(-0.51, 0.37), (0.51, 0.37), (0.595, 0.17), (-0.595, 0.17)], 0.025),
    oeffnung("vorn", 1.7, 2.6, 0.09, [(0.645, 0.375), (0.865, 0.4), (0.9, 0.2), (0.7, 0.175)], 0.025),
    # Haube: Auslass vorn tief, nach hinten als Rampe in Wagenfarbe auslaufend, zwei kleine Einlässe
    {"keil": ([(-0.39, 1.8), (0.39, 1.8), (0.34, 1.4), (-0.34, 1.4)], [(1.81, 1.3), (1.79, 0.62), (1.42, 0.745), (1.36, 1.3)], 0.04)},
    oeffnung("oben", 0.3, 1.2, 0.17, [(-0.35, 1.775), (0.35, 1.775), (0.335, 1.67), (-0.335, 1.67)], 0.02),
    oeffnung("oben", 0.3, 1.2, 0.03, [(0.42, 1.36), (0.5, 1.345), (0.495, 1.26), (0.425, 1.27)], 0.02),
    # feine Schlitze über dem Rad
    oeffnung("oben", 0.6, 1.2, 0.022, [[(0.735, y), (0.9, y - 0.012), (0.9, y - 0.03), (0.735, y - 0.018)] for y in [1.6 - 0.048 * i for i in range(12)]], 0.004),
    {"umrisse": [(LAMPE, "vorn", 1.4, 2.7)], "tiefe": 0.032, "r": 0.018, "boden": "schwarz", "wand": "schwarz"},
    # Heck ab dem Rad schwarz, tiefe Mulde
    oeffnung("seite", 0.55, 1.3, 0.003, [(-1.6, 0.02), (-1.6, 0.8), (-1.72, 0.855), (-2.6, 0.9), (-2.6, 0.02)], 0.02, "karbon", "karbon"),
    oeffnung("vorn", -2.7, -1.95, 0.004, [(-1.1, 0.96), (1.1, 0.96), (1.1, 0.1), (-1.1, 0.1)], 0.01, "karbon", "karbon"),
    oeffnung("vorn", -2.7, -1.85, 0.065, MULDE, 0.03, "schwarz", "karbon"),
    oeffnung("vorn", -2.7, -1.85, 0.05, [(-0.88, 0.36), (0.88, 0.36), (0.92, 0.2), (-0.92, 0.2)], 0.02),
]
AUTO["anbauteile"] = anbauteile
AUTO["masse"]["lichter"] = [(-0.65, -2.2, 0.77), (0.65, -2.2, 0.77)]
