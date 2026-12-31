# Late Model Stock
# Gesicht aus Handbuch und Bildern der Simulation: schmale schräge Leuchten, durch einen dünnen Schlitz verbunden, breites
# sechseckiges Maul mit rechteckigem Kühler und runden Luftanschlüssen, außen dunkle Dreiecke mit senkrechtem Lichtstab.
from formen import kreis
from latemodel import STOCK, late_model, oeffnung, streifen, waben

SCHLITZ = [(-0.385, 0.492), (0.385, 0.492), (0.385, 0.464), (0.0, 0.456), (-0.385, 0.464)]
LAMPE = [(0.39, 0.5), (0.52, 0.522), (0.66, 0.566), (0.745, 0.598), (0.758, 0.566), (0.7, 0.522), (0.56, 0.486), (0.39, 0.462)]
MAUL = [(-0.5, 0.36), (0.5, 0.36), (0.55, 0.325), (0.545, 0.21), (0.49, 0.145), (-0.49, 0.145), (-0.545, 0.21), (-0.55, 0.325)]
DREIECK = [(0.66, 0.375), (0.79, 0.395), (0.805, 0.28), (0.8, 0.19), (0.62, 0.17), (0.6, 0.205)]
HECK = [(0.4, 0.832), (0.76, 0.828), (0.8, 0.8), (0.79, 0.735), (0.72, 0.712), (0.45, 0.722)]


def gesicht(a):
    waben(a, SCHLITZ, 0.02, 1, 0.014)
    for x0, z0, x1, z1, b in ((0.41, 0.484, 0.55, 0.507, 0.012), (0.58, 0.512, 0.7, 0.548, 0.02)):
        streifen(a, [(x0, z0), (x1, z1)], b, "vorn", 0.004, "led", 1, True)
    a.auflegen([(0.7, 0.55), (0.737, 0.57), (0.732, 0.59), (0.695, 0.573)], "vorn", 0.004, "ledorange", 1, 0.003, True, 0.03)
    # Kühler in der Mitte mit senkrechten Stegen, daneben Luftanschlüsse
    streifen(a, [(-0.33, 0.243), (0.33, 0.243)], 0.158, "vorn", 0.02, "dunkelmetall")
    waben(a, [(-0.31, 0.312), (0.31, 0.312), (0.31, 0.174), (-0.31, 0.174)], 0.016, 1, 0.014, 0.0016)
    for k in range(7):
        x = -0.27 + k * 0.09
        streifen(a, [(x, 0.31), (x, 0.176)], 0.007, "vorn", 0.013, "metall")
    for x, z in ((0.43, 0.305), (0.43, 0.2)):
        a.auflegen(kreis(x, z, 0.043, 22), "vorn", 0.02, "metall", 1, 0.004, True, 0.03)
        a.auflegen(kreis(x, z, 0.035, 22), "vorn", 0.018, "schwarz", 1, 0.004, True, 0.03)
    streifen(a, [(0.775, 0.38), (0.785, 0.2)], 0.013, "vorn", 0.004, "led", 1, True)
    # Heck: dunkle Leuchtenfelder mit je zwei roten Lampen, schwarzer Einsatz unten
    for x0, x1 in ((0.47, 0.59), (0.63, 0.76)):
        streifen(a, [(x0, 0.772), (x1, 0.772)], 0.064, "vorn", 0.0015, "rot", -1, True)
        streifen(a, [(x0 + 0.02, 0.772), (x1 - 0.02, 0.772)], 0.022, "vorn", 0.0, "rotglas", -1, True)
    streifen(a, [(-0.83, 0.585), (0.83, 0.585)], 0.008, "vorn", -0.002, "schwarz", -1)


AUTO = late_model(STOCK, gesicht, [oeffnung("vorn", 1.4, 2.7, 0.03, SCHLITZ, 0.006), oeffnung("vorn", 1.2, 2.7, 0.007, LAMPE, 0.006, "schwarzglanz"), oeffnung("vorn", 1.4, 2.7, 0.035, MAUL, 0.012),
                                   oeffnung("vorn", 1.2, 2.7, 0.012, DREIECK, 0.01, "schwarz"), oeffnung("vorn", -3.0, -2.1, 0.004, HECK, 0.012, "schwarzglanz"),
                                   oeffnung("vorn", -3.0, -2.1, 0.004, [(-0.62, 0.52), (0.62, 0.52), (0.68, 0.435), (-0.68, 0.435)], 0.015, "schwarz")])
