# Chevrolet Corvette C7 Daytona Prototype
# Gesicht aus den Bildern der Simulation: breites flaches Maul mit Gitter, spitz zulaufende Leuchten mit drei Linsen auf den
# Kotflügeln, leicht gewölbte Haube, zwei Leitbleche an der Ecke, Dachform mit spitzem hinteren Seitenfenster, kantige Rückleuchten.
from bausteine import linsen
from daytona import daytona, grundteile, lamellen, oeffnung, streifen, teile, waben

MAUL = [(-0.5, 0.33), (0.5, 0.33), (0.6, 0.26), (0.52, 0.17), (-0.52, 0.17), (-0.6, 0.26)]
LAMPE = [(0.64, 0.46), (0.7, 0.6), (0.79, 0.72), (0.86, 0.7), (0.915, 0.56), (0.9, 0.46), (0.8, 0.42)]


def anbauteile(a):
    grundteile(a, teile({}))
    waben(a, MAUL, 0.06, 1, 0.024)
    linsen(a, [(0.725, 0.5), (0.8, 0.545), (0.835, 0.635)], 0.034)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for z in (0.3, 0.38):
        a.leitblech((2.14, z), (1.84, z + 0.1), 0.055)
    # kleines spitzes Fenster hinter der Tür
    a.auflegen([(-0.66, 1.0), (-0.66, 0.88), (-0.98, 0.9)], "seite", -0.001, "schwarzglanz", 1, 0.004, True, 0.04)
    for z in (0.66, 0.72):
        streifen(a, [(0.6, z), (0.86, z + 0.012)], 0.026, "vorn", 0.004, "rot", -1, True)
    lamellen(a, -0.5, 0.5, (0.5, 0.57, 0.64))
    # Kühlluftöffnung auf der Haube
    for x in (0.16, -0.16):
        streifen(a, [(x - 0.07, 1.62), (x + 0.07, 1.62)], 0.03, "oben", 0.006, "schwarz")


AUTO = daytona([
    oeffnung("vorn", 1.6, 2.8, 0.09, MAUL, 0.02), oeffnung("vorn", 1.3, 2.8, 0.03, LAMPE, 0.015),
    oeffnung("seite", 0.6, 1.3, 0.07, [(-0.72, 0.66), (-0.46, 0.6), (-0.72, 0.48)], 0.015),
    oeffnung("oben", 0.5, 1.2, 0.02, [(0.1, 1.68), (0.24, 1.68), (0.22, 1.55), (0.1, 1.55)], 0.015),
    oeffnung("vorn", -2.8, -1.9, 0.01, [(0.55, 0.77), (0.9, 0.765), (0.9, 0.62), (0.58, 0.61)], 0.015, "schwarzglanz"),
    oeffnung("vorn", -2.8, -1.9, 0.08, [(-0.52, 0.7), (0.52, 0.7), (0.56, 0.44), (-0.56, 0.44)], 0.02),
    oeffnung("vorn", -2.8, -1.7, None, [(-0.6, 0.38), (0.6, 0.38), (0.64, 0.2), (-0.64, 0.2)], 0.02),
], anbauteile)
