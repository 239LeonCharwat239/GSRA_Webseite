# Lotus 49 (Formel 1, 1967)
# Radstand 2413 mm, Spur 1524/1549 mm (Wikipedia: Lotus 49). Zigarre ohne Flügel: ovales Maul mit gelbem Ring, niedrige
# Scheibe, Überrollbügel, freiliegender Achtzylinder mit Ansaugtrichtern und zwei langen Auspuffrohren, hohe Speichenräder.
from einsitzer import buegel, einsitzer, getriebe, motor, windschutz

V, H = (0.762, 1.3, 0.305, 0.22), (0.775, -1.113, 0.335, 0.3)


def mehr(a):
    windschutz(a, 0.12, 0.27, 85)
    buegel(a, 0.98, -0.46, 0.17, "metall", -0.8)
    motor(a, -0.6, -1.06, 0.14, 0.58)
    getriebe(a, -1.02, -1.5, 0.12, 0.16, 0.46, "metall")
    # Ring um das Kühlermaul, Tankdeckel, Rückspiegelstützen sind schon da
    import math
    k = [(0.205 * math.cos(w * math.pi / 14), 2.045 - 0.012 * abs(math.sin(w * math.pi / 14)), 0.405 + 0.115 * math.sin(w * math.pi / 14)) for w in range(29)]
    a.rohr(k, 0.016, "k-gelb", 10)
    a.rohr([(0.0, 0.72, 0.655), (0.0, 0.72, 0.69)], 0.035, "metall", 18)


AUTO = einsitzer(
    V, H, [(2.04, 0.215, 0.285, 0.525, 1.0), (1.9, 0.24, 0.255, 0.555, 1.0), (1.6, 0.275, 0.215, 0.6, 1.0), (1.25, 0.31, 0.17, 0.635, 0.9), (0.88, 0.335, 0.13, 0.66, 0.8)],
    [(-0.52, 0.34, 0.12, 0.62, 0.755, 0.17), (-0.64, 0.29, 0.14, 0.56, 0.66, 0.15)], 1.98, 12, rohr=True, breit=0.355, tief=0.12,
    lager=(0.24, 0.23, 0.48, 0.15, 0.22, 0.46), leuchte=None, mehr=mehr,
    oeffnungen=[{"umrisse": [([(-0.13, 0.5), (0.0, 0.512), (0.13, 0.5), (0.185, 0.405), (0.13, 0.31), (0.0, 0.298), (-0.13, 0.31), (-0.185, 0.405)], "vorn", 1.9, 2.3)], "tiefe": 0.16, "r": 0.05}],
    spiegelort=(0.44, 0.42, 0.72, (0.31, 0.42, 0.63)))
