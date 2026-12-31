# C&R Racing Silver Crown Car (Asphalt-Einsitzer mit Vollverkleidung, V8 vorn, Fahrer im Rohrkäfig)
# Maße aus Quellen: Radstand mindestens 96 Zoll = 2438 mm (Regel der Serie laut Forum, unbestätigt). Alles Übrige aus Foto: breite
# Keilnase vor den Vorderrädern, hohe Haube mit dreieckiger Hutze, flache Seitenkästen zwischen den Rädern, runder Buckel hinten.
from sprint import HOCH, sprintwagen

R, V, H, SITZ = 2.438, (0.805, 0.33, 0.25), (0.8, 0.355, 0.36), 0.9
VERSATZ = 0.05 - SITZ + R / 2  # der Sprintwagen-Bausatz rechnet ab den Augen des Fahrers und 0,2 m tiefer
P = lambda x, y, z: (x, y + VERSATZ, z - HOCH)


def spanten(*s):
    return [(y + VERSATZ, x0, x1, z0 - HOCH, z1 - HOCH) for y, x0, x1, z0, z1 in s]


def kasten(a, x0, x1, y0, y1, z0, z1, stoff, fase=0.0, spiegeln=False):
    a.kasten(x0, x1, y0 + VERSATZ, y1 + VERSATZ, z0 - HOCH, z1 - HOCH, stoff, fase, spiegeln)


def platte(a, u, x0, x1, stoff, fase=0.0, spiegeln=False):
    """Blechteil mit Umriss von der Seite; x0 = 0 heißt über die ganze Breite"""
    a.platte([(y + VERSATZ, z - HOCH) for y, z in u], "seite", x0 or -x1, x1, stoff, fase, spiegeln)


def mehr(a):
    # Nase: Blechkasten mit klaren Kanten, vorn fast senkrecht, oben schräg nach hinten ansteigend
    platte(a, [(2.0, 0.09), (2.03, 0.12), (2.035, 0.335), (2.0, 0.385), (1.8, 0.475), (1.585, 0.585), (1.57, 0.57), (1.57, 0.1)], 0.0, 0.81, "lack", 0.022)
    a.rumpf(spanten((1.7, -0.4, 0.4, 0.3, 0.55), (1.45, -0.36, 0.36, 0.3, 0.615), (1.0, -0.33, 0.33, 0.3, 0.7), (0.7, -0.32, 0.32, 0.3, 0.8)), "lack", False, 3, 0.3)
    # Kiel auf der Haube, der sich zur großen Hutze öffnet; ihr Maul ist ein breites, unten schmaleres Trapez und wirklich offen
    maul = [(-0.215, 1.03), (0.215, 1.03), (0.225, 0.985), (0.1, 0.855), (-0.1, 0.855), (-0.225, 0.985)]
    a.rumpf(spanten((1.62, -0.03, 0.03, 0.45, 0.585), (1.3, -0.12, 0.12, 0.5, 0.71), (1.0, -0.24, 0.24, 0.6, 0.86), (0.72, -0.335, 0.335, 0.66, 1.06), (0.5, -0.36, 0.36, 0.7, 1.13), (0.24, -0.35, 0.35, 0.75, 1.13)), "lack", False, 3, 0.4,
            [([(x, z - HOCH) for x, z in maul], "vorn", 0.5 + VERSATZ, 1.6 + VERSATZ, "schwarz")])
    # Kühlschlitz, zwei runde Öffnungen, rote Felder unten an der Nase
    kasten(a, -0.29, 0.29, 1.98, 2.036, 0.135, 0.185, "schwarz", 0.006)
    a.rohr([P(0.47, 1.98, 0.19), P(0.47, 2.037, 0.19)], 0.034, "schwarz", 22, True)
    kasten(a, 0.55, 0.72, 1.98, 2.0365, 0.165, 0.2, "rot", 0.003, True)
    platte(a, [(1.6, 0.578), (1.6, 0.606), (1.9, 0.452), (1.9, 0.43)], 0.772, 0.8, "metall", 0.003, True)  # Blechstreifen auf der Außenkante
    # Seitenkästen zwischen den Rädern mit stehendem Abweisblech hinten
    platte(a, [(0.7, 0.07), (0.83, 0.13), (0.815, 0.33), (0.72, 0.455), (0.45, 0.53), (-0.4, 0.575), (-0.79, 0.58), (-0.79, 0.075)], 0.28, 0.955, "lack", 0.024, True)
    kasten(a, 0.36, 0.93, -0.806, -0.79, 0.38, 0.7, "metall", 0.003, True)
    kasten(a, 0.94, 0.9585, -0.6, -0.5, 0.19, 0.32, "metall", 0.004, True)
    kasten(a, 0.945, 0.9605, -0.585, -0.515, 0.205, 0.305, "schwarz", 0.004, True)
    a.rohr([P(0.62, 1.219, 0.4), P(0.45, 1.3, 0.5)], 0.02, "schwarz", 8, True)
    # großer runder Buckel (Tank) hinter dem Fahrer, seitliche Lüftungsöffnung davor
    a.rumpf(spanten((-0.68, -0.4, 0.4, 0.42, 1.08), (-0.9, -0.44, 0.44, 0.32, 1.12), (-1.25, -0.44, 0.44, 0.26, 1.07), (-1.55, -0.39, 0.39, 0.27, 0.92), (-1.74, -0.28, 0.28, 0.36, 0.72)), "lack", False, 3, 0.45)
    # Käfig: lange Streben von der Dachkante zur Nase, Streben nach hinten
    a.rohr([P(0.285, -0.12, 1.5), P(0.35, 0.65, 1.04), P(0.43, 1.52, 0.6)], 0.021, "schwarz", 10, True)
    a.rohr([P(0.285, -0.78, 1.48), P(0.36, -1.15, 1.1)], 0.018, "schwarz", 10, True)
    # Rohrbügel hinten
    a.rohr([P(0.42, -1.3, 0.62), P(0.56, -1.66, 0.62), P(0.5, -1.82, 0.62), P(0.0, -1.85, 0.62)], 0.017, "metall", 10, True)
    a.rohr([P(0.3, -1.3, 0.24), P(0.32, -1.72, 0.26), P(0.3, -1.84, 0.62)], 0.015, "metall", 10, True)
    a.rohr([P(-0.3, -1.72, 0.26), P(0.3, -1.72, 0.26)], 0.015, "metall", 10)


AUTO = sprintwagen(R, V, H, 1.93, sitz=SITZ, breit=0.33, zylinder=0, kopf=1.33, tank=0.54, stossstange=False, helm=0.98, mehr=mehr, felge=13)
