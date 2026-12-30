# Dirt Mini Stock (auch die Fassung für Asphalt)
# Kompaktes kantiges Stufenheck der Achtziger mit Vierzylinder, Radstand rund 2,55 m, Länge rund 4,5 m (eigenes Wissen): steile
# Front mit kleinem Grill und runden Zusatzleuchten in der Schürze, Hutze auf der Haube, schwarze Räder.
from bausteine import oeffnung, serie, streifen, waben
from dirt import street
from formen import kreis
from rallye import haubenhutze

GRILL = [(-0.2, 0.53), (0.2, 0.53), (0.18, 0.46), (-0.18, 0.46)]


def gesicht(a):
    waben(a, GRILL, 0.02, 1, 0.024)
    a.platte([(-0.78, 2.46), (0.78, 2.46), (0.9, 2.3), (0.94, 1.85), (-0.94, 1.85), (-0.9, 2.3)], "oben", 0.13, 0.27, "schwarz", 0.02)
    a.auflegen(kreis(0.48, 0.34, 0.05, 20, 1.0), "vorn", 0.003, "metall", 1, 0.004, True, 0.05)
    haubenhutze(a, 1.5, 1.02, 0.24, 0.05)
    streifen(a, [(0.34, 0.85), (0.8, 0.845)], 0.09, "vorn", 0.0, "rot", -1, True)


BASIS = street(gesicht, [oeffnung("vorn", 1.6, 2.8, 0.03, GRILL, 0.012), oeffnung("vorn", -2.9, -2.1, 0.01, [(0.3, 0.91), (0.84, 0.905), (0.84, 0.785), (0.3, 0.79)], 0.01, "schwarz")], filter=False)
AUTO = serie(BASIS, abbild={"laengs": [(-9, -8.7), (-2.5, -2.2), (-1.8, -1.703), (-0.94, -0.843), (0.94, 0.843), (1.8, 1.703), (2.42, 2.24), (9, 8.82)], "breit": (0.7, 0.8)},
             masse={"vorn": (0.72, 1.275, 0.335, 0.22), "hinten": (0.72, -1.275, 0.335, 0.22), "halb": 2.24, "felge": 14})
