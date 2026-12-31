# NASCAR der vierten Generation, Chevrolet Monte Carlo 2003
# Gesicht aus den Bildern der Simulation: hohe stumpfe Nase, flacher Grill auf der Oberseite, lange schmale Leuchten mit rotem
# Feld außen, seitlich je ein Schacht mit senkrechten Stegen. Heck: dunkle Felder mit je zwei runden Lampen übereinander.
from formen import kreis
from nascar_gen4 import GEN4, bogenspoiler, gen4, oeffnung, streifen, waben

GRILL = [(-0.33, 0.575), (0.33, 0.575), (0.35, 0.55), (0.29, 0.508), (0.2, 0.496), (-0.2, 0.496), (-0.29, 0.508), (-0.35, 0.55)]
LAMPE = [(0.41, 0.49), (0.5, 0.478), (0.62, 0.488), (0.74, 0.515), (0.82, 0.565), (0.835, 0.61), (0.8, 0.635), (0.71, 0.63), (0.58, 0.592), (0.47, 0.54)]
ROT = [(0.765, 0.532), (0.815, 0.568), (0.828, 0.608), (0.798, 0.628), (0.76, 0.628), (0.775, 0.58)]
SCHACHT = [(0.43, 0.315), (0.62, 0.32), (0.63, 0.185), (0.44, 0.18)]
HECK = [(0.5, 0.86), (0.7, 0.845), (0.77, 0.8), (0.79, 0.66), (0.765, 0.56), (0.7, 0.535), (0.54, 0.54), (0.5, 0.58)]
MITTE = [(-0.235, 0.315), (0.235, 0.315), (0.235, 0.255), (-0.235, 0.255)]

ohne = lambda name, ab: [p for p in GEN4["linien"][name] if p[0] < ab]
LINIEN = {
    **GEN4["linien"],
    "breit": [(2.3, 0.865, 0.29), (2.2, 0.905, 0.33), (2.05, 0.932, 0.38), *ohne("breit", 2.0)],
    "schulter": [(2.3, 0.82, 0.42), (2.2, 0.85, 0.485), (2.05, 0.868, 0.565), (1.85, 0.882, 0.655), *ohne("schulter", 1.8)],
    "guertel": [(2.3, 0.62, 0.465), (2.2, 0.66, 0.535), (2.05, 0.68, 0.61), (1.85, 0.69, 0.69), *ohne("guertel", 1.8)],
    "dach": [(2.3, 0.34, 0.478), (2.2, 0.36, 0.555), (2.05, 0.38, 0.626), (1.85, 0.4, 0.706), *ohne("dach", 1.8)],
    "mitte": [(2.3, 0.482), (2.2, 0.561), (2.05, 0.634), (1.85, 0.716), *ohne("mitte", 1.8)],
}


def gesicht(a):
    waben(a, GRILL, 0.032, 1, 0.017, 0.0018)
    for x in (-0.2, -0.07, 0.07, 0.2):
        streifen(a, [(x, 0.5), (x, 0.57)], 0.007, "vorn", 0.022, "dunkelmetall")
    a.auflegen(ROT, "vorn", 0.002, "rot", 1, 0.003, True, 0.03)
    for x, z, r in ((0.52, 0.522, 0.026), (0.62, 0.546, 0.036), (0.71, 0.572, 0.032)):
        a.auflegen(kreis(x, z, r, 18), "vorn", 0.002, "schwarzglanz", 1, 0.003, True, 0.03)
        a.auflegen(kreis(x, z, r * 0.78, 16), "vorn", 0.0005, "led" if r > 0.03 else "reflektor", 1, 0.003, True, 0.03)
    # Schächte außen: heller Rahmen, senkrechte Stege; Mitte: Schlitz mit Platte darunter
    streifen(a, [*SCHACHT, SCHACHT[0]], 0.009, "vorn", -0.002, "metall", 1, True)
    for k in range(1, 4):
        x = 0.435 + k * 0.048
        streifen(a, [(x, 0.31), (x + 0.004, 0.19)], 0.006, "vorn", 0.004, "metall", 1, True)
    streifen(a, [(-0.24, 0.284), (-0.24, 0.317), (0.24, 0.317), (0.24, 0.284)], 0.008, "vorn", -0.002, "metall")
    streifen(a, [(0.0, 0.312), (0.0, 0.258)], 0.008, "vorn", 0.004, "metall")
    streifen(a, [(-0.24, 0.215), (0.24, 0.215)], 0.078, "vorn", -0.003, "schwarz")
    # Heck: dunkle gerundete Felder, je zwei runde Lampen übereinander
    for z, r in ((0.79, 0.056), (0.664, 0.054)):
        a.auflegen(kreis(0.64, z, r, 24), "vorn", 0.0015, "rot", -1, 0.004, True, 0.03)
        a.auflegen(kreis(0.64, z, r * 0.5, 18), "vorn", -0.001, "rotglas", -1, 0.004, True, 0.03)
    streifen(a, [(-0.42, 0.565), (0.42, 0.565)], 0.007, "vorn", -0.002, "schwarz", -1)
    bogenspoiler(a, -2.5, -2.25, 0.79, 0.135, 0.045, (-0.62, -0.4, -0.14, 0.14, 0.4, 0.62))


# hinteres Seitenfenster kürzer und runder als beim Taurus, breitere Säule dahinter
OEFFNUNGEN = [GEN4["oeffnungen"][0], {**GEN4["oeffnungen"][1], "umrisse": [*GEN4["oeffnungen"][1]["umrisse"][:3], ([(-0.655, 1.18), (-0.86, 1.158), (-1.06, 1.085), (-1.19, 0.99), (-1.2, 0.935), (-1.13, 0.905), (-0.665, 0.885)], "seite", 0.42, 1.3)]}]
AUTO = gen4(gesicht, [oeffnung("vorn", 1.4, 2.8, 0.04, GRILL, 0.012), oeffnung("vorn", 1.2, 2.8, 0.004, LAMPE, 0.014, "reflektor"), oeffnung("vorn", 1.2, 2.8, 0.035, SCHACHT, 0.006), oeffnung("vorn", 1.4, 2.8, 0.04, MITTE, 0.005), oeffnung("vorn", -3.0, -2.2, 0.004, HECK, 0.03, "schwarzglanz")],
            linien=LINIEN, oeffnungen=OEFFNUNGEN)
