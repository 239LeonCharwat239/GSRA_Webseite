# Formelwagen (Wunsch 23.12.: „Das Formel-Auto sieht noch nicht sehr gut aus“): ein Baukasten für Einsitzer mit freien Rädern.
# „formel“ ist die allgemeine Form (Maße eines heutigen Formel-3-Wagens) für alle, die noch kein eigenes Modell haben; die
# anderen folgen je einem Vorbild. Maße aus den technischen Angaben der Serien (stehen beim Auto), Formen aus Fotos abgelesen,
# ohne Schriftzüge und Markenzeichen.
#
# Der Fahrerplatz liegt bei allen an derselben Stelle (Auge 0/0,05/0,88, Lenkrad 0/0,42/0,72): So passt der Innenraum der App zu
# jedem Auto, und nur Achsen, Nase, Seitenkästen und Flügel unterscheiden sich.
import math

from mathutils import Vector

from formen import diffusor

CFK, LACK = "karbon", "lack"


# ---------------------------------------------------------------- Bausteine
def helm(a, x=0.0, y=-0.02, z=0.79):
    """Helm mit Visier, HANS-Kragen und Schultern; im Cockpit der App nicht zu sehen"""
    erstes = len(a.teile)
    a.kugel((x, y, z), (0.124, 0.15, 0.137), "helm")
    a.kugel((x, y + 0.004, z), (0.1275, 0.153, 0.1405), "schwarzglanz", (-78, 78), (-13, 19))
    a.kugel((x, y + 0.002, z), (0.1262, 0.152, 0.139), "k-gelb", (-180, 180), (38, 43))
    a.kissen((x, y + 0.075, z - 0.1), (0.07, 0.07, 0.04), "helm", False, None, 2)  # Kinnteil
    a.kissen((x, y - 0.05, z - 0.19), (0.13, 0.12, 0.05), "schwarz", False, None, 2)
    a.kissen((x, y - 0.02, z - 0.3), (0.21, 0.15, 0.11), "k-blau", False, None, 2)
    for o in a.teile[erstes:]:
        o["fahrer"] = True


def cockpitrand(a, polster="gummi"):
    """Polster um die Öffnung, Kopfstütze"""
    a.rohr([(0.235, 0.12, 0.7), (0.252, -0.1, 0.715), (0.238, -0.3, 0.74), (0.12, -0.41, 0.765), (0.0, -0.425, 0.77)], 0.034, polster, 10, True)
    a.kissen((0.0, -0.33, 0.77), (0.17, 0.07, 0.085), polster, False, None, 2)
    a.kissen((0.185, -0.12, 0.735), (0.03, 0.16, 0.05), polster, True, None, 2)


def halo(a, werkstoff=CFK, fuss=0.82):
    """Schutzbügel: Ring über dem Fahrer, Strebe vorn in der Mitte"""
    ring = [(0.315, -0.44, 0.735), (0.33, -0.3, 0.825), (0.325, -0.08, 0.888), (0.292, 0.17, 0.913), (0.222, 0.37, 0.915), (0.115, 0.505, 0.908), (0.0, 0.55, 0.903)]
    a.rohr(ring + [(-x, y, z) for x, y, z in reversed(ring[:-1])], 0.026, werkstoff, 14, False, 1.0)
    a.rohr([(0.0, 0.54, 0.905), (0.0, 0.6, 0.845), (0.0, 0.69, 0.75), (0.0, fuss, 0.63)], 0.017, werkstoff, 12, False, 1.0)
    # Verkleidung: flache Lippe oben auf dem Bügel
    a.rohr([(x * 1.02, y + 0.012, z + 0.02) for x, y, z in ring[2:]] + [(-x * 1.02, y + 0.012, z + 0.02) for x, y, z in reversed(ring[2:-1])], 0.012, werkstoff, 8, False, 2.0)


def aufhaengung(a, y, xi, zu, zo, rad, vorn):
    """Doppelquerlenker, Schubstange, Spurstange, Bremstrommel; rad = (x, y, r, breite)"""
    x, _, r, b = rad
    xa = x - b / 2 + 0.06
    for dy in (0.2, -0.2):
        a.rohr([(xi, y + dy, zu), (xa, y + dy * 0.1, r - 0.12)], 0.0105, CFK, 8, True, 2.3)
        a.rohr([(xi, y + dy * 0.92, zo), (xa, y + dy * 0.1, r + 0.115)], 0.0105, CFK, 8, True, 2.3)
    a.rohr([(xi - 0.02, y + 0.03, zo + 0.02) if vorn else (xi, y + 0.02, zo + 0.03), (xa, y, r - 0.1)], 0.0095, CFK, 8, True, 1.8)
    a.rohr([(xi, y + (0.13 if vorn else -0.27), zo - 0.05), (xa, y + (0.11 if vorn else -0.13), r + 0.05)], 0.009, CFK, 8, True, 1.8)
    a.rohr([(xa - 0.05, y, r), (xa + 0.04, y, r)], r * 0.44, "schwarz", 24, True)
    # Bremsbelüftung
    a.schale([[(xa - 0.075, y + d, r - 0.09), (xa - 0.01, y + d, r - 0.09), (xa - 0.01, y + d, r + 0.09), (xa - 0.075, y + d, r + 0.09)] for d in (0.0, 0.12, 0.2)], CFK, True, 1, 0.4,
             [([(xa - 0.066, r + 0.075), (xa - 0.018, r + 0.075), (xa - 0.018, r - 0.075), (xa - 0.066, r - 0.075)], "vorn", y + 0.13, y + 0.4, "schwarz")])


def kasten_ring(y, xi, xb, xo, xt, zb, zu, zo, zt, zi):
    """Querschnitt eines Seitenkastens: innen unten → unten außen → Flanke → Oberkante → innen oben"""
    return [(xi, y, zb), ((xi + xb) / 2, y, zb), (xb, y, zb), (xo, y, zu), (xo, y, zo), (xt, y, zt), ((xi + xt) / 2, y, (zt + zi) / 2), (xi, y, zi)]


def unterbau(a, umriss, z=0.034, dicke=0.012):
    a.platte(umriss + [(-x, y) for x, y in reversed(umriss[1:-1])], "oben", z, z + dicke, CFK, 0.003)


def kamera(a, y, z, farbe="k-gelb"):
    """Kamerahalter auf der Airbox"""
    a.rohr([(0.0, y, z - 0.03), (0.0, y, z + 0.03)], 0.014, "schwarz", 10, False, 1.0)
    a.schale([[(-b, y + d, z + 0.03 - h), (0.0, y + d, z + 0.03 - h * 1.3), (b, y + d, z + 0.03 - h), (b, y + d, z + 0.03 + h), (0.0, y + d, z + 0.03 + h * 1.3), (-b, y + d, z + 0.03 + h)]
              for d, b, h in ((0.05, 0.07, 0.007), (0.02, 0.105, 0.014), (-0.03, 0.105, 0.013), (-0.06, 0.09, 0.006))], farbe, False, 2, 0.2)


def spiegel(a, x, y, z, fuss, gross=(0.075, 0.032, 0.032), werkstoff=CFK):
    a.kissen((x, y, z), gross, werkstoff, True)
    a.spiegelglas(x, y - gross[1] * 0.98, z, gross[0] * 0.72, gross[2] * 0.62)
    # Fuß genau auf der Karosserie (nächster Punkt der Haut), mit kleinem Sockel
    ort, n, _, weg = a.baum.find_nearest(Vector(fuss))
    if weg > 0.16:
        raise ValueError(f"Spiegelfuß {weg:.2f} m neben der Karosserie")
    if n.x < 0:
        n = -n
    a.rohr([tuple(ort - n * 0.02), tuple(ort + n * 0.015), ((ort.x + x) / 2, y, (ort.z + z) / 2 + 0.015), (x - gross[0] * 0.5, y, z)], 0.0065, CFK, 8, True, 2.2)
    a.rohr([tuple(ort - n * 0.008), tuple(ort + n * 0.006)], 0.013, CFK, 14, True, 1.7)


def heckleuchte(a, y, z=0.28, b=0.045, h=0.045):
    a.kasten(-b - 0.018, b + 0.018, y, y + 0.1, z - h - 0.02, z + h + 0.02, "schwarz", 0.01)
    a.kasten(-b, b, y - 0.006, y + 0.01, z - h, z + h, "rot", 0.004)


# ---------------------------------------------------------------- allgemeiner Formelwagen (Formel 3 heutiger Bauart)
# Länge 4965 mm, Radstand 2878 mm, Breite 1885 mm, Reifen 250/575-13 und 290/590-13 (technische Angaben der Meisterschaft)
F3_V, F3_H = (0.815, 1.29, 0.2875, 0.25), (0.79, -1.588, 0.295, 0.29)


def f3_teile(a):
    v, h = F3_V[1], F3_H[1]
    # Seitenkästen: Flanke fast senkrecht, oben zum Heck abfallend, vorn der Einlass
    a.schale([kasten_ring(*r) for r in ((0.46, 0.3, 0.6, 0.68, 0.62, 0.2, 0.3, 0.52, 0.585, 0.6), (0.36, 0.29, 0.64, 0.735, 0.655, 0.1, 0.24, 0.535, 0.61, 0.63), (-0.05, 0.25, 0.7, 0.765, 0.67, 0.045, 0.18, 0.525, 0.612, 0.655),
                                        (-0.55, 0.2, 0.69, 0.74, 0.61, 0.045, 0.16, 0.465, 0.56, 0.63), (-0.98, 0.13, 0.55, 0.585, 0.45, 0.045, 0.14, 0.375, 0.46, 0.55), (-1.35, 0.07, 0.32, 0.35, 0.26, 0.055, 0.13, 0.29, 0.355, 0.44), (-1.72, 0.03, 0.14, 0.155, 0.12, 0.08, 0.14, 0.24, 0.29, 0.34))],
             LACK, True, 3, 0.75, [([(0.37, 0.565), (0.6, 0.55), (0.665, 0.5), (0.665, 0.34), (0.59, 0.24), (0.38, 0.25)], "vorn", 0.08, 0.9, "schwarz")])
    # Kiemen oben auf dem Kasten
    for k in range(4):
        y = -0.42 - k * 0.075
        a.platte([(0.36, y), (0.56, y - 0.02), (0.56, y - 0.045), (0.36, y - 0.025)], "oben", 0.4, 0.60 - k * 0.013 + 0.012, "schwarz", 0.0, True)
    # Unterboden mit Leitblechen vorn, Diffusor
    unterbau(a, [(0.0, 0.95), (0.24, 0.92), (0.3, 0.66), (0.6, 0.6), (0.78, 0.42), (0.8, 0.25), (0.8, -1.02), (0.7, -1.18), (0.52, -1.27), (0.5, -1.98), (0.0, -1.98)])
    a.platte([(0.3, 0.046), (-0.95, 0.046), (-1.08, 0.11), (0.1, 0.075)], "seite", 0.79, 0.797, CFK, 0.0, True)
    for x, y0, y1, z in ((0.46, 0.86, 0.5, 0.3), (0.58, 0.8, 0.47, 0.34), (0.7, 0.72, 0.42, 0.28)):
        a.platte([(y0, 0.05), (y1, 0.046), (y1, z), (y1 + 0.13, z + 0.02), (y0 - 0.02, 0.16)], "seite", x, x + 0.006, CFK, 0.0, True)
    diffusor(a, -1.72, -2.34, 0.5, 0.046, 0.25, (0.13, 0.32))
    # Frontflügel: durchgehendes Hauptblatt, zwei Klappen je Seite, Endplatten mit Fuß und Winglet
    a.blatt([(0.0, v + 1.02, 0.09, 0.27, -0.03), (0.2, v + 1.01, 0.088, 0.29, -0.05), (0.55, v + 0.95, 0.072, 0.31, -0.06), (0.93, v + 0.85, 0.075, 0.29, -0.06)], CFK, True)
    a.blatt([(0.17, v + 0.76, 0.125, 0.15, -0.34), (0.55, v + 0.69, 0.115, 0.17, -0.36), (0.925, v + 0.6, 0.12, 0.15, -0.36)], LACK, True)
    a.blatt([(0.21, v + 0.63, 0.182, 0.115, -0.6), (0.55, v + 0.545, 0.18, 0.13, -0.62), (0.92, v + 0.47, 0.18, 0.11, -0.62)], LACK, True)
    a.platte([(v + 0.86, 0.05), (v + 0.33, 0.045), (v + 0.31, 0.12), (v + 0.325, 0.29), (v + 0.42, 0.31), (v + 0.6, 0.25), (v + 0.83, 0.13)], "seite", 0.93, 0.938, LACK, 0.002, True)
    a.platte([(0.86, v + 0.84), (0.942, v + 0.82), (0.942, v + 0.34), (0.88, v + 0.34)], "oben", 0.043, 0.05, CFK, 0.0, True)
    a.platte([(v + 0.98, 0.09), (v + 0.76, 0.09), (v + 0.6, 0.27), (v + 0.92, 0.22)], "seite", 0.098, 0.107, CFK, 0.0, True)
    # Heckflügel: zwei Blätter zwischen großen Endplatten, Schwanenhälse, unteres Blatt
    a.blatt([(0.0, -2.12, 0.845, 0.29, -0.13), (0.47, -2.12, 0.845, 0.29, -0.13)], CFK, True)
    a.blatt([(0.0, -2.385, 0.915, 0.19, -0.56), (0.47, -2.385, 0.915, 0.19, -0.56)], LACK, True)
    a.blatt([(0.0, -2.13, 0.43, 0.22, -0.22), (0.46, -2.13, 0.43, 0.22, -0.22)], CFK, True)
    a.platte([(-1.99, 0.965), (-2.05, 1.0), (-2.6, 1.02), (-2.62, 0.72), (-2.5, 0.54), (-2.47, 0.3), (-2.16, 0.3), (-2.06, 0.56), (-1.99, 0.74)], "seite", 0.47, 0.479, LACK, 0.003, True)
    for k in range(3):
        a.kasten(0.4795, 0.4805, -2.5 + k * 0.0, -2.12, 0.93 - k * 0.028, 0.938 - k * 0.028, "schwarz", 0.0, True)
    a.platte([(-1.72, 0.5), (-1.93, 0.44), (-2.0, 0.84), (-2.08, 0.945), (-2.3, 0.975), (-2.29, 0.95), (-2.14, 0.9), (-2.02, 0.93), (-1.9, 0.86)], "seite", 0.09, 0.099, CFK, 0.0, True)
    # Finne auf der Motorhaube
    a.platte([(-1.0, 0.92), (-1.55, 0.905), (-1.98, 0.87), (-2.0, 0.66), (-1.6, 0.6), (-1.1, 0.8)], "seite", -0.006, 0.006, LACK, 0.002)
    aufhaengung(a, v, 0.15, 0.2, 0.44, F3_V, True)
    aufhaengung(a, h, 0.11, 0.17, 0.37, F3_H, False)
    halo(a)
    cockpitrand(a)
    helm(a)
    spiegel(a, 0.47, 0.56, 0.765, (0.31, 0.6, 0.64))
    kamera(a, -0.62, 1.02)
    a.rohr([(0.0, 1.02, 0.585), (0.0, 1.02, 0.66), (0.0, 1.07, 0.665)], 0.004, "metall", 6)
    a.rohr([(0.055, -1.92, 0.43), (0.055, -2.16, 0.45)], 0.034, "metall", 18)
    a.rohr([(0.055, -1.93, 0.43), (0.055, -2.1615, 0.45)], 0.029, "schwarz", 18)
    heckleuchte(a, -2.42, 0.27)


OEFFNUNG = [(0.0, 0.57), (0.13, 0.55), (0.2, 0.42), (0.235, 0.2), (0.235, -0.22), (0.2, -0.36), (0.0, -0.4), (-0.2, -0.36), (-0.235, -0.22), (-0.235, 0.2), (-0.2, 0.42), (-0.13, 0.55)]


def cockpit_oeffnung(*mehr):
    return [{"umrisse": [(OEFFNUNG, "oben", 0.3, 1.2)], "tiefe": None, "r": 0.05, "wand": "schwarz"}, *mehr]


def airbox(b, z0, z1, tief=0.12, ab=-0.8):
    return {"umrisse": [([(-b * 0.75, z1), (b * 0.75, z1), (b, (z0 + z1) / 2), (b * 0.6, z0), (-b * 0.6, z0), (-b, (z0 + z1) / 2)], "vorn", ab, 0.2)], "tiefe": tief, "r": 0.025}


def formel(linien, stellen, teile, masse, oeffnungen, fugen=(), kante=None, quer=None):
    return {
        "linien": linien, "stellen": stellen, "kante": kante or {"schweller": 0.6, "schulter": 0.35, "guertel": 0.15, "dach": 0.25},
        "querkanten": quer or {-0.42: (0.6, 6), -0.58: (0.5, 6)}, "endkante": (0.25, 0.5),
        "woelbung": {"bug": 0.0, "bug_ab": 9.0, "heck": 0.0, "heck_ab": -9.0},
        "raeder": [], "radhaus_innen": 0, "haube_ab": 0.0, "offen": True, "oeffnungen": oeffnungen, "fugen": list(fugen), "anbauteile": teile,
        "masse": {"auge": (0.0, 0.05, 0.88), "lenkrad": (0.0, 0.42, 0.72, 0.38), "innen": (0.3, 0.7, 0.36, 0.6, 0.95, 0.1, 0.3, 0.0), "tafel": (0.0, 0.0, 0.0), **masse},
    }


FORMELN = {
    "formel": formel(
        {
            "schweller": [(2.3, 0.085, 0.165), (2.05, 0.125, 0.185), (1.7, 0.145, 0.2), (1.29, 0.17, 0.18), (0.85, 0.245, 0.1), (0.4, 0.33, 0.06), (-0.5, 0.36, 0.05), (-1.2, 0.25, 0.06), (-1.7, 0.14, 0.12), (-2.1, 0.08, 0.2)],
            "breit": [(2.3, 0.105, 0.205), (2.05, 0.155, 0.245), (1.7, 0.175, 0.295), (1.29, 0.205, 0.33), (0.85, 0.28, 0.36), (0.4, 0.36, 0.4), (-0.5, 0.37, 0.4), (-1.2, 0.25, 0.36), (-1.7, 0.14, 0.32), (-2.1, 0.08, 0.3)],
            "schulter": [(2.3, 0.1, 0.24), (2.05, 0.15, 0.315), (1.7, 0.17, 0.395), (1.29, 0.2, 0.485), (0.85, 0.268, 0.565), (0.45, 0.335, 0.62), (0.1, 0.35, 0.655), (-0.42, 0.335, 0.685), (-0.7, 0.29, 0.645), (-1.2, 0.18, 0.52), (-1.7, 0.1, 0.42), (-2.1, 0.06, 0.37)],
            "guertel": [(2.3, 0.08, 0.255), (2.05, 0.125, 0.34), (1.7, 0.145, 0.43), (1.29, 0.17, 0.523), (0.85, 0.225, 0.605), (0.45, 0.28, 0.655), (0.1, 0.295, 0.685), (-0.42, 0.275, 0.73), (-0.7, 0.19, 0.79), (-1.2, 0.11, 0.7), (-1.7, 0.06, 0.55), (-2.1, 0.04, 0.4)],
            "dach": [(2.3, 0.05, 0.262), (2.05, 0.085, 0.352), (1.7, 0.1, 0.446), (1.29, 0.12, 0.542), (0.85, 0.155, 0.625), (0.45, 0.19, 0.668), (0.1, 0.2, 0.69), (-0.42, 0.18, 0.75), (-0.58, 0.115, 0.945), (-0.75, 0.105, 0.965), (-1.2, 0.055, 0.88), (-1.7, 0.03, 0.7), (-2.1, 0.025, 0.41)],
            "mitte": [(2.3, 0.264), (2.05, 0.356), (1.7, 0.452), (1.29, 0.55), (0.85, 0.632), (0.45, 0.672), (0.1, 0.692), (-0.42, 0.762), (-0.58, 1.0), (-0.75, 1.008), (-1.2, 0.925), (-1.7, 0.735), (-2.1, 0.415)],
        },
        [2.3, 2.18, 1.95, 1.6, 1.29, 0.95, 0.62, 0.25, -0.12, -0.42, -0.58, -0.78, -1.1, -1.5, -1.85, -2.1], f3_teile,
        {"vorn": F3_V, "hinten": F3_H, "halb": 2.5, "seite": (-1.0, -0.4, 0.2, 0.52), "seiteX": (0.55, 0.85), "dach": (0.11, 1.4, 1.95, 0.3), "lichter": [(0.0, -2.43, 0.27)], "felge": 6},
        cockpit_oeffnung(airbox(0.085, 0.83, 0.965)),
        [([(0.006, 1.83), (0.19, 1.83)], "oben", 0.2, 0.7), ([(1.83, 0.45), (1.83, 0.2)], "seite", 0.1, 0.3)],
    ),
}
