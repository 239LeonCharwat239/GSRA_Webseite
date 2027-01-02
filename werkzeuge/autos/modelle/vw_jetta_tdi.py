# Volkswagen Jetta TDI Cup (fünfte Generation)
# Limousine, 4554 × 1781 mm, Radstand 2578 mm. Form aus den Bildern der Simulation: große tropfenförmige Leuchten mit zwei runden
# Linsen, schmaler dunkler Grill, großes Maul mit zwei kleinen Gittern daneben, runde Rückleuchten, nur eine Abrisskante.
from formen import kreis
from bausteine import linsen
from tourenwagen import TEILE, auf_laenge, heckteile, oeffnung, rennteile, streifen, tourenwagen, waben

GRILL = [(-0.36, 0.645), (0.0, 0.625), (0.36, 0.645), (0.39, 0.61), (0.3, 0.57), (-0.3, 0.57), (-0.39, 0.61)]
LAMPE = [(0.42, 0.6), (0.48, 0.655), (0.63, 0.695), (0.79, 0.725), (0.855, 0.69), (0.83, 0.61), (0.69, 0.555), (0.5, 0.545)]
MAUL = [(-0.43, 0.49), (0.43, 0.49), (0.48, 0.38), (0.44, 0.28), (-0.44, 0.28), (-0.48, 0.38)]
SEITE = [(0.56, 0.42), (0.8, 0.455), (0.84, 0.36), (0.58, 0.29)]
HECK = [(0.43, 0.9), (0.6, 0.915), (0.825, 0.9), (0.84, 0.79), (0.62, 0.765), (0.45, 0.775)]

# aufrechte Stufenheck-Limousine: Dach lange hoch, steile Heckscheibe, kurzer hoher Kofferdeckel
FORM = {
    "dach": [(2.24, 0.3, 0.675), (2.08, 0.34, 0.742), (1.85, 0.38, 0.805), (1.33, 0.44, 0.882), (1.0, 0.61, 0.915), (0.6, 0.605, 1.09), (0.2, 0.585, 1.25), (-0.2, 0.575, 1.3), (-0.7, 0.562, 1.298), (-1.1, 0.548, 1.222), (-1.5, 0.525, 1.07), (-1.8, 0.51, 1.03), (-2.3, 0.49, 1.02)],
    "mitte": [(2.24, 0.68), (2.08, 0.75), (1.85, 0.815), (1.33, 0.893), (1.0, 0.93), (0.6, 1.11), (0.2, 1.285), (-0.2, 1.34), (-0.7, 1.336), (-1.1, 1.255), (-1.5, 1.085), (-1.8, 1.038), (-2.3, 1.027)],
}
FENSTER = [([(0.72, 0.94), (0.22, 1.214), (-0.03, 1.252), (-0.21, 1.258), (-0.23, 0.965)], 0.42, 1.3), ([(-0.29, 1.258), (-0.74, 1.25), (-1.0, 1.185), (-1.08, 1.03), (-0.29, 0.968)], 0.42, 1.3), ([(-1.06, 1.16), (-1.27, 1.05), (-1.13, 1.022)], 0.42, 1.3)]
RAND = [(0.82, 0.915), (0.24, 1.236), (-0.05, 1.276), (-0.76, 1.272), (-1.05, 1.198), (-1.37, 1.04), (-0.9, 0.975), (-0.3, 0.942)]


def anbauteile(a):
    rennteile(a, {**TEILE, "fluegel": None, "splitter": (0.9, 1.9), "splitter_z": 0.125, "splitter_vor": 0.008, "splitter_hoch": 0.17, "diffusor": (-1.7, -2.16, 0.55, 0.27, (0.2, 0.42)), "diffusor_ueber": 0.0})
    waben(a, MAUL, 0.06, 1, 0.03)
    streifen(a, [(-0.44, 0.4), (0.44, 0.4)], 0.012, "vorn", 0.03, "schwarzglanz")
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in SEITE][::s], 0.04, 1, 0.03)
    for z in (0.592, 0.622):
        streifen(a, [(-0.34, z), (0.34, z)], 0.008, "vorn", 0.012, "schwarzglanz")
    linsen(a, [(0.57, 0.62), (0.725, 0.65)], 0.056)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, z, r in ((0.545, 0.838, 0.052), (0.725, 0.838, 0.056)):
        a.auflegen(kreis(x, z, r, 22), "vorn", 0.004, "rot", -1, 0.004, True, 0.03)
        a.auflegen(kreis(x, z, r * 0.42, 16), "vorn", 0.002, "reflektor", -1, 0.004, True, 0.03)
    heckteile(a, 0.63, 0.8, (0.42, 0.99, 0.7), [(-0.56, 0.31, 0.035), (-0.645, 0.31, 0.035)])
    # Abrisskante auf dem Kofferdeckel
    a.platte([(-2.1, a.haut_z(0.3, -2.1) - 0.02), (-2.12, a.haut_z(0.3, -2.12) + 0.012), (-2.27, a.haut_z(0.3, -2.2) + 0.042), (-2.27, a.haut_z(0.3, -2.2) + 0.028), (-2.2, a.haut_z(0.3, -2.2) - 0.02)], "seite", -0.5, 0.5, "lack", 0.003)


AUTO = tourenwagen([
    oeffnung("vorn", 1.4, 2.7, 0.025, GRILL, 0.015),
    oeffnung("vorn", 1.4, 2.7, 0.08, MAUL, 0.03),
    oeffnung("vorn", 1.3, 2.7, 0.06, SEITE, 0.02),
    oeffnung("vorn", 1.3, 2.7, 0.03, LAMPE, 0.02),
    oeffnung("vorn", -2.7, -1.6, 0.01, HECK, 0.02, "rotglas"),
    oeffnung("vorn", -2.7, -1.8, 0.018, [(-0.26, 0.83), (0.26, 0.83), (0.24, 0.72), (-0.24, 0.72)], 0.02, "mulde", "mulde"),
    oeffnung("vorn", -2.7, -1.7, 0.03, [(-0.72, 0.4), (0.72, 0.4), (0.78, 0.24), (-0.78, 0.24)], 0.03, "schwarz"),
], anbauteile, FORM, {"vorn": (0.765, 1.289, 0.323, 0.235), "hinten": (0.755, -1.289, 0.323, 0.235), "halb": 2.28, "felge": 12}, FENSTER, RAND, (-0.98, -1.52, 0.5, 0.48),
    abbild={"laengs": auf_laenge(1.289, 2.19, 2.35), "breit": (0.7, 0.71), "hoch": [(-9, -8.97), (0.8, 0.83), (1.33, 1.41), (9, 9.08)]})
