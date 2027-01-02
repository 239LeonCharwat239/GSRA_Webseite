# BMW M4 GT4 (G82, auch EVO)
# Länge 4863 mm mit Splitter und Flügel, Höhe 1368 mm, Radstand 2857 mm (BMW, Pressemappe); Karosserie des Serienautos 1887 mm
# breit. Form aus Fotos: große Nieren wie der GT3, aber geschlossene Kotflügel, breite Einlässe daneben, flache Haubenöffnungen.
from tourenwagen import heckteile
from bausteine import oeffnung, rennteile, serie, streifen, waben
from formen import gitter
from modelle.bmw_m4_gt3 import AUTO as GT3, LAMPE, TEILE as GT3_TEILE

EINLASS = [(0.42, 0.4), (0.62, 0.425), (0.88, 0.42), (0.93, 0.33), (0.86, 0.205), (0.42, 0.18)]
TEILE = {**GT3_TEILE, "splitter": (0.985, 1.95), "splitter_z": 0.092, "splitter_vor": 0.045, "canards": [((2.17, 0.33), (1.9, 0.42), 0.06), ((2.13, 0.43), (1.9, 0.51), 0.05)], "schweller": (0.99, 1.0, -1.0, 0.075, 0.09),
         "spiegel": (0.99, 0.5, 0.965), "diffusor": (-1.85, -2.36, 0.7, 0.28, (0.18, 0.44)), "fluegel": (-2.1, 1.2, 0.3, 0.88, (-1.93, 0.95), 0.4, 0.13, (0.12, 0.08, 0.06))}


def anbauteile(a):
    rennteile(a, TEILE)
    for s in (1, -1):
        gitter(a, min(s * 0.035, s * 0.34), max(s * 0.035, s * 0.34), a.haut_y(0.2, 0.45) - 0.095, 0.225, 0.64, 0.05, 0.4)
    waben(a, EINLASS, 0.06, 1, 0.036)
    waben(a, [(-x, z) for x, z in EINLASS[::-1]], 0.06, 1, 0.036)
    # Scheinwerfer: zwei Winkel
    streifen(a, [(0.5, 0.612), (0.62, 0.572), (0.68, 0.64)], 0.013, "vorn", 0.018, "led", 1, True)
    streifen(a, [(0.705, 0.6), (0.85, 0.632), (0.905, 0.7)], 0.013, "vorn", 0.018, "led", 1, True)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.3, 2.12), (0.66, 1.05)):
        a.niete(x, y, 0.016, "dunkelmetall")
    streifen(a, [(0.47, 0.83), (0.7, 0.842), (0.9, 0.835)], 0.012, "vorn", 0.008, "rot", -1, True)
    streifen(a, [(0.5, 0.8), (0.72, 0.795), (0.9, 0.765)], 0.012, "vorn", 0.008, "rot", -1, True)
    a.kasten(-0.03, 0.03, -2.47, -2.43, 0.36, 0.42, "rot", 0.004)
    heckteile(a, 0.66, 0.78, (0.44, 1.0, 0.72), (), None, None)


AUTO = serie(GT3, (0, 4, 5, 6, 7, 8, 9, 10, 11, 12, 21, 22, 23), [
    oeffnung("vorn", 1.5, 2.7, 0.09, EINLASS, 0.03),
    oeffnung("oben", 0.3, 1.2, 0.03, [(-0.27, 1.46), (0.27, 1.46), (0.31, 1.26), (-0.31, 1.26)], 0.03),
    oeffnung("oben", 0.3, 1.2, 0.03, [(0.43, 1.62), (0.6, 1.58), (0.6, 1.34), (0.5, 1.32)], 0.02),
    # senkrechte Kieme hinter dem Vorderrad
    oeffnung("seite", 0.6, 1.3, 0.02, [(1.0, 0.36), (0.985, 0.66), (0.93, 0.68), (0.95, 0.36)], 0.012, "schwarzglanz"),
], {"laengs": [(-9, -9.07), (-2.42, -2.487), (-1.89, -1.86), (-0.95, -0.92), (-0.5, -0.5), (0.4, 0.4), (0.95, 0.92), (1.95, 1.92), (2.4, 2.33), (9, 8.93)],
    "hoch": [(-9, -8.985), (0.8, 0.82), (1.3, 1.355), (9, 9.055)], "breit": (0.9, 0.4)},
    {"vorn": (0.795, 1.44, 0.333, 0.29), "hinten": (0.795, -1.417, 0.342, 0.3), "halb": 2.46, "felge": 3}, anbauteile=anbauteile)
