# Porsche 718 Cayman GT4 Clubsport
# Länge 4456 mm, Breite 1778 mm, Radstand 2456 mm. Form aus Fotos und dem Bild der Simulation: schmaler als der 911, Motor in
# der Mitte (kurzes Heck), Leuchten als liegende Tropfen, zwei große Einlässe außen, hoher schmaler Einlass hinter der Tür.
from bausteine import oeffnung, rennteile, serie, streifen, waben
from formen import auspuff, kreis
from originale import ORIGINALE

SCHMAL = 0.69  # so viel schmaler ist der Cayman ab x = 0,6 m


def quer(umriss):
    """Umriss in echten Maßen → Maße der Vorlage (die Abbildung staucht ihn wieder zurück)"""
    return [((x / abs(x or 1)) * (0.6 + (abs(x) - 0.6) / SCHMAL) if abs(x) > 0.6 else x, z) for x, z in umriss]


LAMPE = quer([(0.495, 0.505), (0.54, 0.585), (0.64, 0.668), (0.745, 0.705), (0.81, 0.672), (0.8, 0.59), (0.73, 0.525), (0.6, 0.49)])
ECKE = quer([(0.455, 0.37), (0.72, 0.405), (0.795, 0.36), (0.755, 0.215), (0.52, 0.185)])
MITTE = [(-0.37, 0.305), (0.37, 0.305), (0.41, 0.165), (-0.41, 0.165)]
TEILE = {
    "scheibe": (0.7, 0.8, 0.94), "splitter": (0.97, 1.86), "splitter_z": 0.1, "splitter_vor": 0.03, "canards": [], "schweller": (0.985, 1.0, -0.68), "kaefig": (0.92, -0.42, -1.3), "antenne": (-0.72, -0.28),
    "spiegel": (0.985, 0.56, 0.925), "spiegel_fuss": (0.84, 0.6, 0.8), "wischer": [(0.05, 0.88), (0.03, 0.62), (0.0, 0.34)], "diffusor": (-1.6, -2.24, 0.62, 0.24, (0.2, 0.42)),
    "fluegel": (-1.82, 1.2, 0.36, 0.9, (-1.98, 0.93), 0.42, 0.11), "stuetzen": "unten",
}


def anbauteile(a):
    rennteile(a, TEILE)
    waben(a, MITTE, 0.05, 1, 0.032)
    waben(a, ECKE, 0.06, 1, 0.032)
    waben(a, [(-x, z) for x, z in ECKE[::-1]], 0.06, 1, 0.032)
    # Leuchten: Linse mit vier Lichtpunkten
    for x, z, r in ((0.7, 0.6, 0.05),):
        a.auflegen(kreis(x, z, r, 20), "vorn", 0.028, "metall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(x, z, r * 0.8, 20), "vorn", 0.024, "schwarzglanz", 1, 0.004, True, 0.05)
    for dx, dz in ((-0.045, 0.04), (0.05, 0.04), (-0.045, -0.04), (0.05, -0.04)):
        a.auflegen(kreis(0.7 + dx, 0.6 + dz, 0.012, 8), "vorn", 0.018, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.003, "glas", 1, 0.004, True, 0.05)
    for x, y in ((0.34, 2.02), (0.6, 1.02)):
        a.niete(x, y, 0.016, "dunkelmetall")
    a.rohr([(-0.3, 2.22, 0.41), (-0.3, 2.31, 0.395), (-0.34, 2.31, 0.395), (-0.34, 2.22, 0.41)], 0.006, "rot", 6)
    # Heck: Abrisskante, Lichtband mit breiten Enden, zwei Endrohre in der Mitte
    streifen(a, [(-0.5, 0.768), (0.5, 0.768)], 0.01, "vorn", 0.006, "rot", -1)
    for z in (0.745, 0.7):
        streifen(a, [(0.57, z), (0.72, z - 0.004), (0.88, z - 0.022)], 0.012, "vorn", 0.006, "rot", -1, True)
    auspuff(a, 0.075, a.haut_y(0.08, 0.3, -1) - 0.03, 0.3, 0.046)
    a.kasten(-0.03, 0.03, a.haut_y(0.0, 0.42, -1) - 0.02, a.haut_y(0.0, 0.42, -1) + 0.03, 0.4, 0.45, "rot", 0.004)


AUTO = serie(ORIGINALE["porsche-992-gt3r"], (0, 1, 2, 3, 4, 5, 6, 7, 8, 13, 14, 15, 16, 17, 18, 19, 20, 21), [
    oeffnung("vorn", 1.5, 2.7, 0.003, [(-0.97, 0.15), (0.97, 0.15), (0.97, 0.08), (-0.97, 0.08)], 0.01, "karbon"),
    oeffnung("vorn", 1.8, 2.7, 0.1, MITTE, 0.03),
    oeffnung("vorn", 1.5, 2.7, 0.09, ECKE, 0.03),
    oeffnung("vorn", 1.2, 2.7, 0.04, LAMPE, 0.03),
    # schmaler Luftaustritt vorn in der Haube
    oeffnung("oben", 0.3, 1.2, 0.03, [(-0.3, 2.07), (0.3, 2.07), (0.33, 2.03), (-0.33, 2.03)], 0.012),
    oeffnung("seite", 0.6, 1.3, 0.1, [(-0.4, 0.725), (-0.52, 0.735), (-0.565, 0.6), (-0.56, 0.44), (-0.5, 0.43), (-0.47, 0.58)], 0.025),
    oeffnung("vorn", -2.7, -1.5, 0.014, [(-0.94, 0.73), (-0.56, 0.785), (-0.46, 0.785), (0.46, 0.785), (0.56, 0.785), (0.94, 0.73), (0.93, 0.645), (0.56, 0.675), (0.47, 0.75), (-0.47, 0.75), (-0.56, 0.675), (-0.93, 0.645)], 0.015, "rotglas"),
    oeffnung("vorn", -2.7, -1.7, 0.005, [(-0.62, 0.4), (0.62, 0.4), (0.78, 0.17), (-0.78, 0.17)], 0.03, "karbon"),
    oeffnung("vorn", -2.7, -1.5, 0.045, [(0.78, 0.5), (0.93, 0.545), (0.94, 0.35), (0.83, 0.33)], 0.02),
], {"laengs": [(-9, -8.79), (-2.32, -2.11), (-1.5, -1.5), (0.2, 0.2), (0.98, 0.932), (1.87, 1.822), (2.31, 2.32), (9, 9.01)],
    "hoch": [(-9, -8.99), (0.8, 0.805), (1.26, 1.225), (9, 8.965)], "breit": (0.6, SCHMAL)},
    {"vorn": (0.745, 1.392, 0.325, 0.265), "hinten": (0.738, -1.067, 0.345, 0.285), "halb": 2.25, "felge": 3}, anbauteile=anbauteile)
