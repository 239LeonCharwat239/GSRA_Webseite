# Audi 90 quattro IMSA GTO (1989)
# Maße aus Foto (Bilder der Simulation) über Reifen und Serienkarosserie abgeschätzt: Länge 4,6 m, Breite 2,03 m, Radstand 2,58 m.
# Kastenform: schmale serienmäßige Kabine auf einem durchgehend breiten Unterbau mit senkrechten Flanken, flache Haube, aufrechter
# Grill mit Leuchten in einem Band, darunter ein Kasten mit zwei Kühlöffnungen, Rippen hinter dem Stoßfänger, Radscheiben,
# Auspuff aus der rechten Flanke, Bügelspoiler auf dem Heckdeckel.
from tourenwagen import TEILE, auf_laenge, oeffnung, rennteile, streifen, tourenwagen, waben

BAND = [(-0.76, 0.8), (0.76, 0.8), (0.78, 0.68), (-0.78, 0.68)]
GRILL = [(-0.38, 0.79), (0.38, 0.79), (0.36, 0.69), (-0.36, 0.69)]
KUEHLER = [(0.1, 0.52), (0.66, 0.52), (0.66, 0.3), (0.1, 0.3)]
FORM = {
    "schweller": [(2.24, 0.9, 0.16), (2.08, 0.95, 0.11), (1.8, 0.965, 0.1), (0.85, 0.96, 0.1), (-0.9, 0.96, 0.1), (-1.75, 0.965, 0.12), (-2.1, 0.94, 0.22), (-2.3, 0.9, 0.3)],
    "taille": [(2.24, 0.0), (-2.3, 0.0)],
    "breit": [(2.24, 0.91, 0.42), (2.08, 0.955, 0.43), (1.85, 0.972, 0.47), (1.33, 0.975, 0.54), (0.95, 0.975, 0.55), (0.0, 0.972, 0.55), (-0.95, 0.975, 0.57), (-1.335, 0.975, 0.58), (-1.8, 0.97, 0.58), (-2.1, 0.95, 0.58), (-2.3, 0.91, 0.58)],
    "schulter": [(2.24, 0.88, 0.63), (2.08, 0.925, 0.69), (1.85, 0.945, 0.745), (1.33, 0.95, 0.775), (0.95, 0.948, 0.775), (0.4, 0.94, 0.765), (0.0, 0.938, 0.765), (-0.6, 0.94, 0.785), (-0.95, 0.948, 0.8), (-1.335, 0.95, 0.81), (-1.8, 0.94, 0.805), (-2.1, 0.92, 0.795), (-2.3, 0.885, 0.78)],
    "guertel": [(2.24, 0.74, 0.79), (2.08, 0.75, 0.812), (1.85, 0.76, 0.828), (1.33, 0.765, 0.852), (1.0, 0.77, 0.87), (0.6, 0.772, 0.885), (0.0, 0.775, 0.9), (-0.6, 0.772, 0.915), (-1.335, 0.765, 0.935), (-1.8, 0.75, 0.94), (-2.3, 0.735, 0.935)],
    "dach": [(2.24, 0.45, 0.805), (2.08, 0.46, 0.828), (1.85, 0.47, 0.848), (1.33, 0.5, 0.875), (1.0, 0.62, 0.893), (0.6, 0.615, 1.06), (0.2, 0.6, 1.23), (-0.2, 0.592, 1.29), (-0.7, 0.58, 1.28), (-1.1, 0.565, 1.19), (-1.5, 0.55, 1.01), (-1.9, 0.54, 0.955), (-2.3, 0.53, 0.945)],
    "mitte": [(2.24, 0.81), (2.08, 0.834), (1.85, 0.855), (1.33, 0.884), (1.0, 0.905), (0.6, 1.075), (0.2, 1.255), (-0.2, 1.318), (-0.7, 1.305), (-1.1, 1.21), (-1.5, 1.018), (-1.9, 0.96), (-2.3, 0.95)],
}
FENSTER = [([(0.68, 0.905), (0.22, 1.19), (-0.06, 1.235), (-0.24, 1.24), (-0.26, 0.93)], 0.42, 1.3), ([(-0.32, 1.24), (-0.72, 1.225), (-0.9, 1.17), (-1.0, 0.96), (-0.32, 0.935)], 0.42, 1.3), ([(-0.97, 1.13), (-1.26, 0.97), (-1.05, 0.958)], 0.42, 1.3)]
RAND = [(0.8, 0.89), (0.24, 1.215), (-0.05, 1.262), (-0.74, 1.25), (-0.98, 1.165), (-1.36, 0.965), (-0.9, 0.94), (-0.3, 0.915)]


def anbauteile(a):
    rennteile(a, {**TEILE, "scheibe": (0.64, 0.9, 1.0), "splitter": (0.95, 1.85), "splitter_z": 0.09, "splitter_vor": 0.03, "splitter_hoch": 0.2, "schweller": (0.985, 0.92, -0.93, 0.09, 0.11), "fluegel": None, "spiegel": (0.92, 0.6, 0.97), "spiegel_fuss": (0.78, 0.62, 0.93),
                  "wischer": [(0.05, 0.99), (0.03, 0.75), (0.0, 0.45)], "diffusor": (-1.85, -2.2, 0.55, 0.22, (0.2, 0.42))})
    # Leuchtenband: Grill in der Mitte, rechteckige Leuchten außen
    waben(a, GRILL, 0.02, 1, 0.03)
    for x0, x1 in ((0.42, 0.57), (0.59, 0.73)):
        a.auflegen([(x0, 0.785), (x1, 0.785), (x1, 0.7), (x0, 0.7)], "vorn", 0.008, "metall", 1, 0.004, True, 0.05)
        a.auflegen([(x0 + 0.015, 0.772), (x1 - 0.015, 0.772), (x1 - 0.015, 0.713), (x0 + 0.015, 0.713)], "vorn", 0.005, "led", 1, 0.004, True, 0.05)
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in KUEHLER][::s], 0.06, 1, 0.026)
    # senkrechte Entlüftungsrippen an den Ecken
    for k in range(4):
        y = 2.0 - k * 0.055
        a.platte([(y, 0.3), (y - 0.022, 0.3), (y - 0.022, 0.56), (y, 0.56)], "seite", a.haut_x(y - 0.011, 0.44) - 0.004, a.haut_x(y - 0.011, 0.44) + 0.003, "schwarz", 0.0, True)
    # Auspuff aus der rechten Flanke
    x = a.haut_x(0.35, 0.22)
    a.rohr([(x - 0.1, 0.35, 0.22), (x + 0.045, 0.33, 0.22)], 0.062, "dunkelmetall", 22, True)
    a.rohr([(x - 0.1, 0.35, 0.22), (x + 0.047, 0.33, 0.22)], 0.052, "schwarz", 22, True)
    # Bügelspoiler: Blatt auf dem Heckdeckel mit zwei Holmen und Endstücken
    z = a.haut_z(0.0, -2.1)
    for h in (0.1, 0.2):
        a.fluegel(0.74, -2.03, z + h, 0.17, -0.12, "lack", 0.06, 0.07, 0.0)
    a.platte([(-1.97, z - 0.03), (-2.0, z + 0.23), (-2.22, z + 0.245), (-2.24, z - 0.03)], "seite", 0.735, 0.752, "lack", 0.004, True)
    for s in (0.25,):
        a.platte([(-2.05, z - 0.03), (-2.06, z + 0.2), (-2.16, z + 0.2), (-2.17, z - 0.03)], "seite", s - 0.006, s + 0.006, "lack", 0.0, True)
    # Heck: durchgehendes Leuchtenband, Fuge über dem Stoßfänger, Gitter unten
    for x in (0.3, 0.45, 0.6):
        streifen(a, [(x, 0.73), (x + 0.12, 0.73)], 0.085, "vorn", 0.004, "rot", -1, True)
    streifen(a, [(-0.88, 0.6), (0.88, 0.6)], 0.008, "vorn", -0.0015, "schwarz", -1)
    a.kasten(0.35, 0.39, a.haut_y(0.37, 0.4, -1) - 0.04, a.haut_y(0.37, 0.4, -1) + 0.02, 0.375, 0.425, "rot", 0.004)


AUTO = tourenwagen([
    oeffnung("vorn", 1.4, 2.7, 0.012, BAND, 0.008, "schwarzglanz"),
    oeffnung("vorn", 1.4, 2.7, 0.03, GRILL, 0.01),
    oeffnung("vorn", 1.4, 2.7, 0.08, KUEHLER, 0.015),
    oeffnung("vorn", 1.3, 2.7, 0.05, [(0.73, 0.5), (0.85, 0.5), (0.85, 0.34), (0.73, 0.34)], 0.015),
    oeffnung("seite", 0.6, 1.3, 0.08, [(-0.72, 0.7), (-0.5, 0.62), (-0.72, 0.5)], 0.01),
    oeffnung("vorn", -2.7, -1.6, 0.01, [(-0.8, 0.79), (0.8, 0.79), (0.8, 0.67), (-0.8, 0.67)], 0.01, "rotglas"),
    oeffnung("vorn", -2.7, -1.7, 0.03, [(-0.74, 0.44), (0.74, 0.44), (0.78, 0.26), (-0.78, 0.26)], 0.03, "schwarz"),
], anbauteile, FORM, {"vorn": (0.83, 1.29, 0.335, 0.3), "hinten": (0.83, -1.29, 0.335, 0.3), "halb": 2.3, "felge": 13}, FENSTER, RAND, (-0.9, -1.48, 0.53, 0.52), (-0.18, -0.92),
    {"laengs": auf_laenge(1.29, 2.25, 2.3), "breit": (0.7, 1.13), "hoch": [(-9, -9), (0.8, 0.8), (1.32, 1.36), (9, 9.04)]},
    kante={"schweller": 0.8, "schulter": 0.75, "guertel": 0.75, "dach": 0.55}, woelbung={"bug": 0.06, "bug_ab": 1.9, "bug_weite": 0.4, "heck": 0.04, "heck_ab": -1.9, "heck_weite": 0.4, "heck_neigung": 0.02})
