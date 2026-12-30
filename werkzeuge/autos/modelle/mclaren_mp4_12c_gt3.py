# McLaren MP4-12C GT3
# 4507 × 1995 × 1140 mm, Radstand 2670 mm (aus eigenem Wissen, nicht auf einer Herstellerseite geprüft). Geschwungene Leuchten,
# zwei große Einlässe in der Front, breiter Einlass hinter der Tür, waagerechte Rippen über die ganze Heckbreite.
from bausteine import linsen, oeffnung, rennserie, rennteile, streifen, waben
from formen import auspuff
from modelle.mclaren_720s_gt3_evo import AUTO as GT3, TEILE as GT3_TEILE

LAMPE = [(0.53, 0.47), (0.58, 0.55), (0.69, 0.615), (0.83, 0.672), (0.925, 0.69), (0.94, 0.63), (0.89, 0.555), (0.8, 0.52), (0.72, 0.505), (0.62, 0.46)]
MAUL = [(0.3, 0.37), (0.86, 0.43), (0.9, 0.23), (0.8, 0.17), (0.3, 0.17)]
TEILE = {**GT3_TEILE, "canards": [((2.0, 0.36), (1.68, 0.49), 0.08)], "splitter_vor": 0.055, "fluegel": (-1.9, 1.12, 0.35, 0.9, (-1.62, 0.9), 0.4, 0.13, (0.1, 0.075, 0.06))}


def anbauteile(a):
    rennteile(a, TEILE)
    waben(a, MAUL, 0.06, 1, 0.034)
    waben(a, [(-x, z) for x, z in MAUL[::-1]], 0.06, 1, 0.034)
    waben(a, [(-0.24, 0.32), (0.24, 0.32), (0.22, 0.19), (-0.22, 0.19)], 0.04, 1, 0.034)
    streifen(a, [(0.565, 0.478), (0.66, 0.51), (0.76, 0.53), (0.86, 0.565), (0.915, 0.63)], 0.012, "vorn", 0.014, "led", 1, True)
    linsen(a, [(0.675, 0.565), (0.775, 0.6)], 0.028, 0.85)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.24, 1.86), (0.55, 1.2)):
        a.niete(x, y, 0.016, "dunkelmetall")
    # Leitblech im Einlass hinter der Tür
    a.platte([(-0.42, 0.66), (-0.84, 0.735), (-0.84, 0.722), (-0.42, 0.645)], "seite", 0.84, 0.95, "lack", 0.0, True)
    # Heck: Rippen, dahinter die gebogenen Leuchten, zwei Endrohre in der Mitte oben
    for z in (0.71, 0.665, 0.62, 0.575):
        streifen(a, [(0.0, z), (0.45, z), (0.82, z - 0.018)], 0.014, "vorn", 0.012, "karbon", -1, True)
    streifen(a, [(0.42, 0.768), (0.64, 0.764), (0.84, 0.735), (0.875, 0.66)], 0.013, "vorn", 0.008, "rot", -1, True)
    auspuff(a, 0.13, a.haut_y(0.13, 0.5, -1) - 0.03, 0.5, 0.05)
    a.kasten(-0.026, 0.026, a.haut_y(0.0, 0.4, -1) - 0.026, a.haut_y(0.0, 0.4, -1), 0.37, 0.43, "rot", 0.004)


AUTO = rennserie(GT3, (2, 3, 4, 5, 8, 9, 12, 15), [
    oeffnung("vorn", 1.4, 2.6, 0.12, MAUL, 0.03), oeffnung("vorn", 1.7, 2.6, 0.06, [(-0.26, 0.335), (0.26, 0.335), (0.24, 0.175), (-0.24, 0.175)], 0.03), oeffnung("vorn", 1.1, 2.6, 0.035, LAMPE, 0.03),
    oeffnung("oben", 0.2, 1.2, 0.1, [(0.08, 1.66), (0.34, 1.62), (0.4, 1.38), (0.12, 1.36)], 0.03),
    oeffnung("seite", 0.6, 1.3, 0.13, [(-0.38, 0.77), (-0.64, 0.8), (-0.92, 0.76), (-0.78, 0.58), (-0.56, 0.42), (-0.44, 0.42), (-0.52, 0.58)], 0.035),
], {"laengs": [(-9, -8.97), (-1.519, -1.49), (-0.4, -0.4), (0.4, 0.4), (1.177, 1.18), (2.22, 2.14), (9, 8.92)], "breit": (0.93, 0.8)},
    {"vorn": (0.835, 1.18, 0.34, 0.295), "hinten": (0.83, -1.49, 0.35, 0.305), "halb": 2.23, "felge": 3}, anbauteile=anbauteile)
