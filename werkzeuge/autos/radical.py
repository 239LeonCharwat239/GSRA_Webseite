# Offene Zweisitzer der Marke mit dem breiten Überrollbügel (SR8, SR10): gemeinsames Cockpit, Bügel, Heckflügel und Räder.
# Radstand 2370 mm ist die Angabe zum SR3, dem Grundmodell der Reihe; für SR8 und SR10 nennen die Quellen keinen einheitlichen Wert
# (für den SR8 kursiert auch 2527 mm). Reifen aus der Baureihe (vorn 200/580 R15, hinten 250/605 R16), der Rest aus Fotos.
import math

from formelwagen import helm
from lmp import MASSE as LMP_MASSE

ACHSE = 1.185
RAEDER = [(ACHSE, 0.29, 0.326), (-ACHSE, 0.303, 0.34)]
MASSE = {**LMP_MASSE, "vorn": (0.755, ACHSE, 0.29, 0.225), "hinten": (0.745, -ACHSE, 0.303, 0.27), "halb": 2.04, "auge": (-0.24, 0.1, 0.86), "lenkrad": (-0.24, 0.42, 0.66, 0.38),
         "innen": (0.4, 0.64, 0.5, 0.72, 1.04, 0.3, 0.42, 0.08), "tafel": (0.56, 0.7, 0.1), "seite": (-0.4, 0.45, 0.16, 0.5), "seiteX": (0.6, 1.1), "dach": (0.2, 0.95, 1.5, 0.35)}
MULDE = [(-0.4, 0.55), (-0.32, 0.7), (-0.15, 0.76), (0.15, 0.76), (0.32, 0.7), (0.4, 0.55), (0.42, 0.2), (0.4, -0.22), (-0.4, -0.22), (-0.42, 0.2)]


def buegel(a, hoch=1.093, vorn=0.0, stoff_="lack", streben="schwarz"):
    """verkleideter Überrollbügel: unten breite Seitenflossen, oben schmaler Steg; dazu die Streben nach vorn"""
    z = hoch - 0.026
    weg = [(0.505, 0.56, 0.12, -0.72), (0.485, 0.72, 0.0, -0.56), (0.455, 0.86, -0.075, -0.4), (0.418, z - 0.085, -0.11, -0.3), (0.355, z - 0.02, -0.115, -0.26), (0.25, z - 0.002, -0.115, -0.245), (0.12, z, -0.115, -0.24), (-0.05, z, -0.115, -0.24)]
    ringe = []
    for i, (x, h, v, r) in enumerate(weg):
        p, q = weg[max(0, i - 1)], weg[min(len(weg) - 1, i + 1)]
        l = math.dist(p[:2], q[:2])
        nx, nz = (q[1] - p[1]) / l * 0.024, -(q[0] - p[0]) / l * 0.024
        v, r = v + vorn, r + vorn
        m, t = (v + r) / 2, 0.7
        ringe.append([(x + nx * t, v - 0.012, h + nz * t), (x + nx, m, h + nz), (x + nx * t, r + 0.012, h + nz * t), (x - nx * t, r + 0.012, h - nz * t), (x - nx, m, h - nz), (x - nx * t, v - 0.012, h - nz * t)])
    a.schale(ringe, stoff_, True, 2, 0.3)
    a.rohr([(0.375, -0.16 + vorn, z - 0.05), (0.41, 0.25, 0.87), (0.43, 0.64, (a.haut_z(0.43, 0.64) or 0.68) - 0.01)], 0.022, streben, 10, True)
    a.rohr([(0.36, -0.2 + vorn, z - 0.06), (0.24, -0.75, (a.haut_z(0.24, -0.75) or 0.7) - 0.01)], 0.02, streben, 10, True)


def cockpit(a):
    """Sitze, Kopfstütze, Fahrer, dunkle Kante der Öffnung"""
    for x in (-0.43, 0.05):
        a.platte([(0.35, 0.28), (0.35, 0.38), (0.06, 0.4), (-0.08, 0.78), (-0.16, 0.78), (-0.13, 0.48), (-0.06, 0.26)], "seite", x, x + 0.38, "schwarz", 0.02)
        a.kissen((x + 0.19, -0.14, 0.84), (0.1, 0.045, 0.07), "gummi", False, None, 2)
    helm(a, -0.24, 0.06, 0.845)
    kante = [(-0.4, 0.5), (-0.37, 0.61), (-0.31, 0.71), (-0.16, 0.765), (0.0, 0.77)]
    a.rohr([(x, y, a.haut_z(x * 1.04, y + 0.02) + 0.004) for x, y in kante], 0.007, "schwarz", 8, True)
    a.kasten(-0.12, 0.12, 0.64, 0.74, 0.66, 0.7, "schwarz", 0.01)


def hutze(a, b, z0, z1, ende, stoff_="lack"):
    """Ansaughutze hinter dem Fahrer, läuft auf der Motorhaube aus"""
    a.rumpf([(-0.2, -b, b, z0, z1), (-0.3, -b * 1.05, b * 1.05, z0 - 0.02, z1 + 0.01), (-0.6, -b * 0.95, b * 0.95, z0 - 0.06, z1 - 0.03), (-1.0, -b * 0.7, b * 0.7, z0 - 0.12, z1 - 0.13), (ende, -b * 0.3, b * 0.3, z0 - 0.2, z1 - 0.27)], stoff_, False, 3, 0.9)
    m = (z0 + z1) / 2
    a.rohr([(0, -0.24, m), (0, -0.192, m)], min(b, (z1 - z0) / 2) * 0.8, "schwarz", 20)


__all__ = ["ACHSE", "RAEDER", "MASSE", "MULDE", "buegel", "cockpit", "hutze"]
