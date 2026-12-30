# Off-Road Pro 2 und Pro 2 Lite (Heckantrieb)
# Kantiger moderner Pick-up: durchgehendes schwarzes Kühlerband mit schmalen Leuchten, steile hohe Front. Form aus den Bildern
# der Simulation, Maße siehe offroad.py.
from bausteine import oeffnung, streifen, waben
from offroad import gelaendewagen

BAND = [(-0.84, 0.97), (0.84, 0.97), (0.9, 0.9), (0.84, 0.8), (-0.84, 0.8), (-0.9, 0.9)]


def gesicht(a):
    waben(a, [(-0.58, 0.95), (0.58, 0.95), (0.53, 0.82), (-0.53, 0.82)], 0.025, 1, 0.034)
    streifen(a, [(0.63, 0.935), (0.83, 0.93), (0.86, 0.88)], 0.016, "vorn", 0.01, "led", 1, True)
    streifen(a, [(-0.8, 0.885), (0.8, 0.885)], 0.012, "vorn", 0.008, "schwarzglanz", 1)


AUTO = gelaendewagen(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.035, BAND, 0.015)])
