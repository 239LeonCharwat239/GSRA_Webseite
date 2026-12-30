# Ray FF1600 (Formel Ford)
# Radstand rund 2,45 m, Breite rund 1,6 m (gerundete Angaben der Klasse). Keine Flügel: breiter Keil als Nase, glatte Flanken,
# freier Motor hinten, hoher Überrollbügel, schmale Reifen auf Stahlrädern, Rohr-Querlenker.
from einsitzer import buegel, einsitzer, getriebe, windschutz

V, H = (0.7, 1.24, 0.285, 0.16), (0.705, -1.21, 0.29, 0.18)


def mehr(a):
    windschutz(a, 0.09, 0.27, 75)
    buegel(a, 1.09, -0.5, 0.16, "schwarz", -1.0, 0.72)
    getriebe(a, -1.05, -1.62, 0.12, 0.14, 0.42, "metall")
    a.rohr([(0.2, -0.95, 0.34), (0.3, -1.1, 0.3), (0.3, -1.7, 0.32)], 0.03, "metall", 14)
    a.kasten(0.2, 0.33, -0.86, -0.62, 0.3, 0.5, "schwarz", 0.01)  # Ölkühler
    a.rohr([(0.19, -0.7, 0.6), (0.21, -0.74, 0.68), (0.21, -0.82, 0.7)], 0.035, "schwarz", 14)


AUTO = einsitzer(
    V, H, [(2.0, 0.17, 0.12, 0.185, 0.5), (1.8, 0.225, 0.125, 0.285, 0.4), (1.5, 0.26, 0.13, 0.4, 0.3), (1.2, 0.275, 0.13, 0.5, 0.3), (0.88, 0.285, 0.11, 0.6, 0.3)],
    [(-0.5, 0.36, 0.07, 0.66, 0.9, 0.13), (-0.68, 0.36, 0.07, 0.6, 0.78, 0.14), (-0.95, 0.33, 0.09, 0.5, 0.58, 0.16), (-1.15, 0.27, 0.13, 0.42, 0.46, 0.14)], 1.9, 10, rohr=True, breit=0.375, tief=0.08,
    lager=(0.23, 0.18, 0.42, 0.13, 0.18, 0.38), leuchte=(-1.68, 0.3, 0.03, 0.035), mehr=mehr)
