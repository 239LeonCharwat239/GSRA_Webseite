# Australische Supercars der dritten Generation (Gen3): was Camaro und Mustang gemeinsam haben – Fahrgestell, Flügel, Schürze,
# Auspuff links im Schweller, Dachkamera. Radstand 2765 mm, Spur außen am Reifen rund 2000 mm, Reifen 280/680 R18 (Fachpresse zur
# Vorstellung: autoaction.com.au, speedcafe.com). Alle anderen Stellen aus Fotos abgelesen und am Radstand gemessen.
# In echt sitzt der Fahrer rechts; die Simulation bietet beide Seiten an, die App zeichnet das Cockpit links.
from bausteine import antennen, kaefig, oeffnung, scheiben, schweller, streifen, unterboden, waben, wischer
from formen import kreis, spiegel

ACHSE = 1.3825
RAEDER = [(ACHSE, 0.335, 0.376), (-ACHSE, 0.335, 0.38)]
MASSE = {"vorn": (0.853, ACHSE, 0.34, 0.28), "hinten": (0.853, -ACHSE, 0.34, 0.28), "halb": 2.42, "felge": 3}


def fluegel(a, y=-2.03, z=1.2, tiefe=0.37, halb=0.86, fuss=(-1.8, 0.98), x=0.42, platte="karbon", blatt="lack"):
    """Heckflügel in Wagenfarbe auf zwei geknickten Stützen, Endplatten nach hinten höher (Trapez)"""
    n = 0.12
    a.fluegel(halb, y, z, tiefe, -n, blatt, 0.09, 0.05, 0.0)
    hy, hz = y - tiefe, z + tiefe * n
    a.platte([(y + 0.035, z + 0.03), (hy - 0.03, hz + 0.085), (hy - 0.045, hz - 0.115), (hy + 0.03, hz - 0.13), (y + 0.02, z - 0.055)], "seite", halb, halb + 0.012, platte, 0.004, True)
    fy, fz = fuss
    # Fuß auf dem Heckdeckel, Arm schräg nach hinten, Kopf flach unter dem Blatt; davor die dünnere Strebe
    a.platte([(fy + 0.09, fz - 0.05), (fy - 0.07, fz - 0.05), (fy - 0.09, fz + 0.03), (y - 0.2, z - 0.045), (y - 0.29, z + 0.012), (y - 0.05, z - 0.004), (y - 0.085, z - 0.05), (fy + 0.03, fz + 0.035)],
             "seite", x - 0.011, x + 0.011, "karbon", 0.002, True)
    a.kasten(x - 0.045, x + 0.045, fy - 0.1, fy + 0.1, fz - 0.05, fz - 0.004, "karbon", 0.006, True)


def auspuff_links(a, y=0.14, z=0.155):
    """zwei Endrohre nebeneinander in einer Blechtasche im linken Schweller"""
    x = -(a.haut_x(y, 0.2) or 0.93)
    a.platte([(y + 0.2, z + 0.075), (y - 0.2, z + 0.075), (y - 0.23, z + 0.066), (y + 0.17, z + 0.066)], "seite", x - 0.06, x + 0.05, "dunkelmetall", 0.003)
    for dy in (0.075, -0.075):
        a.rohr([(x + 0.12, y + dy + 0.07, z + 0.005), (x - 0.0, y + dy + 0.01, z), (x - 0.048, y + dy - 0.04, z - 0.004)], 0.046, "dunkelmetall", 18, False, 1.45)
        a.rohr([(x + 0.1, y + dy + 0.06, z + 0.005), (x - 0.0, y + dy + 0.01, z), (x - 0.051, y + dy - 0.043, z - 0.004)], 0.039, "schwarz", 18, False, 1.45)


def anbau(a, t):
    """alles, was beide Wagen haben; t = Stellen am jeweiligen Auto"""
    f = a.f["masse"]
    x, y, m = t["scheibe"]
    a.ablage([(-x, y), (-x * 0.58, y + (m - y) * 0.82), (0.0, m), (x * 0.58, y + (m - y) * 0.82), (x, y)], f["innen"][3] - 0.09, f["innen"][1] - 0.01)
    a.splitter(0.985, 1.78, 0.085, 0.118, t.get("splitter_vor", 0.085), 0.24, False)
    schweller(a, 0.985, 0.95, -0.95, 0.085, 0.11, 0.08)
    kaefig(a, *t["kaefig"])
    # Dachkamera (Zylinder), Antennen
    z = a.haut_z(0.0, t["kamera"])
    a.rohr([(0.0, t["kamera"], z - 0.01), (0.0, t["kamera"], z + 0.05)], 0.034, "schwarz", 20)
    for dy, h, r in ((-0.3, 0.085, 0.006), (-0.55, 0.018, 0.02), (-0.78, 0.045, 0.006)):
        q = a.haut_z(0.0, t["kamera"] + dy)
        a.rohr([(0.0, t["kamera"] + dy, q - 0.01), (0.0, t["kamera"] + dy - h * 0.12, q + h)], r, "schwarz", 10)
    px, py, pz = t["spiegel"]
    spiegel(a, px, py, pz, t["spiegel_fuss"], (0.118, 0.075, 0.066))
    wischer(a, t["wischer"])
    unterboden(a, *t["diffusor"], ueber=0.012)
    fluegel(a, **t["fluegel"])
    auspuff_links(a)
    # Tankstutzen im hinteren Seitenfenster
    ty, tz = t["tank"]
    for r, w, tief in ((0.062, "metall", 0.003), (0.05, "dunkelmetall", 0.001), (0.018, "schwarz", 0.0)):
        a.auflegen(kreis(ty, tz, r, 20), "seite", tief, w, 1, 0.004, True, 0.05)
    # Türgriff als Bügel in Wagenfarbe
    gy, gz = t["griff"]
    gx = a.haut_x(gy, gz)
    a.kissen((gx + 0.012, gy, gz), (0.016, 0.088, 0.017), "lack", True)


def loch(y, z):
    """rundes Loch im Kotflügel vor der Tür (Druckluft für die Wagenheber)"""
    return {"umrisse": [(kreis(y, z, 0.036, 16), "seite", 0.6, 1.3)], "tiefe": 0.045, "r": 0.004, "boden": "schwarz", "wand": "schwarz"}


__all__ = ["RAEDER", "MASSE", "anbau", "loch", "oeffnung", "scheiben", "streifen", "waben", "kreis", "antennen"]
