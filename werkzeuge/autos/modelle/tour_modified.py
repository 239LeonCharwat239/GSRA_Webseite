# NASCAR Whelen Tour Modified und SK Modified (dieselbe Karosserie, sie unterscheiden sich nur in Motor und Gewicht)
# Radstand 107 Zoll = 2718 mm (eigenes Wissen, die Simulation nennt keine Maße). Alle Umrisse aus dem Seitenfoto der Simulation
# abgemessen, Breiten aus Foto: alle vier Räder stehen frei neben dem schmalen Aufbau, schaufelförmige Nase mit Rohrbügel, sehr
# niedriges Dach, das in zwei Seitenblechen bis zum Heck ausläuft, Leiterrohre zwischen den Rädern, klares Spoilerblech.
from bausteine import oeffnung, waben
from dirt import luftfilter, rohrbuegel, steinschutz
from nascar_gen4 import tankdeckel
from nascar_stahl import fensternetz, grundform, scheibe_vorn
from sprint import kruemmer

YV, V, H = 1.359, (0.885, 0.343, 0.34), (0.885, 0.35, 0.35)
SEITE = [(0.37, 0.7), (0.04, 0.965), (-0.13, 1.012), (-0.6, 1.035), (-0.93, 1.015), (-1.04, 0.935), (-0.99, 0.735), (0.1, 0.672)]
# Nase und Haube: (längs, halbe Breite, unten, oben)
BUG = [(2.3, 0.462, 0.1, 0.128), (2.2, 0.465, 0.1, 0.2), (2.09, 0.465, 0.105, 0.34), (1.99, 0.46, 0.11, 0.49), (1.87, 0.452, 0.12, 0.548), (YV, 0.43, 0.14, 0.655), (0.95, 0.43, 0.14, 0.698), (0.66, 0.52, 0.1, 0.7)]
L = {"schweller": [], "breit": [], "schulter": [], "guertel": [], "dach": [], "mitte": []}
for y, q, zu, zo in BUG:
    for name, p in (("schweller", (q * 0.98, zu)), ("breit", (q, zu + (zo - zu) * 0.5)), ("schulter", (q, zo - (zo - zu) * 0.06)), ("guertel", (q * 0.94, zo - 0.004)), ("dach", (q * 0.5, zo)), ("mitte", (zo + 0.002,))):
        L[name].append((y, *p))
L["schweller"] += [(0.56, 0.63, 0.068), (-0.96, 0.655, 0.068), (-1.35, 0.655, 0.13), (-1.8, 0.655, 0.21), (-2.34, 0.65, 0.235)]
L["breit"] += [(0.56, 0.655, 0.38), (0.2, 0.675, 0.4), (-1.359, 0.69, 0.48), (-2.34, 0.69, 0.55)]
L["schulter"] += [(0.56, 0.65, 0.63), (0.2, 0.672, 0.632), (-0.5, 0.682, 0.655), (-1.0, 0.685, 0.69), (-1.6, 0.685, 0.79), (-2.34, 0.685, 0.872)]
L["guertel"] += [(0.56, 0.63, 0.668), (0.2, 0.65, 0.655), (-0.5, 0.655, 0.677), (-1.0, 0.655, 0.712), (-1.6, 0.662, 0.812), (-2.34, 0.67, 0.882)]
L["dach"] += [(0.56, 0.6, 0.692), (0.42, 0.578, 0.775), (0.05, 0.525, 1.005), (-0.13, 0.512, 1.058), (-0.55, 0.508, 1.088), (-0.98, 0.52, 1.075), (-1.2, 0.54, 1.03), (-1.7, 0.595, 0.945), (-2.34, 0.655, 0.886)]
L["mitte"] += [(0.56, 0.71), (0.42, 0.798), (0.05, 1.04), (-0.13, 1.1), (-0.55, 1.13), (-0.98, 1.11), (-1.2, 1.052), (-1.7, 0.952), (-2.34, 0.89)]

GRILL = [(-0.36, 0.455), (0.36, 0.455), (0.385, 0.42), (0.34, 0.29), (-0.34, 0.29), (-0.385, 0.42)]


def rohr(a, punkte, r=0.019, stoff="k-rot", spiegeln=True):
    a.rohr(punkte, r, stoff, 10, spiegeln)


def teile(a):
    a.ablage([(-0.57, 0.46), (-0.38, 0.5), (0.0, 0.53), (0.38, 0.5), (0.57, 0.46)], 0.42, 0.655)
    # Käfig: Säulen neben den Scheiben, Dachrahmen, Bügel hinter dem Fahrer, Streben unter den Seitenblechen
    rohr(a, [(0.57, 0.44, 0.66), (0.53, 0.24, 0.83), (0.485, 0.02, 0.985), (0.46, -0.15, 1.035), (0.46, -0.7, 1.05), (0.47, -0.95, 1.03)], 0.018, "k-rot")
    rohr(a, [(0.47, -0.62, 1.045), (0.54, -0.64, 0.85), (0.6, -0.64, 0.5), (0.6, -0.64, 0.15)], 0.019, "k-rot")
    rohr(a, [(0.47, -0.82, 1.04), (0.55, -0.86, 0.85), (0.61, -0.88, 0.6)], 0.016, "k-rot")
    for z in (0.78, 0.92):
        rohr(a, [(0.565 - (z - 0.78) * 0.25, -0.64, z), (0.57 - (z - 0.78) * 0.25, -0.86, z)], 0.012, "k-rot")
    rohr(a, [(-0.47, -0.63, 1.045), (0.47, -0.63, 1.045)], 0.018, "k-rot", False)
    rohr(a, [(-0.57, -0.64, 0.72), (0.57, -0.64, 0.72)], 0.018, "k-rot", False)
    rohr(a, [(0.46, -0.65, 1.02), (-0.57, -0.66, 0.5)], 0.016, "k-rot", False)
    rohr(a, [(0.45, -0.95, 1.03), (0.47, -1.5, 0.9), (0.48, -1.95, 0.72)], 0.017, "k-rot")
    for z in (0.3, 0.45, 0.58):
        rohr(a, [(0.62, 0.45, z - 0.02), (0.635, -0.6, z)], 0.015, "k-rot")
    fensternetz(a, [(0.0, 0.7), (0.0, 0.935), (-0.13, 0.99), (-0.57, 1.01), (-0.59, 0.7)], 0.06)
    steinschutz(a, 0.27, (0.44, 0.735), (0.075, 0.985), 7)
    # Nase: Kühlergitter, Rohrbügel davor, Blech unter dem Heck
    waben(a, [(x * 0.96, z) for x, z in GRILL], 0.03, 1, 0.02, 0.002)
    for z in (0.375, 0.468):
        rohr(a, [(0.475, 1.8, z + 0.015), (0.49, 2.05, z + 0.005), (0.47, 2.24, z), (0.38, 2.31, z), (0.0, 2.33, z)], 0.0185)
    for x in (0.47, 0.24, 0.0):
        rohr(a, [(x, 2.26 if x > 0.4 else 2.325, 0.375), (x, 2.26 if x > 0.4 else 2.325, 0.468)], 0.014, spiegeln=x > 0)
    for x in (0.34,):
        for dx in (-0.02, 0.02):
            a.kugel((x + dx, 1.86, a.haut_z(x, 1.86) + 0.012), (0.016, 0.03, 0.012), "schwarz", schritte=(8, 6))
            a.kugel((-x - dx, 1.86, a.haut_z(x, 1.86) + 0.012), (0.016, 0.03, 0.012), "schwarz", schritte=(8, 6))
    luftfilter(a, 0.91, 0.185, 0.075)
    a.rumpf([(1.2, -0.12, 0.12, 0.64, 0.7), (1.08, -0.2, 0.2, 0.64, 0.745), (0.78, -0.21, 0.21, 0.66, 0.755), (0.62, -0.24, 0.24, 0.67, 0.725)], "lack", False, 2, 0.5)
    # Vorderachse: Dreieckslenker, Federbeine, Lenkung, Naben und Bremsen
    x, r = V[0] - V[2] * 0.56, V[1]
    for dy in (0.21, -0.21):
        rohr(a, [(0.4, YV + dy, 0.2), (x, YV, r - 0.12)], 0.015, "schwarz")
        rohr(a, [(0.42, YV + dy * 0.8, 0.5), (x - 0.02, YV, r + 0.12)], 0.014, "schwarz")
    rohr(a, [(0.43, YV - 0.03, 0.62), (x - 0.06, YV - 0.02, r - 0.06)], 0.034, "k-blau")
    rohr(a, [(0.43, YV - 0.03, 0.63), (x - 0.05, YV - 0.02, r - 0.08)], 0.017, "metall")
    rohr(a, [(0.4, YV + 0.17, 0.23), (x, YV + 0.13, r - 0.03)], 0.011, "metall")
    rohr(a, [(x - 0.05, YV, r), (x + 0.06, YV, r)], r * 0.42, "dunkelmetall")
    # Hinterachse mit Längslenkern
    x = H[0] - H[2] * 0.5
    rohr(a, [(-x, -YV, H[1]), (x, -YV, H[1])], 0.042, "schwarz", False)
    a.kugel((0.0, -YV, H[1]), (0.14, 0.15, 0.15), "dunkelmetall")
    rohr(a, [(x - 0.02, -YV, H[1]), (x + 0.06, -YV, H[1])], H[1] * 0.4, "dunkelmetall")
    rohr(a, [(0.56, -YV + 0.05, H[1] - 0.08), (0.5, -0.7, 0.18)], 0.018, "schwarz")
    kruemmer(a, 1.14, 0.5, 0.5, 4, 0.1, 0.62)
    # Leiterrohre an den Seiten
    oben = [(0.66, 0.86, 0.33), (0.86, 0.84, 0.325), (0.94, 0.7, 0.33), (0.955, 0.2, 0.39), (0.955, -0.45, 0.5), (0.94, -0.86, 0.59), (0.86, -0.96, 0.62), (0.68, -0.97, 0.63)]
    unten = [(0.64, 0.8, 0.11), (0.86, 0.76, 0.11), (0.94, 0.62, 0.112), (0.955, 0.0, 0.115), (0.94, -0.56, 0.12), (0.86, -0.7, 0.125), (0.66, -0.74, 0.13)]
    rohr(a, oben)
    rohr(a, unten)
    rohr(a, [(0.95, 0.62, 0.22), (0.955, 0.1, 0.245), (0.955, -0.45, 0.31), (0.935, -0.78, 0.4)], 0.014)
    for y, z0, z1 in ((0.62, 0.112, 0.335), (0.3, 0.114, 0.375), (0.0, 0.115, 0.42), (-0.3, 0.118, 0.47), (-0.56, 0.12, 0.525)):
        rohr(a, [(0.948, y, z0), (0.952, y, z1)], 0.0135)
    for y, z in ((0.3, 0.2), (-0.3, 0.26)):
        rohr(a, [(0.955, y, z), (0.66, y - 0.05, z)], 0.0135)
    # Heck: Bügel um die Ecken, Tank, klares Spoilerblech an langen Stangen
    rohrbuegel(a, -2.42, 0.78, (0.3, 0.42), -0.52, "k-rot", 0.0185)
    a.kasten(-0.38, 0.38, -2.3, -1.72, 0.16, 0.5, "k-rot", 0.03)
    for v, k in ((0.0, 1), (-0.006, -1)):
        a.flaeche([[(x, -2.26 + v, 0.88), (x * 1.01, -2.35 + v, 1.055)] for x in [k * (-0.665 + 0.133 * i) for i in range(11)]], "glas")
    a.rohr([(-0.675, -2.352, 1.057), (0.675, -2.352, 1.057)], 0.007, "schwarz", 6)
    for x in (0.12, 0.56):
        rohr(a, [(x, -1.52, a.haut_z(x, -1.52)), (x * 1.02, -2.345, 1.05)], 0.0075, "schwarz")
    tankdeckel(a, -2.2, 0.77, 0.05)
    a.rohr([(-0.43, 0.22, 0.86), (-0.6, 0.27, 0.87)], 0.006, "schwarz", 6)  # kleiner Rückspiegel am Fensterrahmen
    a.kugel((-0.63, 0.27, 0.87), (0.035, 0.014, 0.035), "metall")


PLAN = {
    "linien": L,
    "stellen": [2.3, 2.25, 2.14, 2.04, 1.96, 1.87, 1.62, YV, 0.95, 0.66, 0.56, 0.42, 0.05, -0.13, -0.55, -0.98, -1.2, -1.45, -1.7, -2.05, -2.34],
    "kante": {"schweller": 0.85, "schulter": 0.75, "guertel": 0.4, "dach": 0.6},
    "querkanten": {0.66: (0.7, 5), 0.56: (0.85, 5), -0.13: (0.45, 7), -0.98: (0.5, 7), -2.34: (0.9, 5), 2.3: (0.6, 4)},
    "woelbung": {"bug": 0.02, "bug_ab": 2.1, "heck": 0.0, "heck_ab": -2.1},
    "raeder": [(YV, 0.36, 0.001), (-YV, 0.36, 0.001)], "haube_ab": 0.38,
    "oeffnungen": [
        {"umrisse": [(scheibe_vorn(0.44, 0.5, 0.02, 0.575, 0.5), "oben", 0.6, 1.4), (SEITE, "seite", 0.3, 1.3), ([(-0.43, -1.08), (0.43, -1.08), (0.5, -1.62), (-0.5, -1.62)], "oben", 0.7, 1.4)], "tiefe": 0.0035, "r": 0.02, "boden": "schwarz", "wand": "schwarz"},
        {"umrisse": [(scheibe_vorn(0.425, 0.485, 0.045, 0.555, 0.482), "oben", 0.6, 1.4), ([(0.33, 0.705), (0.035, 0.945), (-0.13, 0.992), (-0.6, 1.014), (-0.92, 0.996), (-1.015, 0.925), (-0.97, 0.752), (0.1, 0.69)], "seite", 0.3, 1.3),
                     ([(-0.41, -1.1), (0.41, -1.1), (0.478, -1.6), (-0.478, -1.6)], "oben", 0.7, 1.4)], "tiefe": 0.008, "r": 0.02, "boden": "glas", "wand": "schwarz"},
        oeffnung("vorn", 1.7, 2.6, 0.05, GRILL, 0.02), oeffnung("oben", 0.7, 1.4, 0.004, [(-0.5, -1.67), (0.5, -1.67), (0.6, -2.28), (-0.6, -2.28)], 0.01, "schwarz"),
    ],
    "fugen": [([(0.006, 0.66), (0.44, 0.66)], "oben", 0.5, 1.1), ([(0.3, 1.93), (0.31, 0.68)], "oben", 0.4, 1.1), ([(-1.66, 0.8), (-1.66, 0.22)], "seite", 0.4, 1.3), ([(0.006, 0.33), (0.68, 0.33)], "vorn", -2.6, -2.1)],
    "masse": {"vorn": (V[0], YV, V[1], V[2]), "hinten": (H[0], -YV, H[1], H[2]), "halb": 2.38, "auge": (-0.27, -0.36, 0.93), "lenkrad": (-0.27, 0.03, 0.735, 0.4),
              "innen": (0.6, 0.66, 0.14, 0.5, 1.045, 0.0, 0.52, 0.04), "tafel": (0.23, 0.76, 0.12), "seite": (-0.55, 0.42, 0.2, 0.6), "seiteX": (0.5, 0.9), "dach": (0.36, -0.9, -0.2, 0.95), "lichter": [], "felge": 10},
}
AUTO = grundform(PLAN, lambda a: None, [], teile)
