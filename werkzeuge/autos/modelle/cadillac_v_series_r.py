# Cadillac V-Series.R (GTP)
# Form aus den Bildern der Simulation: spitze Keilnase, senkrechte Lichtklingen ganz außen, davor kleine schräge Leuchten,
# senkrechte Rückleuchten, hohe Finne.
from prototypen import grundteile, leuchtpunkte, oeffnung, prototyp, streifen, waben

LAMPE = [(0.6, 0.47), (0.86, 0.575), (0.87, 0.5), (0.72, 0.4), (0.6, 0.39)]
KLINGE = [(0.9, 0.64), (0.95, 0.655), (0.955, 0.24), (0.89, 0.22)]
MAUL = [(-0.4, 0.25), (0.4, 0.25), (0.56, 0.14), (-0.56, 0.14)]
HECK = [(-0.8, 0.6), (0.8, 0.6), (0.84, 0.3), (-0.84, 0.3)]


def anbauteile(a):
    grundteile(a, {"finne": [(-0.7, 1.05), (-1.4, 0.88), (-2.1, 0.7), (-2.44, 0.62), (-2.44, 1.12), (-2.2, 1.15), (-1.0, 1.13)], "fluegel": (-2.16, 1.02, 0.3, "lack"), "hutze": (0.16, 1.14), "leit": ((1.02, 0.6), (0.88, 0.54))})
    streifen(a, [(0.925, 0.25), (0.927, 0.62)], 0.022, "vorn", 0.008, "led", 1, True)
    leuchtpunkte(a, ((0.66, 0.445), (0.735, 0.475), (0.81, 0.51)), 0.019)
    waben(a, MAUL, 0.09, 1, 0.034)
    waben(a, HECK, 0.05, -1, 0.045)
    streifen(a, [(0.93, 0.34), (0.925, 0.74)], 0.024, "vorn", 0.004, "rot", -1, True)
    streifen(a, [(0.87, 0.5), (0.865, 0.74)], 0.014, "vorn", 0.004, "rot", -1, True)


AUTO = prototyp([
    oeffnung("vorn", 1.9, 2.8, 0.13, MAUL, 0.02),
    oeffnung("vorn", 1.7, 2.8, 0.03, LAMPE, 0.01),
    oeffnung("vorn", 1.7, 2.8, 0.022, KLINGE, 0.008),
    oeffnung("vorn", 1.7, 2.8, 0.09, [(0.62, 0.32), (0.84, 0.36), (0.85, 0.2), (0.64, 0.17)], 0.015),
    oeffnung("seite", 0.6, 1.3, 0.1, [(0.52, 0.55), (0.0, 0.42), (0.1, 0.26), (0.46, 0.24)], 0.02),
    oeffnung("vorn", -2.8, -2.0, 0.07, HECK, 0.03),
    oeffnung("vorn", -2.8, -2.1, 0.012, [(0.845, 0.765), (0.965, 0.765), (0.97, 0.32), (0.895, 0.32)], 0.01, "rotglas"),
], anbauteile, {
    "dach": [(2.52, 0.2, 0.285), (2.4, 0.2, 0.36), (2.2, 0.21, 0.455), (1.95, 0.23, 0.528), (1.7, 0.27, 0.575), (1.4, 0.33, 0.614), (1.12, 0.42, 0.655), (0.92, 0.455, 0.742), (0.6, 0.455, 0.875), (0.25, 0.44, 0.972), (-0.1, 0.425, 1.008), (-0.5, 0.4, 0.998),
             (-0.9, 0.35, 0.952), (-1.35, 0.28, 0.868), (-1.7, 0.22, 0.79), (-2.1, 0.15, 0.69), (-2.52, 0.1, 0.6)],
}, kante={"schweller": 0.8, "schulter": 0.8, "kamm": 0.75, "guertel": 0.35, "dach": 0.7},
    woelbung={"bug": 0.4, "bug_hoch": 1.5, "bug_ab": 1.9, "bug_weite": 0.6, "heck": 0.05, "heck_ab": -2.1})
