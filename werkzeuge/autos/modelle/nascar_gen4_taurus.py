# NASCAR der vierten Generation, Ford Taurus 2003
# Gesicht aus Handbuch und Bildern der Simulation: tiefe runde Nase, ovaler Grill, große tropfenförmige Leuchten mit
# orangem und rotem Feld außen, durchgehende Kante über dem Stoßfänger, vier kleine Kühlöffnungen in einer Platte.
from bausteine import zug
from formen import kreis
from nascar_gen4 import bogenspoiler, gen4, oeffnung, streifen, waben

GRILL = [(-0.375, 0.405), (-0.36, 0.44), (-0.26, 0.476), (-0.13, 0.492), (0.0, 0.497), (0.13, 0.492), (0.26, 0.476), (0.36, 0.44), (0.375, 0.405), (0.33, 0.388), (0.0, 0.392), (-0.33, 0.388)]
LAMPE = [(0.44, 0.413), (0.5, 0.402), (0.6, 0.404), (0.71, 0.428), (0.785, 0.485), (0.808, 0.55), (0.79, 0.6), (0.735, 0.606), (0.65, 0.578), (0.56, 0.52), (0.48, 0.452)]
ROT = [(0.765, 0.475), (0.785, 0.492), (0.802, 0.55), (0.785, 0.595), (0.735, 0.6), (0.72, 0.592), (0.752, 0.56), (0.76, 0.52)]
ORANGE = [(0.64, 0.43), (0.71, 0.436), (0.757, 0.474), (0.752, 0.52), (0.735, 0.552), (0.7, 0.5)]
HECK = zug([(0.43, 0.76), (0.47, 0.835), (0.6, 0.845), (0.735, 0.81), (0.775, 0.73), (0.735, 0.655), (0.6, 0.635), (0.47, 0.665), (0.43, 0.76)], 4)[:-1]


def gesicht(a):
    waben(a, GRILL, 0.032, 1, 0.017, 0.0018)
    for x in (-0.19, 0.0, 0.19):
        streifen(a, [(x, 0.4), (x, 0.485)], 0.006, "vorn", 0.024, "dunkelmetall")
    streifen(a, [(-0.3, 0.436), (0.0, 0.446), (0.3, 0.436)], 0.006, "vorn", 0.024, "dunkelmetall")
    # Leuchten: heller Reflektor, davor orange und rote Felder und die Linse
    a.auflegen(ORANGE, "vorn", 0.002, "ledorange", 1, 0.003, True, 0.03)
    a.auflegen(ROT, "vorn", 0.002, "rot", 1, 0.003, True, 0.03)
    a.auflegen(kreis(0.6, 0.462, 0.042, 20, 0.85), "vorn", 0.001, "led", 1, 0.003, True, 0.03)
    # Kante über dem Stoßfänger
    streifen(a, [(0.24, 0.322), (0.5, 0.326), (0.7, 0.34), (0.84, 0.36)], 0.008, "vorn", 0.0025, "schwarz", 1, True)
    # Platte mit vier Öffnungen
    streifen(a, [(-0.285, 0.217), (0.285, 0.217)], 0.115, "vorn", -0.003, "dunkelmetall")
    for k in range(4):
        x = -0.195 + k * 0.13
        streifen(a, [(x - 0.05, 0.217), (x + 0.05, 0.217)], 0.078, "vorn", -0.0055, "schwarz")
        streifen(a, [(x - 0.045, 0.217), (x + 0.045, 0.217)], 0.068, "vorn", -0.007, "schwarzglanz")
    # Heck: große gerundete Leuchtenfelder mit zwei runden Lampen je Seite, Kante über dem Stoßfänger
    a.auflegen([(0.605 + (x - 0.605) * 0.93, 0.742 + (z - 0.742) * 0.9) for x, z in HECK], "vorn", 0.0025, "rotglas", -1, 0.003, True, 0.03)
    for x, z, r in ((0.535, 0.752, 0.05), (0.665, 0.735, 0.056)):
        a.auflegen(kreis(x, z, r, 22), "vorn", 0.0015, "rot", -1, 0.004, True, 0.03)
        a.auflegen(kreis(x, z, r * 0.45, 16), "vorn", 0.0, "reflektor", -1, 0.004, True, 0.03)
    streifen(a, [(-0.8, 0.585), (0.8, 0.585)], 0.007, "vorn", -0.002, "schwarz", -1)
    bogenspoiler(a, -2.5, -2.25, 0.79, 0.135, 0.045, (-0.62, -0.4, -0.14, 0.14, 0.4, 0.62))


AUTO = gen4(gesicht, [oeffnung("vorn", 1.4, 2.8, 0.04, GRILL, 0.012), oeffnung("vorn", 1.2, 2.8, 0.004, LAMPE, 0.012, "reflektor"), oeffnung("vorn", -3.0, -2.2, 0.004, HECK, 0.01, "schwarzglanz")])
