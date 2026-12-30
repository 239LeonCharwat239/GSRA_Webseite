# Audi R8 LMS GT3 (zweite Generation, 2016 und 2019)
# Länge 4583 mm, Breite 1997 mm, Höhe 1171 mm, Radstand 2700 mm (aus eigenem Wissen, nicht auf einer Herstellerseite geprüft).
# Wie der evo II, aber mit breitem sechseckigem Grill, dreieckigen Einlässen und lackierter Seitenblende.
from bausteine import linsen, oeffnung, rennserie, rennteile, streifen, waben
from formen import auspuff, kreis
from modelle.audi_r8_gt3_evo2 import AUTO as EVO2, TEILE as EVO2_TEILE

KUEHLER = [(-0.36, 0.515), (0.36, 0.515), (0.55, 0.4), (0.46, 0.19), (-0.46, 0.19), (-0.55, 0.4)]
LAMPE = [(0.5, 0.548), (0.6, 0.605), (0.78, 0.655), (0.93, 0.685), (0.945, 0.62), (0.9, 0.53), (0.74, 0.512), (0.58, 0.515)]
SEITE = [(0.6, 0.405), (0.93, 0.47), (0.955, 0.25), (0.66, 0.2)]
TEILE = {**EVO2_TEILE, "canards": [((2.08, 0.25), (1.78, 0.38), 0.075)], "splitter_vor": 0.055, "fluegel": (-1.9, 1.16, 0.36, 0.91, (-1.72, 0.93), 0.4, 0.13, (0.12, 0.08, 0.06))}


def anbauteile(a):
    rennteile(a, TEILE)
    waben(a, KUEHLER, 0.05, 1, 0.032)
    waben(a, SEITE, 0.06, 1, 0.034)
    waben(a, [(-x, z) for x, z in SEITE[::-1]], 0.06, 1, 0.034)
    # Leitsteg quer durch die seitlichen Einlässe
    streifen(a, [(0.62, 0.34), (0.95, 0.355)], 0.016, "vorn", 0.025, "lack", 1, True)
    linsen(a, [(0.655, 0.572), (0.75, 0.59), (0.845, 0.608)], 0.028, 0.8)
    streifen(a, [(0.545, 0.53), (0.74, 0.527), (0.885, 0.548), (0.92, 0.635)], 0.011, "vorn", 0.014, "led", 1, True)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.3, 2.0), (0.62, 1.3)):
        a.niete(x, y, 0.016, "dunkelmetall")
    a.auflegen(kreis(-0.72, 0.8, 0.06, 20), "seite", 0.002, "dunkelmetall", 1, 0.004, True, 0.05)
    a.auflegen(kreis(-0.72, 0.8, 0.053, 20), "seite", 0.0005, "lack", 1, 0.004, True, 0.05)
    waben(a, [(0.5, 0.735), (0.84, 0.69), (0.85, 0.53), (0.5, 0.53)], 0.02, -1, 0.036)
    waben(a, [(-0.84, 0.69), (-0.5, 0.735), (-0.5, 0.53), (-0.85, 0.53)], 0.02, -1, 0.036)
    auspuff(a, 0.3, a.haut_y(0.3, 0.64, -1) - 0.03, 0.64, 0.058)
    streifen(a, [(0.52, 0.805), (0.72, 0.803), (0.9, 0.783), (0.915, 0.75)], 0.014, "vorn", 0.008, "rot", -1, True)
    a.kasten(-0.03, 0.03, -2.33, -2.28, 0.36, 0.42, "rot", 0.004)


AUTO = rennserie(EVO2, (2, 3, 4, 5, 6, 7, 11, 17), [oeffnung("vorn", 1.85, 2.6, 0.13, KUEHLER, 0.02), oeffnung("vorn", 1.5, 2.6, 0.09, SEITE, 0.02), oeffnung("vorn", 1.3, 2.7, 0.03, LAMPE, 0.014),
                                                     oeffnung("oben", 0.3, 1.2, 0.07, [(0.1, 1.74), (0.36, 1.7), (0.4, 1.45), (0.14, 1.42)], 0.025)], None, {"halb": 2.29, "felge": 1}, anbauteile=anbauteile)
