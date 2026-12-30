# Rallycross: Tourenwagen-Grundform, höher gelegt, mit Dach- und Haubenhutze, Schmutzfängern und großem Doppelflügel.
from tourenwagen import TEILE, rennteile, waben

HOCH = 0.055  # so viel höher steht die Karosserie


def dachhutze(a, y=0.0, b=0.15, h=0.07, stoff="schwarz"):
    z = a.haut_z(0.0, y)
    a.rumpf([(y - 0.26, -b * 0.85, b * 0.85, z - 0.03, z + 0.012), (y - 0.05, -b, b, z - 0.03, z + h), (y + 0.09, -b * 0.95, b * 0.95, z - 0.05, z + h * 0.85)], stoff, False, 2, 0.7,
            [([(-b * 0.8, z), (b * 0.8, z), (b * 0.8, z + h * 0.62), (-b * 0.8, z + h * 0.62)], "vorn", y + 0.05, y + 0.3, "schwarz")])


def haubenhutze(a, vorn, hinten, b=0.2, h=0.06, stoff="lack"):
    """Ansaugöffnung auf der Motorhaube, vorn offen"""
    zv, zh = a.haut_z(0.0, vorn), a.haut_z(0.0, hinten)
    a.rumpf([(vorn, -b * 0.95, b * 0.95, zv - 0.03, zv + h * 0.8), (vorn - 0.05, -b, b, zv - 0.03, zv + h + (zh - zv) * 0.2), ((vorn + hinten) / 2, -b * 0.98, b * 0.98, zv - 0.02, (zv + zh) / 2 + h * 0.8), (hinten, -b * 0.8, b * 0.8, zh - 0.04, zh + 0.004)], stoff, False, 2, 0.7,
            [([(-b * 0.85, zv + 0.004), (b * 0.85, zv + 0.004), (b * 0.85, zv + h * 0.6), (-b * 0.85, zv + h * 0.6)], "vorn", vorn - 0.08, vorn + 0.2, "schwarz")])


def schmutzfaenger(a, vorn=1.33, hinten=-1.335, r=0.365, x=(0.7, 0.955), unten=0.04, stoff="k-blau"):
    for y in (vorn, hinten):
        a.platte([(x[0], unten), (x[1], unten), (x[1] * 1.0, 0.34), (x[0], 0.34)], "vorn", y - r - 0.045, y - r - 0.038, stoff, 0.0, True)


def doppelfluegel(a, y, z, halb=0.7, tiefe=0.24, fuss=None, stoff="lack", platte=(0.2, 0.12), abstand=0.13):
    """zwei Blätter übereinander zwischen hohen Seitenblechen; fuss = [(x, y, z) …] unteres Ende der Stützen"""
    a.fluegel(halb, y, z, tiefe, -0.16, stoff)
    a.fluegel(halb, y - tiefe * 0.62, z + abstand, tiefe * 0.62, -0.42, stoff)
    a.platte([(y + 0.05, z - platte[1] * 0.4), (y + 0.02, z + abstand * 0.9), (y - tiefe * 0.8, z + abstand + platte[1]), (y - tiefe * 1.3, z + abstand + platte[1]), (y - tiefe * 1.25, z - platte[1] * 0.25), (y - tiefe * 0.6, z - platte[1] * 0.7)], "seite", halb, halb + 0.012, stoff, 0.003, True)
    for x, yf, zf in fuss or []:
        a.platte([(yf + 0.09, zf - 0.03), (yf - 0.07, zf - 0.05), (y - tiefe * 0.75, z + 0.02), (y - tiefe * 0.25, z + 0.0)], "seite", x - 0.006, x + 0.006, "schwarz", 0.0, True)


def rallyeteile(a, **mehr):
    rennteile(a, {**TEILE, "fluegel": None, "splitter_vor": 0.03, "wischer": [(0.05, 0.99), (0.03, 0.75), (0.0, 0.45)], **mehr})


__all__ = ["HOCH", "dachhutze", "haubenhutze", "schmutzfaenger", "doppelfluegel", "rallyeteile", "waben"]