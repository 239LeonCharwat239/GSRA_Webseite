# Street Stock „Casino M2“: kantiges Stufenheck-Coupé der Achtziger auf Asphalt. Maße und Quellen siehe coupe80.py.
# Aus der Vorderansicht im Handbuch: hohe, fast senkrechte Kunststoffnase bis tief hinunter, Knick auf Stoßfängerhöhe, flache
# Felder für Scheinwerfer und Blinker, breiter Kühlerschlitz mit fünf Stegen; aus Foto: große Haubenhutze, gerades Spoilerblech.
from coupe80 import DACH_STUFE, coupe, endrohr, hutze, oeffnung, spoiler, tankdeckel, waben

GRILL = [(-0.36, 0.325), (0.36, 0.325), (0.36, 0.185), (-0.36, 0.185)]
LAMPE = [(0.43, 0.655), (0.78, 0.655), (0.79, 0.53), (0.43, 0.53)]
MITTE_FELD = [(-0.4, 0.65), (0.4, 0.65), (0.37, 0.535), (-0.37, 0.535)]
BLINKER = [(0.43, 0.375), (0.8, 0.375), (0.8, 0.325), (0.43, 0.325)]


def gesicht(a):
    waben(a, GRILL, 0.045, 1, 0.022, 0.0016)
    for x in (-0.24, -0.12, 0.0, 0.12, 0.24):
        y = a.haut_y(x, 0.25)
        a.kasten(x - 0.005, x + 0.005, y - 0.04, y - 0.002, 0.18, 0.33, "dunkelmetall")
    hutze(a, 1.75, 0.98, 0.31, 0.085)
    endrohr(a, -0.4, 0.225)
    tankdeckel(a, -2.02, 0.76)
    spoiler(a, 0.8, -2.34, 0.1, 0.05, [(x, -2.415, 0.72) for x in (-0.36, 0.0, 0.36)])


AUTO = coupe(
    [(2.43, 0.415, 0.875, 0.012), (2.415, 0.45, 0.885, 0.012), (2.385, 0.6, 0.875, 0.025), (2.35, 0.725, 0.865, 0.035), (2.325, 0.762, 0.862, 0.04), (2.24, 0.776, 0.87, 0.04), (1.85, 0.834, 0.928, 0.05)],
    DACH_STUFE,
    ([(-1.9, 0.928, 0.95, 0.05), (-2.3, 0.915, 0.93, 0.05), (-2.37, 0.9, 0.922, 0.052), (-2.43, 0.64, 0.918, 0.02), (-2.49, 0.59, 0.912, 0.02), (-2.5, 0.54, 0.9, 0.02)], (0.33, 0.39)),
    {"vorn": (0.72, 0.835, 0.12, 0.665, 0.6), "hinten": [(-0.55, -0.9), (0.0, -0.885), (0.55, -0.9), (0.565, -1.18), (0.0, -1.2), (-0.565, -1.18)],
     "seite": [[(0.575, 0.888), (0.56, 0.955), (0.2, 1.165), (0.08, 1.19), (-0.5, 1.205), (-0.5, 0.885)], [(-0.585, 0.885), (-0.585, 1.205), (-0.79, 1.195), (-0.895, 0.89)]],
     "netz": [(0.12, 0.9), (0.12, 1.17), (-0.48, 1.185), (-0.48, 0.9)]},
    gesicht,
    [oeffnung("vorn", 1.9, 2.7, 0.06, GRILL, 0.012), oeffnung("vorn", 1.9, 2.7, 0.006, [LAMPE, MITTE_FELD, BLINKER], 0.012, "mulde", "schwarz")],
    bug=0.09, unten=0.15, kanten={2.415: (0.6, 5), 2.325: (0.65, 5), -2.37: (0.6, 5), -2.43: (0.5, 5)})
