# Porsche 963 (GTP)
# Form aus den Bildern der Simulation: flache Nase zwischen hohen Kotflügeln, je vier Leuchtpunkte in dunklen Feldern,
# durchgehendes rotes Leuchtband am Heck, hohe Finne in Wagenfarbe, Flügel mit großen Endplatten.
from prototypen import grundteile, leuchtpunkte, oeffnung, prototyp, streifen, waben

LAMPE = [(0.6, 0.5), (0.9, 0.565), (0.925, 0.52), (0.9, 0.4), (0.68, 0.365), (0.6, 0.4)]
MAUL = [(-0.62, 0.285), (0.62, 0.285), (0.66, 0.14), (-0.66, 0.14)]
HECK = [(-0.92, 0.6), (0.92, 0.6), (0.94, 0.3), (-0.94, 0.3)]


def anbauteile(a):
    grundteile(a, {"finne": [(-0.7, 1.05), (-1.4, 0.88), (-2.1, 0.7), (-2.42, 0.62), (-2.42, 1.08), (-2.2, 1.12), (-1.2, 1.12), (-0.9, 1.1)], "fluegel": (-2.16, 1.0, 0.3, "lack"), "hutze": (0.17, 1.14), "balken": 0.755})
    leuchtpunkte(a, ((0.68, 0.475), (0.79, 0.5), (0.7, 0.415), (0.81, 0.44)), 0.024)
    streifen(a, [(0.62, 0.35), (0.92, 0.375)], 0.008, "vorn", 0.0, "led", 1, True)
    waben(a, MAUL, 0.09, 1, 0.034)
    for x in (0.22,):
        a.kasten(x - 0.008, x + 0.008, a.haut_y(x, 0.24) - 0.1, a.haut_y(x, 0.24) - 0.02, 0.13, 0.29, "karbon", 0.0, True)
    waben(a, HECK, 0.05, -1, 0.045)


AUTO = prototyp([
    oeffnung("vorn", 1.9, 2.8, 0.13, MAUL, 0.02),
    oeffnung("vorn", 1.7, 2.8, 0.03, LAMPE, 0.02),
    oeffnung("seite", 0.6, 1.3, 0.1, [(0.5, 0.5), (0.1, 0.47), (0.02, 0.3), (0.42, 0.28)], 0.03),
    oeffnung("vorn", -2.8, -2.0, 0.07, HECK, 0.03),
], anbauteile)
