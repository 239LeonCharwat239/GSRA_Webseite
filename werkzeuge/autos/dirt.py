# Dirt-Wagen mit Dach: Late Model (flacher Keil mit glatten hohen Flanken) und Modified (Vorderräder frei, kantige Kabine).
# Alle haben Blechflächen ohne Türen und Spiegel, Rohrbügel statt Stoßfängern und Stahl- oder Aluräder mit 15 Zoll.
from bausteine import kaefig, oeffnung, waben
from nascar_stahl import fensternetz, grundform, scheibe_vorn, spoiler
from sprint import kruemmer


def oeffnungen(vorn, seite, hinten=None, hoch=1.7):
    """Fensterflächen: Frontscheibe von oben, Seiten, Heckausschnitt – jeweils schwarzer Rand, darin die Durchsicht"""
    def innen(u, d):
        mx, my = sum(p[0] for p in u) / len(u), sum(p[1] for p in u) / len(u)
        return [(x + (mx - x) * d, y + (my - y) * d) for x, y in u]
    f = [(vorn, "oben", 0.72, hoch), (seite, "seite", 0.3, 1.3)] + ([(hinten, "oben", 0.8, hoch)] if hinten else [])
    return [{"umrisse": f, "tiefe": 0.0035, "r": 0.02, "boden": "schwarz", "wand": "schwarz"},
            {"umrisse": [(innen(u, 0.07), *r) for u, *r in f], "tiefe": 0.008, "r": 0.02, "boden": "glas", "wand": "schwarz"}]


def steinschutz(a, x, unten, oben, zahl=5):
    """Stangen vor dem Fahrer anstelle einer Scheibe (links); unten und oben = (längs, hoch) des Rahmens"""
    for k in range(zahl):
        xk = x + (k - (zahl - 1) / 2) * 0.085
        a.rohr([(xk, unten[0], unten[1]), (xk * 0.95, oben[0], oben[1])], 0.007, "schwarz", 6)


def luftfilter(a, y, r=0.17, h=0.1, x=0.0):
    """runder Luftfilter, der aus der Haube ragt"""
    z = a.haut_z(x, y)
    a.rohr([(x, y, z - 0.02), (x, y, z + 0.05)], r * 0.55, "schwarz", 20)
    a.rohr([(x, y, z + 0.03), (x, y, z + 0.03 + h)], r, "schwarz", 28)
    a.rohr([(x, y, z + 0.03 + h), (x, y, z + 0.045 + h)], r * 0.94, "metall", 28)


def rohrbuegel(a, y, b, zs, tief=0.35, stoff="metall", r=0.017):
    """Bügel vorn (tief > 0) oder hinten (tief < 0)"""
    for z in zs:
        a.rohr([(b * 0.8, y - tief, z), (b, y - tief * 0.25, z), (b * 0.85, y - tief * 0.05, z), (b * 0.6, y, z), (0.0, y + tief * 0.03, z)], r, stoff, 10, True)
    if len(zs) > 1:
        a.rohr([(b * 0.5, y, min(zs)), (b * 0.5, y, max(zs))], r * 0.8, stoff, 8, True)


# ---------------------------------------------------------------- Late Model
L_SEITE = [(0.42, 0.965), (0.12, 1.222), (-0.9, 1.238), (-1.06, 0.995)]
LATE = {
    "linien": {
        "schweller": [(2.42, 0.84, 0.115), (2.2, 0.92, 0.115), (1.85, 0.95, 0.12), (0.85, 0.965, 0.13), (-0.85, 0.965, 0.13), (-1.9, 0.955, 0.2), (-2.4, 0.94, 0.42)],
        "breit": [(2.42, 0.89, 0.165), (2.2, 0.95, 0.24), (1.85, 0.975, 0.38), (1.32, 0.985, 0.52), (0.7, 0.99, 0.54), (-0.7, 0.99, 0.57), (-1.32, 0.985, 0.61), (-1.9, 0.975, 0.66), (-2.4, 0.955, 0.7)],
        "schulter": [(2.42, 0.87, 0.205), (2.2, 0.935, 0.345), (1.85, 0.96, 0.58), (1.6, 0.965, 0.725), (1.32, 0.97, 0.812), (0.7, 0.972, 0.872), (0.0, 0.97, 0.905), (-0.7, 0.965, 0.93), (-1.32, 0.96, 0.95), (-1.9, 0.95, 0.97), (-2.4, 0.935, 0.985)],
        "guertel": [(2.42, 0.72, 0.222), (2.2, 0.77, 0.366), (1.85, 0.79, 0.606), (1.6, 0.8, 0.752), (1.32, 0.8, 0.84), (0.7, 0.8, 0.893), (0.0, 0.78, 0.92), (-0.7, 0.775, 0.942), (-1.32, 0.775, 0.96), (-1.9, 0.78, 0.978), (-2.4, 0.78, 0.99)],
        "dach": [(2.42, 0.4, 0.229), (2.2, 0.43, 0.375), (1.85, 0.46, 0.619), (1.6, 0.48, 0.768), (1.32, 0.5, 0.858), (0.7, 0.58, 0.913), (0.52, 0.69, 0.925), (0.16, 0.655, 1.22), (-0.1, 0.65, 1.272), (-0.5, 0.65, 1.284), (-0.95, 0.65, 1.272), (-1.15, 0.65, 1.215), (-1.75, 0.66, 1.01), (-2.0, 0.66, 0.99), (-2.4, 0.66, 0.996)],
        "mitte": [(2.42, 0.231), (2.2, 0.379), (1.85, 0.625), (1.6, 0.777), (1.32, 0.868), (0.7, 0.926), (0.52, 0.94), (0.16, 1.25), (-0.1, 1.306), (-0.5, 1.318), (-0.95, 1.302), (-1.15, 1.24), (-1.75, 1.02), (-2.0, 0.994), (-2.4, 0.998)],
    },
    "stellen": [2.42, 2.3, 2.1, 1.85, 1.6, 1.32, 0.95, 0.7, 0.52, 0.16, -0.1, -0.5, -0.95, -1.15, -1.45, -1.75, -2.0, -2.4],
    "kante": {"schweller": 0.8, "schulter": 0.8, "guertel": 0.35, "dach": 0.6},
    "querkanten": {0.52: (0.8, 6), 0.16: (0.6, 7), -0.95: (0.6, 7), -1.75: (0.6, 6), 2.42: (0.5, 6), -2.4: (0.9, 5)},
    "woelbung": {"bug": 0.12, "bug_ab": 1.9, "bug_weite": 0.8, "heck": 0.0, "heck_ab": -2.2},
    "raeder": [(1.32, 0.366, 0.408), (-1.32, 0.37, 0.42)], "haube_ab": 0.48,
    "oeffnungen": [*oeffnungen(scheibe_vorn(0.42, 0.5, 0.15, 0.66, 0.6), L_SEITE, [(-0.58, -1.1), (0.58, -1.1), (0.6, -1.68), (-0.6, -1.68)]),
                   ],
    "fugen": [([(0.8, 0.8), (0.8, 0.14)], "seite", 0.7, 1.3), ([(-0.62, 0.9), (-0.62, 0.14)], "seite", 0.7, 1.3), ([(0.006, 1.62), (0.5, 1.6), (0.53, 0.6)], "oben", 0.3, 1.1), ([(0.75, 2.2), (0.75, 0.55)], "oben", 0.2, 1.1), ([(-1.78, 0.96), (-1.78, 0.4)], "seite", 0.7, 1.3)],
    "masse": {"vorn": (0.8, 1.32, 0.362, 0.3), "hinten": (0.785, -1.32, 0.365, 0.33), "halb": 2.42, "auge": (-0.3, -0.42, 1.08), "lenkrad": (-0.3, 0.02, 0.88, 0.4), "innen": (0.86, 0.85, 0.12, 0.5, 1.235, 0.02, 0.66, 0.05), "tafel": (0.2, 0.9, 0.125),
              "seite": (-0.6, 0.55, 0.22, 0.74), "seiteX": (0.7, 1.1), "dach": (0.42, -0.85, -0.15, 1.15), "lichter": [], "felge": 13},
}


def late_model(gesicht=lambda a: None, dazu=(), **masse):
    def teile(a):
        a.ablage([(-0.66, 0.44), (-0.43, 0.48), (0.0, 0.51), (0.43, 0.48), (0.66, 0.44)], 0.42, 0.84)
        kaefig(a, 0.42, -0.62, -1.35, 0.72, 0.115)
        fensternetz(a, [(0.24, 0.96), (0.08, 1.17), (-0.5, 1.19), (-0.52, 0.95)])
        steinschutz(a, -0.33, (0.47, 0.88), (0.2, 1.19))
        # hoher Heckspoiler mit Seitenblechen
        spoiler(a, 0.93, -2.3, 0.2, 0.1, [(x, -2.42, 0.8) for x in (-0.62, 0.0, 0.62)])
        a.platte([(-1.72, 0.96), (-2.3, 0.96), (-2.4, 1.19), (-2.3, 1.19)], "seite", 0.93, 0.936, "lack", 0.0, True)
        # Unterkante der Nase, Bügel hinten, Endrohre, Tank
        a.platte([(-0.86, 2.36), (0.86, 2.36), (0.93, 2.2), (0.95, 1.75), (-0.95, 1.75), (-0.93, 2.2)], "oben", 0.085, 0.118, "schwarz", 0.006)
        luftfilter(a, 0.98)
        rohrbuegel(a, -2.46, 0.72, (0.4, 0.56), -0.3)
        a.kasten(-0.4, 0.4, -2.2, -1.72, 0.28, 0.7, "schwarz", 0.03)
        a.rohr([(0.6, 0.4, 0.17), (0.82, 0.1, 0.16), (0.99, -0.12, 0.17)], 0.05, "metall", 16, True)
        a.rohr([(0.9, 0.0, 0.165), (0.9925, -0.123, 0.17)], 0.043, "schwarz", 16, True)
        a.rohr([(-0.61, -1.32, 0.365), (0.61, -1.32, 0.365)], 0.04, "metall", 12)
        for x, y in ((0.4, 1.5), (0.4, 0.95), (0.6, 0.62)):
            a.niete(x, y, 0.012, "metall")
        gesicht(a)
    f = {**LATE, "masse": {**LATE["masse"], **masse}}
    return grundform(f, lambda a: None, list(dazu), teile)


# ---------------------------------------------------------------- Modified
def modified(bug, dach=1.36, radstand=2.77, V=(0.8, 0.35, 0.27), H=(0.79, 0.365, 0.33), kabine=0.0, flanke=0.93, heck=-2.05, spoilerhoch=0.12, gesicht=lambda a: None, dazu=(), felge=14, sitz=-0.3, hutze=False, halb=2.1, dachx=0.6, deck=0.0, maul=None, hinten=0.0):
    """bug = Motorhaube von der Nase bis zur Kabine [(längs, halbe Breite, unten, oben) …], kabine = Versatz der Kabine nach hinten,
    flanke = halbe Breite des Aufbaus, dachx = halbe Breite des Dachs, deck = so viel höher steht das Heck, hinten = so viel
    weiter reicht das Dach zurück, maul = Kühleröffnung vorn"""
    k, w, x, t = kabine, flanke, dachx, hinten
    vorn, b = bug[0][0], bug[-1][1]
    yv, yh = radstand / 2, -radstand / 2
    seite = [(0.3 - k, 0.97), (0.08 - k, dach - 0.13), (-0.72 - k - t, dach - 0.115), (-0.84 - k - t, 1.02)]
    aus = {"schweller": [], "breit": [], "schulter": [], "guertel": [], "dach": [], "mitte": []}
    for y, q, zu, zo in bug:
        for name, p in (("schweller", (q * 0.92, zu)), ("breit", (q, zu + (zo - zu) * 0.45)), ("schulter", (q * 0.98, zo - (zo - zu) * 0.1)), ("guertel", (q * 0.86, zo - 0.014)), ("dach", (q * 0.5, zo - 0.004)), ("mitte", (zo,))):
            aus[name].append((y, *p))
    plan = {
        "linien": {
            "schweller": aus["schweller"] + [(0.5, w * 0.94, 0.15), (-0.9, w * 0.97, 0.15), (heck + 0.3, w * 0.96, 0.24), (heck, w * 0.94, 0.4)],
            "breit": aus["breit"] + [(0.5, w * 0.98, 0.45), (0.2, w, 0.5), (yh, w, 0.6 + deck * 0.5), (heck, w * 0.98, 0.65 + deck * 0.5)],
            "schulter": aus["schulter"] + [(0.5, w * 0.97, 0.87), (0.2, w * 0.98, 0.895), (-0.7, w * 0.98, 0.94 + deck * 0.4), (yh, w * 0.975, 0.955 + deck), (heck, w * 0.955, 0.965 + deck)],
            "guertel": aus["guertel"] + [(0.5, max(x + 0.06, w * 0.82), 0.9), (0.2, max(x + 0.06, w * 0.8), 0.915), (-0.7, max(x + 0.06, w * 0.8), 0.952 + deck * 0.4), (yh, w * 0.84, 0.965 + deck), (heck, w * 0.84, 0.972 + deck)],
            "dach": aus["dach"] + [(0.42 - k, x + 0.02, 0.93), (0.1 - k, x, dach - 0.115), (-0.1 - k, x, dach - 0.05), (-0.45 - k, x, dach - 0.035), (-0.8 - k - t, x, dach - 0.05), (-0.95 - k - t, x + 0.005, dach - 0.13), (-1.45 - k - t * 0.4, x + 0.03, 0.99 + deck), (heck, x + 0.03, 0.976 + deck)],
            "mitte": aus["mitte"] + [(0.42 - k, 0.945), (0.1 - k, dach - 0.085), (-0.1 - k, dach - 0.018), (-0.45 - k, dach), (-0.8 - k - t, dach - 0.018), (-0.95 - k - t, dach - 0.1), (-1.45 - k - t * 0.4, 0.998 + deck), (heck, 0.978 + deck)],
        },
        "stellen": sorted({*(p[0] for p in bug), vorn - 0.12, *((p[0] + q[0]) / 2 for p, q in zip(bug, bug[1:]) if p[0] - q[0] > 0.45), 0.5, 0.418 - k, 0.1 - k, -0.1 - k, -0.45 - k, -0.8 - k - t, -0.95 - k - t, -1.45 - k - t * 0.4, heck}, reverse=True),
        "kante": {"schweller": 0.8, "schulter": 0.8, "guertel": 0.4, "dach": 0.65},
        "querkanten": {bug[-1][0]: (0.9, 5), 0.5: (0.9, 5), 0.1 - k: (0.7, 7), -0.8 - k - t: (0.7, 7), -1.45 - k - t * 0.4: (0.5, 6), vorn: (0.6, 5), heck: (0.9, 5)},
        "woelbung": {"bug": 0.02, "bug_ab": vorn - 0.2, "heck": 0.0, "heck_ab": heck + 0.2},
        "raeder": [(yv, 0.36, 0.001), (yh, 0.37, 0.44)], "haube_ab": 0.4,
        "oeffnungen": [*oeffnungen(scheibe_vorn(0.34 - k, 0.4 - k, 0.1 - k, x, x - 0.04), seite, [(-x + 0.07, -0.92 - k - t), (x - 0.07, -0.92 - k - t), (x - 0.04, -1.38 - k - t * 0.4), (-x + 0.04, -1.38 - k - t * 0.4)]),
                       *([oeffnung("vorn", vorn - 0.3, vorn + 0.4, 0.05, maul, 0.03)] if maul else [])],
        "fugen": [([(-0.55 - k, 0.93), (-0.55 - k, 0.17)], "seite", 0.6, 1.3), ([(0.006, 0.75), (b * 0.9, 0.75)], "oben", 0.5, 1.1)],
        "masse": {"vorn": (V[0], yv, V[1], V[2]), "hinten": (H[0], yh, H[1], H[2]), "halb": halb, "auge": (sitz, -0.38 - k, 1.13), "lenkrad": (sitz, 0.03 - k, 0.94, 0.4),
                  "innen": (w * 0.88, 0.89, 0.12 - k, 0.46 - k, dach - 0.075, 0.02 - k, 0.6, 0.05), "tafel": (0.2 - k, 0.94, 0.125), "seite": (-0.75, 0.4, 0.24, 0.8), "seiteX": (0.7, 1.1), "dach": (0.4, -0.78 - k, -0.12 - k, 1.2), "lichter": [], "felge": felge},
    }

    def teile(a):
        a.ablage([(-0.6, 0.36 - k), (-0.4, 0.39 - k), (0.0, 0.41 - k), (0.4, 0.39 - k), (0.6, 0.36 - k)], 0.4 - k, 0.88)
        kaefig(a, 0.32 - k, -0.6 - k, -1.2 - k, 0.54, 0.115)
        fensternetz(a, [(0.16 - k, 0.98), (0.02 - k, dach - 0.16), (-0.44 - k, dach - 0.15), (-0.46 - k, 0.97)])
        steinschutz(a, sitz, (0.4 - k, 0.93), (0.13 - k, dach - 0.13))
        if maul:
            waben(a, [(x * 0.95, z) for x, z in maul], 0.025, 1, 0.028)
        kruemmer(a, 1.3, b, 0.55, 4, 0.12, 0.7)
        # Vorderachse frei: Dreieckslenker, Dämpfer, Spurstange, Naben
        x, r, h = V[0] - V[2] * 0.55, V[1], next(q[1] for q in bug if q[0] <= yv + 0.1)
        for dy in (0.2, -0.2):
            a.rohr([(h * 0.8, yv + dy, 0.27), (x, yv, r - 0.11)], 0.014, "schwarz", 8, True)
            a.rohr([(h * 0.85, yv + dy * 0.8, 0.55), (x - 0.02, yv, r + 0.12)], 0.013, "schwarz", 8, True)
        a.rohr([(h * 0.95, yv - 0.02, 0.72), (x - 0.1, yv - 0.01, r - 0.08)], 0.022, "k-rot", 10, True)
        a.rohr([(h * 0.8, yv + 0.14, 0.3), (x, yv + 0.12, r - 0.02)], 0.01, "metall", 8, True)
        a.rohr([(x - 0.04, yv, r), (x + 0.08, yv, r)], r * 0.36, "dunkelmetall", 20, True)
        a.rohr([(-H[0] + H[2] * 0.52, yh, H[1]), (H[0] - H[2] * 0.52, yh, H[1])], 0.04, "metall", 12)
        # Rohrbügel vorn, hinten und an den Seiten
        if maul:
            rohrbuegel(a, vorn + 0.17, b * 1.15, (0.3, 0.52), 0.4)
        else:  # Bügel auf der flachen Nase
            q = bug[0][1]
            for y in (vorn - 0.05, vorn - 0.32):
                z = a.haut_z(0.0, y) or bug[0][3]
                a.rohr([(q * 0.8, y, z - 0.02), (q * 0.78, y + 0.03, z + 0.05), (q * 0.6, y + 0.05, z + 0.07), (0.0, y + 0.05, z + 0.07)], 0.014, "schwarz", 10, True)
            a.rohr([(q * 0.55, vorn, (a.haut_z(0.0, vorn - 0.05) or bug[0][3]) + 0.07), (q * 0.55, vorn - 0.27, (a.haut_z(0.0, vorn - 0.32) or bug[1][3]) + 0.07)], 0.012, "schwarz", 8, True)
        rohrbuegel(a, heck - 0.08, 0.7, (0.38, 0.56), -0.3)
        for z in (0.2, 0.33):
            a.rohr([(bug[-1][1], 0.95, z), (w * 0.9, 0.78, z), (w * 1.03, 0.6, z), (w * 1.035, -0.6, z), (w * 0.97, -0.75, z)], 0.017, "metall", 10, True)
        a.kasten(-0.36, 0.36, heck - 0.02, heck + 0.42, 0.28, 0.66, "schwarz", 0.03)
        if spoilerhoch:
            spoiler(a, w * 0.93, heck + 0.03, spoilerhoch, 0.05)
        if hutze:  # Luftfilterkasten auf der Haube
            z = a.haut_z(0.0, 0.95) + 0.02
            a.rumpf([(1.32, -0.15, 0.15, z - 0.12, z + 0.09), (1.26, -0.19, 0.19, z - 0.1, z + 0.14), (0.9, -0.2, 0.2, z - 0.08, z + 0.17), (0.7, -0.17, 0.17, z - 0.06, z + 0.1)], "lack", False, 2, 0.7,
                    [([(-0.13, z - 0.02), (0.13, z - 0.02), (0.13, z + 0.07), (-0.13, z + 0.07)], "vorn", 1.24, 1.5, "schwarz")])
        else:
            luftfilter(a, 0.8, 0.15, 0.08)
        gesicht(a)
    return grundform(plan, lambda a: None, list(dazu), teile)


# ---------------------------------------------------------------- Street Stock: Limousine aus glatten Blechen, 5,0 m lang
S_SEITE = [(0.56, 0.995), (0.2, 1.275), (-0.02, 1.325), (-0.86, 1.335), (-0.98, 1.015)]
STREET = {
    "linien": {
        "schweller": [(2.42, 0.8, 0.16), (2.25, 0.88, 0.15), (1.9, 0.92, 0.16), (0.85, 0.925, 0.17), (-0.85, 0.925, 0.17), (-1.9, 0.92, 0.24), (-2.5, 0.88, 0.36)],
        "breit": [(2.42, 0.84, 0.38), (2.25, 0.91, 0.42), (1.9, 0.945, 0.5), (1.372, 0.955, 0.58), (0.7, 0.955, 0.6), (-0.7, 0.955, 0.62), (-1.372, 0.955, 0.66), (-2.0, 0.945, 0.68), (-2.5, 0.9, 0.68)],
        "schulter": [(2.42, 0.82, 0.58), (2.25, 0.885, 0.69), (1.9, 0.92, 0.785), (1.372, 0.93, 0.862), (0.7, 0.935, 0.902), (0.0, 0.935, 0.922), (-0.7, 0.935, 0.943), (-1.372, 0.93, 0.965), (-2.0, 0.92, 0.98), (-2.5, 0.88, 0.978)],
        "guertel": [(2.42, 0.66, 0.622), (2.25, 0.71, 0.733), (1.9, 0.74, 0.828), (1.372, 0.765, 0.902), (0.7, 0.775, 0.94), (0.0, 0.78, 0.957), (-0.7, 0.775, 0.973), (-1.372, 0.77, 0.99), (-2.0, 0.76, 1.0), (-2.5, 0.74, 0.996)],
        "dach": [(2.42, 0.35, 0.632), (2.25, 0.4, 0.745), (1.9, 0.44, 0.843), (1.372, 0.5, 0.922), (0.85, 0.6, 0.962), (0.7, 0.66, 0.976), (0.2, 0.62, 1.295), (-0.1, 0.61, 1.372), (-0.5, 0.605, 1.388), (-0.95, 0.6, 1.368), (-1.2, 0.6, 1.275), (-1.75, 0.6, 1.04), (-2.0, 0.6, 1.013), (-2.5, 0.6, 1.004)],
        "mitte": [(2.42, 0.636), (2.25, 0.75), (1.9, 0.85), (1.372, 0.932), (0.85, 0.975), (0.7, 0.99), (0.2, 1.325), (-0.1, 1.408), (-0.5, 1.424), (-0.95, 1.402), (-1.2, 1.302), (-1.75, 1.05), (-2.0, 1.018), (-2.5, 1.008)],
    },
    "stellen": [2.42, 2.34, 2.18, 1.9, 1.62, 1.372, 1.05, 0.85, 0.7, 0.45, 0.2, -0.1, -0.5, -0.95, -1.2, -1.45, -1.75, -2.0, -2.5],
    "kante": {"schweller": 0.7, "schulter": 0.6, "guertel": 0.3, "dach": 0.5},
    "querkanten": {0.7: (0.7, 6), 0.2: (0.5, 7), -0.95: (0.5, 7), -1.75: (0.5, 6), 2.42: (0.5, 6), -2.5: (0.8, 5)},
    "woelbung": {"bug": 0.12, "bug_ab": 1.9, "bug_weite": 0.6, "heck": 0.04, "heck_ab": -2.2, "heck_weite": 0.4},
    "raeder": [(1.372, 0.36, 0.41), (-1.372, 0.36, 0.415)], "haube_ab": 0.6,
    "oeffnungen": oeffnungen(scheibe_vorn(0.6, 0.68, 0.19, 0.63, 0.57), S_SEITE, [(-0.53, -1.14), (0.53, -1.14), (0.55, -1.66), (-0.55, -1.66)]),
    "fugen": [([(0.52, 0.94), (0.52, 0.18)], "seite", 0.7, 1.3), ([(-0.66, 0.95), (-0.66, 0.18)], "seite", 0.7, 1.3), ([(0.006, 2.0), (0.6, 1.98), (0.66, 0.8)], "oben", 0.5, 1.2), ([(0.006, -1.86), (0.62, -1.86), (0.62, -2.4)], "oben", 0.8, 1.2)],
    "masse": {"vorn": (0.77, 1.372, 0.352, 0.27), "hinten": (0.77, -1.372, 0.352, 0.27), "halb": 2.46, "auge": (-0.34, -0.36, 1.15), "lenkrad": (-0.34, 0.08, 0.95, 0.4), "innen": (0.83, 0.9, 0.24, 0.66, 1.325, 0.1, 0.62, 0.06), "tafel": (0.3, 0.98, 0.125),
              "seite": (-0.6, 0.45, 0.26, 0.8), "seiteX": (0.7, 1.1), "dach": (0.42, -0.85, -0.15, 1.25), "lichter": [], "felge": 10},
}


def street(gesicht, dazu=(), linien=None, filter=True, **masse):
    def teile(a):
        a.ablage([(-0.62, 0.58), (-0.4, 0.64), (0.0, 0.67), (0.4, 0.64), (0.62, 0.58)], 0.58, 0.9)
        kaefig(a, 0.52, -0.6, -1.4, 0.72, 0.115)
        fensternetz(a, [(0.36, 1.015), (0.12, 1.26), (-0.5, 1.29), (-0.52, 1.005)])
        steinschutz(a, -0.34, (0.64, 0.95), (0.26, 1.25))
        rohrbuegel(a, -2.56, 0.68, (0.38, 0.54), -0.35, "schwarz", 0.022)
        a.rohr([(0.9, 0.9, 0.22), (0.965, 0.75, 0.22), (0.965, -0.75, 0.22), (0.9, -0.9, 0.22)], 0.022, "schwarz", 10, True)
        a.kasten(-0.38, 0.38, -2.3, -1.85, 0.24, 0.6, "schwarz", 0.03)
        a.rohr([(-0.6, -1.372, 0.352), (0.6, -1.372, 0.352)], 0.04, "metall", 12)
        if filter:
            luftfilter(a, 1.15)
        gesicht(a)
    f = {**STREET, "linien": {**STREET["linien"], **(linien or {})}, "masse": {**STREET["masse"], **masse}}
    return grundform(f, lambda a: None, list(dazu), teile)