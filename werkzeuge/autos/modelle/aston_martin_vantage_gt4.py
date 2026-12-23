# Aston Martin Vantage GT4 (Bauform 2018–2023)
# Serienauto: Länge 4465 mm, Breite 1942 mm, Radstand 2704 mm. Form aus Fotos: tiefes breites Maul, schmale Leuchten, glatte
# Haube mit zwei Auslässen, Kieme hinter dem Vorderrad, Flügel auf zwei Stützen.
from bausteine import oeffnung, rennteile, serie, streifen, waben
from formen import kreis
from modelle.aston_martin_vantage_gt3_evo import AUTO as GT3, TEILE as GT3_TEILE

MAUL = [(-0.7, 0.43), (-0.45, 0.462), (0.0, 0.475), (0.45, 0.462), (0.7, 0.43), (0.79, 0.32), (0.72, 0.2), (-0.72, 0.2), (-0.79, 0.32)]
LAMPE = [(0.585, 0.6), (0.7, 0.655), (0.84, 0.705), (0.905, 0.695), (0.88, 0.645), (0.76, 0.592), (0.63, 0.57)]
TEILE = {**GT3_TEILE, "splitter": (0.985, 1.9), "splitter_z": 0.092, "splitter_vor": 0.055, "canards": [], "schweller": (0.99, 0.9, -0.9, 0.07, 0.086), "spiegel": (0.99, 0.2, 0.925),
         "diffusor": (-1.66, -2.34, 0.72, 0.28, (0.18, 0.46)), "fluegel": (-1.86, 1.15, 0.28, 0.87, (-1.93, 0.91), 0.4, 0.11), "stuetzen": "unten"}


def anbauteile(a):
    rennteile(a, TEILE)
    waben(a, MAUL, 0.05, 1, 0.034)
    streifen(a, [(0.61, 0.605), (0.72, 0.65), (0.86, 0.69)], 0.01, "vorn", 0.01, "led", 1, True)
    for x, z in ((0.71, 0.615), (0.8, 0.65)):
        a.auflegen(kreis(x, z, 0.02, 12), "vorn", 0.016, "metall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(x, z, 0.012, 10), "vorn", 0.013, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.3, 1.98), (0.62, 0.95)):
        a.niete(x, y, 0.017, "dunkelmetall")
    for z in (0.5, 0.555, 0.61):
        streifen(a, [(0.9, z), (0.77, z + 0.01)], 0.01, "seite", 0.012, "dunkelmetall", 1, True)
    streifen(a, [(0.0, 0.822), (0.5, 0.814), (0.76, 0.785), (0.88, 0.735)], 0.014, "vorn", 0.008, "rot", -1, True)
    a.kasten(-0.03, 0.03, a.haut_y(0.0, 0.36, -1) - 0.02, a.haut_y(0.0, 0.36, -1) + 0.03, 0.34, 0.4, "rot", 0.004)
    y = a.haut_y(0.3, 0.36, -1)
    for dx in (0.24, 0.34):
        a.rohr([(dx, y + 0.1, 0.35), (dx, y - 0.025, 0.35)], 0.04, "metall", 18, True)
        a.rohr([(dx, y + 0.1, 0.35), (dx, y - 0.027, 0.35)], 0.033, "schwarz", 18, True)


AUTO = serie(GT3, (0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15), [
    oeffnung("vorn", 1.6, 2.7, 0.1, MAUL, 0.035),
    oeffnung("vorn", 1.2, 2.7, 0.025, LAMPE, 0.015),
    oeffnung("oben", 0.3, 1.2, 0.035, [(0.4, 1.56), (0.55, 1.5), (0.57, 1.14), (0.47, 1.12)], 0.02),
    oeffnung("seite", 0.6, 1.3, 0.05, [(0.95, 0.66), (0.72, 0.65), (0.78, 0.47), (0.88, 0.39), (0.94, 0.4)], 0.025),
], {"hoch": [(-9, -8.985), (0.8, 0.82), (1.215, 1.258), (9, 9.043)], "breit": (0.91, 0.52)},
    {"vorn": (0.82, 1.36, 0.333, 0.29), "hinten": (0.82, -1.345, 0.342, 0.3), "halb": 2.3, "felge": 5}, anbauteile=anbauteile)
