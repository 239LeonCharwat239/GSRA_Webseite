# ARCA Toyota Camry
# Gesicht aus den Bildern der Simulation: schmaler Grill in V-Form, große hochgezogene Leuchten, mittige rechteckige
# Kühlöffnung, außen große dunkle Felder mit rundem Licht und Querlamellen. Heck: Leuchten mit hellem Oberteil.
from formen import kreis
from nascar_arca import arca, oeffnung, streifen, waben

GRILL = [(-0.41, 0.6), (-0.13, 0.582), (0.13, 0.582), (0.41, 0.6), (0.36, 0.535), (0.24, 0.5), (0.0, 0.49), (-0.24, 0.5), (-0.36, 0.535)]
MITTE = [(-0.285, 0.37), (0.285, 0.37), (0.27, 0.265), (-0.27, 0.265)]
LAMPE = [(0.425, 0.598), (0.55, 0.632), (0.69, 0.662), (0.795, 0.676), (0.815, 0.628), (0.765, 0.568), (0.65, 0.522), (0.52, 0.505), (0.43, 0.53)]
FELD = [(0.4, 0.36), (0.6, 0.375), (0.79, 0.41), (0.815, 0.35), (0.79, 0.245), (0.7, 0.195), (0.46, 0.185), (0.39, 0.215)]
HECK = [(0.42, 0.84), (0.6, 0.85), (0.77, 0.845), (0.79, 0.79), (0.745, 0.72), (0.6, 0.715), (0.45, 0.76)]


def gesicht(a):
    waben(a, GRILL, 0.028, 1, 0.03, 0.003)
    streifen(a, [(-0.4, 0.594), (-0.13, 0.576), (0.13, 0.576), (0.4, 0.594)], 0.01, "vorn", 0.0, "metall")
    waben(a, MITTE, 0.04, 1, 0.018)
    streifen(a, [*MITTE, MITTE[0]], 0.012, "vorn", -0.001, "schwarz")
    # Leuchten: Reflektor, eine große Linse, orange Ecke
    a.auflegen(kreis(0.565, 0.578, 0.043, 22), "vorn", 0.004, "schwarzglanz", 1, 0.003, True, 0.03)
    a.auflegen(kreis(0.565, 0.578, 0.033, 20), "vorn", 0.002, "led", 1, 0.003, True, 0.03)
    a.auflegen(kreis(0.67, 0.6, 0.032, 18), "vorn", 0.003, "weiss", 1, 0.003, True, 0.03)
    a.auflegen([(0.745, 0.578), (0.798, 0.625), (0.788, 0.662), (0.735, 0.655)], "vorn", 0.004, "ledorange", 1, 0.003, True, 0.03)
    streifen(a, [(0.43, 0.545), (0.52, 0.516), (0.65, 0.533), (0.76, 0.578)], 0.008, "vorn", 0.004, "schwarzglanz", 1, True)
    # Außenfelder: rundes Licht, Querlamellen zur Mitte hin
    a.auflegen(kreis(0.7, 0.29, 0.056, 24), "vorn", 0.01, "metall", 1, 0.004, True, 0.03)
    a.auflegen(kreis(0.7, 0.29, 0.046, 22), "vorn", 0.008, "schwarz", 1, 0.004, True, 0.03)
    a.auflegen(kreis(0.7, 0.29, 0.03, 18), "vorn", 0.0065, "led", 1, 0.004, True, 0.03)
    for z in (0.335, 0.29, 0.245):
        streifen(a, [(0.415, z - 0.004), (0.62, z + 0.004)], 0.012, "vorn", 0.008, "dunkelmetall", 1, True)
    # Heck: rote Leuchten mit hellem Oberteil, Bügelfalte auf dem Deckel, dunkler Einsatz im Stoßfänger
    a.auflegen([(0.59, 0.782), (0.775, 0.788), (0.738, 0.73), (0.604, 0.727), (0.48, 0.762)], "vorn", 0.0015, "rot", -1, 0.004, True, 0.03)
    a.auflegen([(0.61, 0.838), (0.758, 0.834), (0.77, 0.8), (0.61, 0.795)], "vorn", 0.0015, "rot", -1, 0.004, True, 0.03)
    a.auflegen([(0.435, 0.829), (0.595, 0.837), (0.595, 0.795), (0.45, 0.78)], "vorn", 0.0015, "weiss", -1, 0.004, True, 0.03)
    streifen(a, [(-0.4, 0.8), (0.4, 0.8)], 0.016, "vorn", -0.001, "metall", -1)
    streifen(a, [(-0.79, 0.62), (0.79, 0.62)], 0.008, "vorn", -0.002, "schwarz", -1)


AUTO = arca(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.035, GRILL, 0.01), oeffnung("vorn", 1.4, 2.7, 0.05, MITTE, 0.008), oeffnung("vorn", 1.2, 2.7, 0.006, LAMPE, 0.01, "reflektor"),
                      oeffnung("vorn", 1.2, 2.7, 0.014, FELD, 0.02, "schwarzglanz"), oeffnung("vorn", -3.0, -2.2, 0.004, HECK, 0.012, "schwarzglanz"),
                      oeffnung("vorn", -3.0, -2.2, 0.003, [(-0.5, 0.49), (0.5, 0.49), (0.56, 0.425), (-0.56, 0.425)], 0.015, "schwarz")])
