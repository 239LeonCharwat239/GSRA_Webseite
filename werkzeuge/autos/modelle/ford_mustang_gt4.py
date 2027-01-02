# Ford Mustang GT4
# Serienauto: Länge 4811 mm, Breite 1915 mm, Radstand 2719 mm. Grundform wie der GT3, aber geschlossene serienmäßige Kotflügel,
# breiter Auslass in der Haube mit zwei kleineren daneben, Flügel auf zwei Stützen.
from tourenwagen import heckteile
from bausteine import oeffnung, rennteile, serie, streifen, waben
from modelle.ford_mustang_gt3 import AUTO as GT3, GRILL, LAMPE, TEILE as GT3_TEILE

TEILE = {**GT3_TEILE, "splitter": (0.985, 1.95), "splitter_z": 0.092, "splitter_vor": 0.06, "canards": [((2.17, 0.4), (1.86, 0.5), 0.06)], "schweller": (0.99, 0.92, -0.9, 0.075, 0.09), "spiegel": (0.99, 0.2, 0.98),
         "diffusor": (-1.75, -2.52, 0.72, 0.3, (0.18, 0.46)), "fluegel": (-2.12, 1.2, 0.3, 0.88, (-2.12, 0.98), 0.42, 0.12), "stuetzen": "unten"}


def anbauteile(a):
    rennteile(a, TEILE)
    waben(a, GRILL, 0.05, 1, 0.034)
    waben(a, [(-0.4, 0.42), (0.4, 0.42), (0.43, 0.22), (-0.43, 0.22)], 0.04, 1, 0.026)
    for k in range(3):
        streifen(a, [(0.655 + k * 0.095, 0.632 + k * 0.024), (0.7 + k * 0.09, 0.69 + k * 0.018)], 0.022, "vorn", 0.014, "led", 1, True, 0.02)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.36, 2.12), (0.62, 0.92)):
        a.niete(x, y, 0.017, "dunkelmetall")
    waben(a, [(-0.3, 1.52), (0.3, 1.52), (0.33, 1.24), (-0.33, 1.24)], 0.016, 0, 0.03)
    for x in (0.49, 0.62, 0.75):
        streifen(a, [(x + 0.055, 0.905), (x + 0.075, 0.845), (x + 0.03, 0.775)], 0.022, "vorn", 0.006, "rot", -1, True, 0.02)
    a.kasten(-0.03, 0.03, a.haut_y(0.0, 0.45, -1) - 0.02, a.haut_y(0.0, 0.45, -1) + 0.03, 0.42, 0.48, "rot", 0.004)
    y = a.haut_y(0.6, 0.35, -1)
    a.rohr([(0.6, y + 0.1, 0.34), (0.6, y - 0.03, 0.34)], 0.048, "metall", 18, True)
    a.rohr([(0.6, y + 0.1, 0.34), (0.6, y - 0.032, 0.34)], 0.04, "schwarz", 18, True)
    heckteile(a, 0.66, 0.8, (0.44, 0.98, 0.72), (), None, None)


AUTO = serie(GT3, (0, 6, 7, 8, 9, 10, 11, 12), [
    oeffnung("oben", 0.4, 1.3, 0.035, [(-0.31, 1.54), (0.31, 1.54), (0.34, 1.22), (-0.34, 1.22)], 0.03),
    oeffnung("oben", 0.4, 1.3, 0.03, [(0.44, 1.66), (0.58, 1.62), (0.6, 1.4), (0.5, 1.4)], 0.02),
], {"hoch": [(-9, -8.985), (0.8, 0.82), (1.3, 1.362), (9, 9.062)], "breit": (0.92, 0.42)},
    {"vorn": (0.81, 1.38, 0.333, 0.29), "hinten": (0.81, -1.34, 0.342, 0.3), "halb": 2.46, "felge": 5}, anbauteile=anbauteile)
