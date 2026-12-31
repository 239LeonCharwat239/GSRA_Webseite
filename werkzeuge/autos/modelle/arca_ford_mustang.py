# ARCA Ford Mustang
# Gesicht aus den Bildern der Simulation: großer sechseckiger Grill, flache Leuchten mit drei Schrägstäben, breites dunkles
# Maul mit hellen Winkeln außen. Heck: dunkles Querfeld, je drei senkrechte Leuchten. Hinteres Seitenfenster mit Lochblech.
from formen import kreis
from nascar_arca import HINTEN, arca, oeffnung, streifen, waben

GRILL = [(-0.44, 0.6), (0.44, 0.6), (0.5, 0.555), (0.505, 0.525), (0.41, 0.435), (-0.41, 0.435), (-0.505, 0.525), (-0.5, 0.555)]
MAUL = [(-0.46, 0.345), (0.46, 0.345), (0.5, 0.325), (0.42, 0.195), (-0.42, 0.195), (-0.5, 0.325)]
LAMPE = [(0.535, 0.598), (0.66, 0.632), (0.785, 0.66), (0.805, 0.618), (0.74, 0.565), (0.62, 0.525), (0.545, 0.525)]
AUSSEN = [(0.6, 0.365), (0.79, 0.42), (0.8, 0.325), (0.74, 0.245), (0.6, 0.205), (0.52, 0.215)]
HECK = [(-0.79, 0.85), (0.79, 0.85), (0.8, 0.78), (0.76, 0.69), (-0.76, 0.69), (-0.8, 0.78)]


def gesicht(a):
    waben(a, GRILL, 0.035, 1, 0.024)
    waben(a, MAUL, 0.05, 1, 0.022)
    streifen(a, [*GRILL, GRILL[0]], 0.012, "vorn", -0.001, "schwarzglanz")
    for k in range(3):
        x = 0.565 + k * 0.045
        streifen(a, [(x, 0.54 + k * 0.012), (x + 0.03, 0.592 + k * 0.012)], 0.017, "vorn", 0.004, "led", 1, True)
    a.auflegen(kreis(0.735, 0.612, 0.028, 18), "vorn", 0.004, "metall", 1, 0.003, True, 0.03)
    a.auflegen(kreis(0.735, 0.612, 0.02, 16), "vorn", 0.002, "led", 1, 0.003, True, 0.03)
    # helle Winkel zwischen Maul und Außenfeldern
    streifen(a, [(0.77, 0.418), (0.6, 0.372), (0.52, 0.325), (0.56, 0.26)], 0.014, "vorn", -0.001, "weiss", 1, True)
    streifen(a, [(0.62, 0.3), (0.77, 0.345)], 0.014, "vorn", 0.008, "schwarz", 1, True)
    # Heck: drei senkrechte Leuchten je Seite, Kante und dunkler Einsatz im Stoßfänger
    for k in range(3):
        x = 0.545 + k * 0.077
        streifen(a, [(x, 0.71), (x + 0.012, 0.832)], 0.046, "vorn", 0.0015, "rot", -1, True)
        streifen(a, [(x, 0.718), (x + 0.012, 0.824)], 0.012, "vorn", 0.0, "rotglas", -1, True)
    streifen(a, [(-0.79, 0.61), (0.79, 0.61)], 0.008, "vorn", -0.002, "schwarz", -1)
    # Lochblech im hinteren Seitenfenster
    for k, (y, z) in enumerate(((-0.75, 1.02), (-0.86, 1.02), (-0.97, 1.02), (-1.08, 1.02), (-1.19, 1.02), (-0.75, 1.12), (-0.86, 1.12), (-0.97, 1.11), (-1.08, 1.085))):
        a.auflegen(kreis(y, z, 0.034, 18), "seite", -0.0035, "dunkelmetall", 1, 0.003, True, 0.03)
        a.auflegen(kreis(y, z, 0.026, 18), "seite", -0.005, "schwarzglanz", 1, 0.003, True, 0.03)


AUTO = arca(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.045, GRILL, 0.012), oeffnung("vorn", 1.4, 2.7, 0.06, MAUL, 0.012), oeffnung("vorn", 1.2, 2.7, 0.01, LAMPE, 0.01, "schwarzglanz"),
                      oeffnung("vorn", 1.2, 2.7, 0.014, AUSSEN, 0.012, "schwarz"), oeffnung("vorn", -3.0, -2.2, 0.004, HECK, 0.015, "schwarzglanz"),
                      oeffnung("vorn", -3.0, -2.2, 0.003, [(-0.6, 0.5), (0.6, 0.5), (0.66, 0.425), (-0.66, 0.425)], 0.015, "schwarz"), oeffnung("seite", 0.42, 1.3, 0.004, HINTEN, 0.018, "dunkelmetall")], [])
