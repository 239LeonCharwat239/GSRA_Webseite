# Subaru WRX STI (Rallycross)
# Viertürige Limousine, Radstand 2,65 m, Länge rund 4,60 m; Verbreiterungen und Höhe aus den Bildern der Simulation (Maße des
# Serienwagens aus eigenem Wissen). Sechseck-Grill, scharf geschnittene Leuchten, Lufthutze auf der Haube, hoher Heckflügel.
from rallye import HOCH, dachhutze, doppelfluegel, haubenhutze, rallyeteile, schmutzfaenger, waben
from tourenwagen import oeffnung, streifen, tourenwagen

GRILL = [(-0.31, 0.635), (0.31, 0.635), (0.37, 0.565), (0.28, 0.48), (-0.28, 0.48), (-0.37, 0.565)]
MAUL = [(-0.52, 0.41), (0.52, 0.41), (0.6, 0.2), (-0.6, 0.2)]
LAMPE = [(0.42, 0.645), (0.58, 0.675), (0.8, 0.735), (0.885, 0.735), (0.87, 0.655), (0.7, 0.6), (0.62, 0.545), (0.52, 0.55)]
SEITE = [(0.65, 0.47), (0.87, 0.5), (0.9, 0.28), (0.7, 0.24)]


def anbauteile(a):
    rallyeteile(a, kaefig=(0.95, -0.35, -1.25))
    waben(a, GRILL, 0.035, 1, 0.026)
    waben(a, MAUL, 0.07, 1, 0.034)
    streifen(a, [(-0.33, 0.565), (0.33, 0.565)], 0.022, "vorn", 0.014, "metall", 1)
    streifen(a, [(0.83, 0.71), (0.7, 0.665), (0.6, 0.6), (0.68, 0.605)], 0.014, "vorn", 0.01, "led", 1, True)
    for x, z in ((0.56, 0.625), (0.79, 0.69)):
        a.auflegen([(x - 0.035, z - 0.024), (x + 0.035, z - 0.01), (x + 0.03, z + 0.024), (x - 0.03, z + 0.012)], "vorn", 0.012, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    haubenhutze(a, 1.32, 1.02, 0.24, 0.07)
    dachhutze(a)
    schmutzfaenger(a)
    doppelfluegel(a, -1.98, 1.32, 0.76, 0.26, [(0.42, -1.98, 1.03)])
    # C-förmige Rückleuchten
    streifen(a, [(0.52, 0.93), (0.8, 0.915), (0.82, 0.83), (0.58, 0.82)], 0.02, "vorn", 0.004, "rot", -1, True)


AUTO = tourenwagen([
    oeffnung("vorn", 1.4, 2.7, 0.05, GRILL, 0.02), oeffnung("vorn", 1.4, 2.7, 0.09, MAUL, 0.02), oeffnung("vorn", 1.3, 2.7, 0.025, LAMPE, 0.012), oeffnung("vorn", 1.3, 2.7, 0.05, SEITE, 0.02),
    oeffnung("oben", 0.5, 1.3, 0.03, [(0.32, 1.42), (0.56, 1.4), (0.58, 1.24), (0.34, 1.26)], 0.02),
    oeffnung("vorn", -2.7, -1.6, 0.012, [(0.46, 0.955), (0.84, 0.94), (0.85, 0.795), (0.54, 0.79)], 0.02, "rotglas"),
    oeffnung("vorn", -2.7, -1.8, 0.02, [(-0.27, 0.72), (0.27, 0.72), (0.24, 0.6), (-0.24, 0.6)], 0.02, "mulde", "mulde"),
    oeffnung("vorn", -2.7, -1.7, 0.03, [(-0.7, 0.44), (0.7, 0.44), (0.76, 0.26), (-0.76, 0.26)], 0.03, "karbon"),
], anbauteile, None, {"vorn": (0.83, 1.325, 0.33, 0.235), "hinten": (0.83, -1.325, 0.33, 0.235), "halb": 2.3, "felge": 4},
    abbild={"laengs": [(-9, -8.99), (-1.335, -1.325), (1.33, 1.325), (9, 8.995)], "hoch": [(-9, -9 + HOCH), (0.95, 0.95 + HOCH), (1.33, 1.42), (9, 9.09)]})
