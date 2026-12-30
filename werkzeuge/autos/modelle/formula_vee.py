# Formula Vee (Conqueror, Sabre und der ältere Rohrrahmenwagen)
# Radstand rund 2,1 m, Breite rund 1,55 m (gerundete Angaben der Klasse). Spitze runde Karosserie ohne Flügel, Käfermotor im
# Heck, schmale hohe Reifen auf Stahlrädern, hoher Überrollbügel.
from einsitzer import buegel, einsitzer, windschutz

V, H = (0.655, 1.08, 0.3, 0.14), (0.665, -1.03, 0.305, 0.15)


def mehr(a):
    windschutz(a, 0.1, 0.265, 80)
    buegel(a, 1.08, -0.5, 0.15, "schwarz", -0.9, 0.7)
    # Käfermotor: Gebläsekasten, Zylinder links und rechts, Auspuff
    a.kasten(-0.14, 0.14, -1.62, -1.0, 0.18, 0.4, "dunkelmetall", 0.02)
    a.rohr([(0.0, -1.24, 0.5), (0.0, -1.36, 0.5)], 0.15, "schwarz", 26)
    for k in range(2):
        a.rohr([(0.14, -1.18 - k * 0.2, 0.3), (0.34, -1.18 - k * 0.2, 0.3)], 0.068, "metall", 16, True)
        a.rohr([(0.33, -1.18 - k * 0.2, 0.26), (0.36, -1.2 - k * 0.2, 0.18), (0.3, -1.6, 0.17), (0.12, -1.71, 0.19), (0.0, -1.73, 0.205)], 0.02, "metall", 10, True)
    a.rohr([(0.0, -1.68, 0.2), (0.0, -1.8, 0.21)], 0.036, "metall", 16)


AUTO = einsitzer(
    V, H, [(1.84, 0.06, 0.24, 0.31, 1.0), (1.7, 0.13, 0.19, 0.38, 1.0), (1.45, 0.2, 0.15, 0.46, 0.9), (1.15, 0.255, 0.12, 0.54, 0.8), (0.88, 0.285, 0.1, 0.605, 0.7)],
    [(-0.5, 0.35, 0.08, 0.66, 0.93, 0.13), (-0.68, 0.34, 0.08, 0.62, 0.84, 0.14), (-0.92, 0.29, 0.11, 0.53, 0.66, 0.13), (-1.08, 0.23, 0.15, 0.46, 0.54, 0.11)], 1.83, 10, rohr=True, breit=0.365, tief=0.085,
    lager=(0.22, 0.2, 0.42, 0.13, 0.22, 0.4), leuchte=None, mehr=mehr)
