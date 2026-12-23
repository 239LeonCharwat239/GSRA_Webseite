# Acura ARX-06 (GTP)
# Form aus den Bildern der Simulation: scharf geschnittene Schnabelnase, Leuchten als schräge Reihe von innen unten nach
# außen oben, tief eingezogene Flanke, Leuchtband am Heck.
from prototypen import grundteile, oeffnung, prototyp, streifen, waben

LAMPE = [(0.5, 0.405), (0.93, 0.605), (0.95, 0.5), (0.88, 0.42), (0.56, 0.32), (0.5, 0.33)]
MAUL = [(-0.44, 0.27), (0.0, 0.3), (0.44, 0.27), (0.62, 0.14), (-0.62, 0.14)]
HECK = [(-0.86, 0.6), (0.86, 0.6), (0.9, 0.3), (-0.9, 0.3)]


def anbauteile(a):
    grundteile(a, {"finne": [(-0.7, 1.05), (-1.4, 0.88), (-2.1, 0.7), (-2.44, 0.62), (-2.44, 1.09), (-2.2, 1.13), (-1.0, 1.13)], "fluegel": (-2.16, 1.0, 0.3, "lack"), "hutze": (0.15, 1.14), "balken": 0.76, "stuetzen": (0.26,)})
    for k in range(5):  # Leuchtenreihe: fünf geschliffene Felder
        x, z = 0.545 + k * 0.078, 0.372 + k * 0.034
        a.auflegen([(x, z + 0.028), (x + 0.058, z + 0.05), (x + 0.05, z - 0.004), (x + 0.004, z - 0.02)], "vorn", 0.012, "led", 1, 0.004, True, 0.05)
    streifen(a, [(0.51, 0.335), (0.7, 0.378), (0.9, 0.445)], 0.01, "vorn", 0.008, "led", 1, True)
    waben(a, MAUL, 0.09, 1, 0.034)
    waben(a, HECK, 0.05, -1, 0.045)


AUTO = prototyp([
    oeffnung("vorn", 1.9, 2.8, 0.13, MAUL, 0.015),
    oeffnung("vorn", 1.7, 2.8, 0.028, LAMPE, 0.008),
    oeffnung("vorn", 1.7, 2.8, 0.1, [(0.7, 0.33), (0.9, 0.38), (0.91, 0.18), (0.72, 0.16)], 0.015),
    oeffnung("seite", 0.6, 1.3, 0.12, [(0.55, 0.57), (-0.3, 0.5), (-0.05, 0.4), (0.46, 0.26)], 0.02),
    oeffnung("vorn", -2.8, -2.0, 0.07, HECK, 0.02),
], anbauteile, {
    "taille": [(2.52, 0.0), (1.3, 0.0), (0.7, 0.08), (0.0, 0.12), (-0.6, 0.09), (-1.15, 0.0), (-2.52, 0.0)],
}, kante={"schweller": 0.8, "schulter": 0.85, "kamm": 0.8, "guertel": 0.3, "dach": 0.75},
    woelbung={"bug": 0.4, "bug_hoch": 1.6, "bug_ab": 1.9, "bug_weite": 0.6, "heck": 0.05, "heck_ab": -2.1})
