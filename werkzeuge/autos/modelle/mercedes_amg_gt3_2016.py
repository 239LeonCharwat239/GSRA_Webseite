# Mercedes-AMG GT3 (Bauart 2016)
# Länge 4746 mm, Breite 2049 mm, Radstand 2665 mm (aus eigenem Wissen, nicht auf einer Herstellerseite geprüft). Wie die Fassung
# von 2020, aber mit großen ovalen Leuchten, tiefer liegendem Grill, seitlichen Einlässen mit Querstreben und zwei Leitblechen.
from bausteine import linsen, oeffnung, rennserie, rennteile, streifen, waben
from formen import kreis
from modelle.mercedes_amg_gt3 import AUTO as NEU, TEILE as NEU_TEILE

LAMPE = [(0.6, 0.565), (0.615, 0.655), (0.69, 0.74), (0.79, 0.785), (0.885, 0.77), (0.92, 0.69), (0.885, 0.6), (0.79, 0.545), (0.68, 0.53)]
KUEHLER = [(-0.42, 0.545), (0.0, 0.575), (0.42, 0.545), (0.56, 0.43), (0.6, 0.3), (0.5, 0.235), (-0.5, 0.235), (-0.6, 0.3), (-0.56, 0.43)]
SEITE = [(0.68, 0.455), (0.92, 0.485), (0.945, 0.25), (0.7, 0.2)]
TEILE = {**NEU_TEILE, "canards": [((2.14, 0.26), (1.86, 0.37), 0.06), ((2.12, 0.4), (1.88, 0.5), 0.055)], "splitter_vor": 0.05}


def anbauteile(a):
    rennteile(a, TEILE)
    for k in range(-6, 7):
        x = k * 0.082
        y = a.haut_y(x, 0.4)
        oben = 0.56 - abs(x) ** 2 * 0.32
        a.platte([(y - 0.012, 0.25), (y - 0.034, 0.25), (y - 0.044, oben), (y - 0.02, oben)], "seite", x - 0.009, x + 0.009, "metall", 0.003)
    waben(a, KUEHLER, 0.06, 1, 0.03)
    for z in (0.28, 0.35, 0.42):  # Querstreben in den seitlichen Einlässen
        streifen(a, [(0.7, z - 0.01), (0.93, z + 0.012)], 0.013, "vorn", 0.03, "karbon", 1, True)
    linsen(a, [(0.7, 0.625), (0.805, 0.67)], 0.043)
    streifen(a, [(0.635, 0.58), (0.65, 0.65), (0.715, 0.72), (0.8, 0.757), (0.875, 0.748)], 0.013, "vorn", 0.014, "led", 1, True)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.36, 2.05), (0.42, 1.0)):
        a.niete(x, y, 0.018, "dunkelmetall")
    a.auflegen(kreis(-0.25, 0.175, 0.06, 20, 0.62), "seite", 0.004, "metall", 1, 0.004, True, 0.05)
    a.auflegen(kreis(-0.25, 0.175, 0.045, 20, 0.6), "seite", 0.002, "schwarz", 1, 0.004, True, 0.05)
    a.auflegen(kreis(-1.03, 1.035, 0.05, 18, 0.75), "seite", 0.002, "dunkelmetall", 1, 0.004, True, 0.05)
    streifen(a, [(0.43, 0.815), (0.62, 0.812), (0.8, 0.792)], 0.013, "vorn", 0.008, "rot", -1, True)
    a.kasten(-0.03, 0.03, -2.35, -2.31, 0.33, 0.39, "rot", 0.004)
    for x in (0.0, 0.2, 0.4, 0.6):
        y = a.haut_y(x, 0.48, -1)
        a.platte([(y + 0.35, 0.1), (y - 0.02, 0.1), (y - 0.015, 0.4), (y + 0.2, 0.4)], "seite", x - 0.005, x + 0.005, "karbon", 0.0, x > 0)


AUTO = rennserie(NEU, (2, 3, 4, 13), [oeffnung("vorn", 1.8, 2.7, 0.13, KUEHLER, 0.03), oeffnung("vorn", 1.5, 2.7, 0.09, SEITE, 0.025), oeffnung("vorn", 1.2, 2.7, 0.03, LAMPE, 0.04),
                                      oeffnung("oben", 0.3, 1.2, 0.09, [[(0.12, 1.62), (0.4, 1.58), (0.42, 1.32), (0.16, 1.3)]], 0.03)],
                 {"laengs": [(-9, -9.01), (-1.29, -1.3), (-0.4, -0.4), (0.4, 0.4), (1.34, 1.36), (9, 9.02)]}, {"vorn": (0.85, 1.36, 0.345, 0.3), "hinten": (0.85, -1.3, 0.355, 0.31), "halb": 2.38, "felge": 5}, anbauteile=anbauteile)
