# Street Stock „Panther C1“: flaches Coupé mit langer Haube und Fließheck auf Asphalt. Maße und Quellen siehe coupe80.py.
# Aus der Schrägansicht im Handbuch und aus Foto: lange Keilnase, unten am weitesten vorn, große flache Scheinwerferfelder, zwei
# flache Kühlschlitze und runde Lampenmulden knapp über der Unterkante, eine Seitenscheibe mit schräger Hinterkante, Bürzelheck.
from coupe80 import DACH_FLACH, bogenspoiler, coupe, endrohr, kreis, oeffnung, streifen, tankdeckel, waben

SCHLITZ = [(0.04, 0.3), (0.4, 0.3), (0.4, 0.238), (0.04, 0.238)]
LAMPE = [(0.36, 0.66), (0.72, 0.65), (0.8, 0.6), (0.78, 0.5), (0.4, 0.5)]


def gesicht(a):
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in SCHLITZ], 0.035, 1, 0.02, 0.0016)
    a.auflegen(kreis(0.63, 0.275, 0.034, 16), "vorn", 0.024, "dunkelmetall", 1)
    endrohr(a, -0.4, 0.225)
    tankdeckel(a, -2.0, 0.74)
    bogenspoiler(a, -2.33, -2.25, 0.79, 0.075, 0.05, (), blech="lack")
    streifen(a, [(0.36, 0.64), (0.8, 0.64)], 0.05, "vorn", -0.002, "schwarzglanz", -1, True)
    for x in (-0.3, 0.3):  # Rahmenrohre und Tankhalter unter dem hohen Heck
        a.rohr([(x, -1.9, 0.3), (x, -2.4, 0.33)], 0.022, "schwarz", 10)
    a.rohr([(-0.62, -2.4, 0.35), (0.62, -2.4, 0.35)], 0.022, "schwarz", 10)


AUTO = coupe(
    [(2.45, 0.27, 0.9, 0.01), (2.435, 0.36, 0.905, 0.02), (2.39, 0.48, 0.9, 0.035), (2.33, 0.6, 0.89, 0.05), (2.24, 0.695, 0.89, 0.06), (2.1, 0.748, 0.905, 0.066), (1.85, 0.8, 0.935, 0.064)],
    DACH_FLACH,
    ([(-1.9, 0.888, 0.95, 0.045), (-2.22, 0.888, 0.93, 0.045), (-2.35, 0.888, 0.915, 0.045), (-2.4, 0.7, 0.91, 0.04), (-2.45, 0.6, 0.905, 0.03), (-2.46, 0.53, 0.89, 0.03)], (0.33, 0.43)),
    {"vorn": (0.69, 0.815, 0.09, 0.665, 0.585), "hinten": [(-0.5, -0.72), (0.0, -0.695), (0.5, -0.72), (0.55, -1.4), (0.0, -1.49), (-0.55, -1.4)],
     "seite": [[(0.54, 0.888), (0.5, 0.94), (0.17, 1.13), (0.05, 1.15), (-0.5, 1.158), (-0.68, 1.07), (-0.78, 0.888)]],
     "netz": [(0.1, 0.9), (0.1, 1.13), (-0.48, 1.14), (-0.62, 1.06), (-0.68, 0.9)]},
    gesicht,
    [oeffnung("vorn", 1.9, 2.7, 0.05, SCHLITZ, 0.01), oeffnung("vorn", 1.9, 2.7, 0.03, kreis(0.63, 0.275, 0.045, 18), 0.002), oeffnung("vorn", 1.7, 2.7, 0.006, LAMPE, 0.03, "mulde", "schwarz")],
    bug=0.16, unten=0.16, kanten={2.435: (0.4, 5), -2.35: (0.6, 5), -2.4: (0.4, 5)})
