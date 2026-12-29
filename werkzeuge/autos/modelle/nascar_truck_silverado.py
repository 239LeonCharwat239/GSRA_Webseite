# NASCAR Truck Series Chevrolet Silverado
# Gesicht aus den Bildern der Simulation: breiter Grill mit waagerechten Balken, darüber und daneben schmale Lichtstreifen,
# dunkle Leuchtenblöcke außen, glatte Stoßstange, breites flaches Maul mit Blende.
from nascar_stahl import oeffnung, streifen, truck, waben

GRILL = [(-0.6, 0.735), (0.6, 0.735), (0.62, 0.62), (0.56, 0.49), (-0.56, 0.49), (-0.62, 0.62)]
MAUL = [(-0.62, 0.345), (0.62, 0.345), (0.56, 0.205), (-0.56, 0.205)]
STREIF = [(0.6, 0.765), (0.86, 0.748), (0.872, 0.695), (0.64, 0.7)]
BLOCK = [(0.66, 0.655), (0.875, 0.655), (0.875, 0.555), (0.73, 0.535), (0.66, 0.58)]


def gesicht(a):
    waben(a, GRILL, 0.05, 1, 0.024)
    waben(a, MAUL, 0.05, 1, 0.026)
    for z, x, b in ((0.695, 0.6, 0.03), (0.625, 0.61, 0.026), (0.555, 0.58, 0.026)):
        streifen(a, [(-x, z), (x, z)], b, "vorn", 0.014, "schwarzglanz", 1)
    streifen(a, [(-0.3, 0.275), (0.3, 0.275)], 0.085, "vorn", 0.03, "schwarz", 1)
    streifen(a, [(0.655, 0.735), (0.855, 0.722)], 0.02, "vorn", 0.004, "led", 1, True)
    streifen(a, [(0.7, 0.62), (0.855, 0.622)], 0.03, "vorn", 0.004, "reflektor", 1, True)
    streifen(a, [(0.63, 0.655), (0.63, 0.585), (0.7, 0.525), (0.86, 0.532)], 0.014, "vorn", -0.0015, "metall", 1, True)


AUTO = truck(gesicht, [oeffnung("vorn", 1.4, 2.7, 0.06, GRILL, 0.02), oeffnung("vorn", 1.4, 2.7, 0.06, MAUL, 0.02), oeffnung("vorn", 1.2, 2.7, 0.012, [STREIF, BLOCK], 0.01, "schwarzglanz")])
