# Kia Optima (Rennwagen der World Challenge)
# Limousine, 4845 × 1830 mm, Radstand 2795 mm. Form aus den Bildern der Simulation: in der Mitte eingeschnürter Grill mit hellem
# Rahmen, weit nach hinten gezogene Leuchten, schräge Einlässe außen, heller Bogen über den Fenstern, Flügel auf zwei Stützen.
from bausteine import linsen
from tourenwagen import TEILE, auf_laenge, heckteile, oeffnung, rennteile, streifen, tourenwagen, waben

GRILL = [(-0.42, 0.655), (-0.2, 0.632), (0.0, 0.622), (0.2, 0.632), (0.42, 0.655), (0.455, 0.6), (0.37, 0.535), (0.2, 0.522), (0.0, 0.532), (-0.2, 0.522), (-0.37, 0.535), (-0.455, 0.6)]
LAMPE = [(0.47, 0.645), (0.6, 0.69), (0.82, 0.762), (0.87, 0.735), (0.82, 0.655), (0.68, 0.595), (0.5, 0.565)]
MAUL = [(-0.48, 0.42), (0.48, 0.42), (0.52, 0.26), (-0.52, 0.26)]
SEITE = [(0.58, 0.42), (0.86, 0.475), (0.86, 0.4), (0.7, 0.3), (0.6, 0.3)]
HECK = [(0.36, 0.895), (0.6, 0.925), (0.83, 0.935), (0.845, 0.83), (0.66, 0.79), (0.4, 0.8)]


def anbauteile(a):
    rennteile(a, {**TEILE, "fluegel": (-2.04, 1.28, 0.24, 0.8, (-1.98, 1.03), 0.46, 0.13)})
    waben(a, GRILL, 0.045, 1, 0.026)
    waben(a, MAUL, 0.07, 1, 0.034)
    streifen(a, [*GRILL, GRILL[0]], 0.013, "vorn", -0.004, "metall")
    linsen(a, [(0.6, 0.632), (0.71, 0.665)], 0.038)
    streifen(a, [(0.54, 0.583), (0.68, 0.614), (0.8, 0.668)], 0.01, "vorn", 0.01, "led", 1, True)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    # heller Bogen über den Seitenfenstern
    streifen(a, [(0.8, 0.92), (0.215, 1.211), (-0.05, 1.252), (-0.69, 1.24), (-1.05, 1.134), (-1.34, 1.024)], 0.01, "seite", -0.002, "metall", 1, True)
    streifen(a, [(0.42, 0.865), (0.62, 0.89), (0.81, 0.895), (0.82, 0.845), (0.66, 0.818)], 0.016, "vorn", 0.004, "rot", -1, True)
    heckteile(a, 0.63, 0.8, (0.35, 0.99, 0.71), [(0.55, 0.3, 0.042), (-0.55, 0.3, 0.042)])


AUTO = tourenwagen([
    oeffnung("vorn", 1.4, 2.7, 0.055, GRILL, 0.012),
    oeffnung("vorn", 1.4, 2.7, 0.085, MAUL, 0.02),
    oeffnung("vorn", 1.3, 2.7, 0.06, SEITE, 0.02),
    oeffnung("vorn", 1.3, 2.7, 0.028, LAMPE, 0.012),
    oeffnung("oben", 0.6, 1.2, 0.03, [[(0.22, 1.62), (0.42, 1.58), (0.42, 1.4), (0.24, 1.42)]], 0.02),
    oeffnung("vorn", -2.7, -1.6, 0.011, HECK, 0.015, "rotglas"),
    oeffnung("vorn", -2.7, -1.8, 0.018, [(-0.26, 0.84), (0.26, 0.84), (0.24, 0.73), (-0.24, 0.73)], 0.02, "mulde", "mulde"),
    oeffnung("vorn", -2.7, -1.7, 0.025, [(-0.7, 0.42), (0.7, 0.42), (0.76, 0.24), (-0.76, 0.24)], 0.03, "karbon"),
], anbauteile, None, {"vorn": (0.785, 1.398, 0.33, 0.25), "hinten": (0.785, -1.398, 0.33, 0.25), "halb": 2.43, "felge": 8},
    abbild={"laengs": auf_laenge(1.398, 2.34, 2.47), "breit": (0.7, 0.79), "hoch": [(-9, -8.98), (0.8, 0.82), (1.33, 1.39), (9, 9.06)]})
