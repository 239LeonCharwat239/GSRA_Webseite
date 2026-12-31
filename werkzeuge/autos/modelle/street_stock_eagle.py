# Street Stock „Eagle T3“: rundes Coupé der späten Achtziger auf Asphalt. Maße und Quellen siehe coupe80.py.
# Aus Foto: gewölbte Nase mit umrandeten Scheinwerferfeldern, abgesetzter Stoßfänger mit breitem Maul und zwei Kästen, schwarzes
# ausgestelltes Frontblech, Haubenhutze, halbrundes hinteres Seitenfenster, gebogener schwarzer Heckspoiler auf Streben.
from coupe80 import DACH_EAGLE, bogenspoiler, coupe, endrohr, hutze, oeffnung, schuerze, tankdeckel, waben

MAUL = [(-0.33, 0.425), (0.33, 0.425), (0.36, 0.395), (0.31, 0.35), (-0.31, 0.35), (-0.36, 0.395)]
KASTEN = [(0.47, 0.43), (0.62, 0.43), (0.62, 0.368), (0.47, 0.368)]
LAMPE = [(0.36, 0.735), (0.66, 0.728), (0.77, 0.7), (0.79, 0.655), (0.4, 0.655)]


def gesicht(a):
    waben(a, MAUL, 0.035, 1, 0.02, 0.0016)
    a.auflegen([(0.49, 0.418), (0.6, 0.418), (0.6, 0.38), (0.49, 0.38)], "vorn", 0.03, "dunkelmetall", 1)
    schuerze(a, 0.7, 1.89, 0.345, 0.165, 0.05, 0.3)
    hutze(a)
    endrohr(a, -0.4, 0.225)
    tankdeckel(a, -2.02, 0.76)
    bogenspoiler(a, -2.36, -2.12, 0.79, 0.105, 0.035, (-0.66, -0.4, -0.14, 0.14, 0.4, 0.66))


AUTO = coupe(
    [(2.43, 0.565, 0.82, 0.03), (2.41, 0.6, 0.865, 0.03), (2.355, 0.622, 0.888, 0.036), (2.325, 0.65, 0.888, 0.045), (2.27, 0.715, 0.89, 0.06), (2.19, 0.77, 0.9, 0.07), (2.06, 0.807, 0.915, 0.074), (1.85, 0.843, 0.938, 0.07)],
    DACH_EAGLE,
    ([(-1.9, 0.925, 0.955, 0.062), (-2.28, 0.91, 0.935, 0.068), (-2.375, 0.888, 0.92, 0.07), (-2.42, 0.66, 0.918, 0.03), (-2.475, 0.625, 0.915, 0.03), (-2.5, 0.575, 0.9, 0.03)], (0.33, 0.37)),
    {"vorn": (0.72, 0.835, 0.12, 0.665, 0.6), "hinten": [(-0.5, -0.98), (0.0, -0.955), (0.5, -0.98), (0.545, -1.5), (0.0, -1.57), (-0.545, -1.5)],
     "seite": [[(0.575, 0.888), (0.56, 0.955), (0.2, 1.165), (0.08, 1.19), (-0.47, 1.203), (-0.47, 0.885)], [(-0.565, 0.885), (-0.565, 1.205), (-0.7, 1.2), (-0.85, 1.12), (-0.94, 1.0), (-0.955, 0.89)]],
     "netz": [(0.12, 0.9), (0.12, 1.17), (-0.45, 1.185), (-0.45, 0.9)]},
    gesicht,
    [oeffnung("vorn", 1.9, 2.7, 0.05, MAUL, 0.015), oeffnung("vorn", 1.9, 2.7, 0.04, KASTEN, 0.01), oeffnung("vorn", 1.7, 2.7, 0.006, LAMPE, 0.03, "mulde", "schwarz")],
    bug=0.2, kanten={2.355: (0.55, 5), 2.325: (0.35, 5), -2.375: (0.4, 5), -2.42: (0.5, 5)})
