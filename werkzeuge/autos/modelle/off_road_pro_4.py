# Off-Road Pro 4 (Allradantrieb)
# Rundere Front mit hohem trapezförmigem Kühler und großen angedeuteten Leuchten. Form aus den Bildern der Simulation.
from bausteine import oeffnung, streifen, waben
from offroad import PLAN, gelaendewagen

GRILL = [(-0.42, 0.92), (0.42, 0.92), (0.5, 0.84), (0.42, 0.73), (-0.42, 0.73), (-0.5, 0.84)]
LAMPE = [(0.56, 0.93), (0.78, 0.95), (0.93, 0.98), (0.95, 0.86), (0.8, 0.8), (0.58, 0.8)]


def gesicht(a):
    waben(a, GRILL, 0.03, 1, 0.034)
    for z in (0.86, 0.79):
        streifen(a, [(-0.45, z), (0.45, z)], 0.02, "vorn", 0.012, "dunkelmetall", 1)
    streifen(a, [(0.6, 0.9), (0.78, 0.92), (0.9, 0.945)], 0.018, "vorn", 0.006, "led", 1, True)
    streifen(a, [(0.6, 0.835), (0.78, 0.835), (0.9, 0.88)], 0.012, "vorn", 0.006, "ledgelb", 1, True)


# Haube und Kotflügel fallen nach vorn runder ab als beim Pro 2
L = PLAN["linien"]
RUND = {n: [(y, x * (0.95 if y > 2.2 else 1.0), z - (0.075 if y > 2.2 else 0.045 if y > 2.0 else 0.0)) for y, x, z in L[n]] for n in ("breit", "schulter", "guertel", "dach")}
RUND["mitte"] = [(y, z - (0.075 if y > 2.2 else 0.045 if y > 2.0 else 0.0)) for y, z in L["mitte"]]
AUTO = gelaendewagen(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.045, GRILL, 0.02), oeffnung("vorn", 1.2, 2.7, 0.012, LAMPE, 0.015, "schwarzglanz")], RUND)
