# BMW M Hybrid V8 (GTP, auch EVO)
# Aus Foto (Bilder der Simulation von vorn, hinten, schräg oben): zwei breite sechseckige Nieren in der dicken Nase, daneben dunkle
# Lichtfelder mit zwei schrägen gelben Balken und weißen Lichtpunkten, breite offene Kotflügel in Karbon, Lufthutze mit Rahmen,
# Einlässe in den hinteren Kotflügeln, Rückleuchten als liegendes Y in dunklen Ecken.
from gtp import endplatten, grundteile, gtp, oeffnung, querrippen, streifen, waben

NIERE = [(0.045, 0.375), (0.33, 0.402), (0.505, 0.375), (0.52, 0.325), (0.4, 0.19), (0.12, 0.175), (0.045, 0.235)]
FELD = [(0.655, 0.5), (0.7, 0.545), (0.93, 0.625), (0.945, 0.6), (0.945, 0.27), (0.7, 0.215), (0.625, 0.225), (0.665, 0.33)]
BUG = [(-0.66, 0.155), (0.66, 0.155), (0.66, 0.05), (-0.66, 0.05)]
ECKE = [(0.63, 0.665), (0.955, 0.69), (0.965, 0.3), (0.9, 0.22), (0.7, 0.36), (0.63, 0.5)]


def anbauteile(a):
    grundteile(a, {"finne": [(-0.72, 1.0), (-1.3, 0.83), (-2.0, 0.65), (-2.3, 0.57), (-2.2, 0.68), (-2.12, 0.98), (-2.17, 1.095), (-1.62, 1.08), (-0.95, 1.055)], "fluegel": (-2.13, 1.0, 0.29, 0.985), "stege": (0.6,),
                   "lippe": ((0.0, 2.6, 0.115), (0.35, 2.6, 0.11), (0.7, 2.54, 0.08), (0.985, 2.38, 0.05)), "kamera": -0.14, "kamera_z": 1.135, "spiegel": (0.8, 1.1, 0.925), "spiegel_gross": (0.115, 0.055, 0.03)})
    endplatten(a, [(-2.02, 0.08), (-2.06, 0.6), (-2.2, 0.8), (-2.21, 1.05), (-2.24, 1.11), (-2.52, 1.13), (-2.535, 1.1), (-2.5, 0.86), (-2.46, 0.72), (-2.5, 0.5), (-2.44, 0.12)])
    # Nieren: heller Rahmen auf der Kante, Gitter tief innen
    for s in (1, -1):
        rand = [(s * x, z) for x, z in NIERE]
        waben(a, rand[::s], 0.11, 1, 0.04)
        for p, q in zip(rand, rand[1:] + rand[:1]):
            mx, mz = s * 0.29, 0.285
            weit = lambda r: (mx + (r[0] - mx) * 1.045, mz + (r[1] - mz) * 1.06)
            streifen(a, [weit(p), weit(q)], 0.011, "vorn", -0.0025, "metall", 1)
    # Lichtfeld: gelbe Doppelbalken, zwei weiße Lichtpunkte, Lochblech
    streifen(a, [(0.715, 0.375), (0.785, 0.535)], 0.02, "vorn", 0.012, "ledgelb", 1, True, 0.02)
    streifen(a, [(0.765, 0.385), (0.835, 0.55)], 0.02, "vorn", 0.012, "ledgelb", 1, True, 0.02)
    for x, z in ((0.892, 0.455), (0.89, 0.395)):
        a.auflegen([(x - 0.017, z - 0.019), (x + 0.017, z - 0.017), (x + 0.017, z + 0.021), (x - 0.017, z + 0.019)], "vorn", 0.01, "led", 1, 0.004, True, 0.04)
    waben(a, [(0.68, 0.34), (0.85, 0.37), (0.87, 0.35), (0.86, 0.29), (0.68, 0.24)], 0.012, 1, 0.024)
    # Kotflügel: Lamellen vorn, hochgestellte Kante außen
    querrippen(a, 0.7, 0.9, (1.6, 1.55, 1.5))
    for y0, y1, zu in ((1.62, 1.2, 0.028),):
        reihen = [[(0.925, y0 + (y1 - y0) * i / 8, a.haut_z(0.925, y0 + (y1 - y0) * i / 8) - 0.004), (0.95, y0 + (y1 - y0) * i / 8, a.haut_z(0.925, y0 + (y1 - y0) * i / 8) + zu * (i / 8) ** 0.6)] for i in range(9)]
        a.flaeche(reihen, "karbon", True)
    # Lufthutze mit rechteckigem Maul
    a.rumpf([(0.16, -0.15, 0.15, 1.0, 1.105), (0.02, -0.165, 0.165, 1.0, 1.125), (-0.35, -0.15, 0.15, 0.98, 1.1), (-0.85, -0.09, 0.09, 0.88, 0.99), (-1.2, -0.04, 0.04, 0.8, 0.88)], "lack", False, 3, 0.95)
    a.kasten(-0.15, 0.15, 0.125, 0.172, 1.028, 1.112, "karbon", 0.012)
    a.kasten(-0.128, 0.128, 0.13, 0.176, 1.042, 1.098, "schwarz", 0.008)
    for x in (-0.024, 0.0, 0.024):  # Kennleuchten über der Scheibe
        a.rohr([(x, 0.235, a.haut_z(x, 0.235) - 0.004), (x, 0.242, a.haut_z(x, 0.242) + 0.004)], 0.008, "led", 10)
    # Rückleuchten: liegendes Y aus zwei Linien
    for d in (0.0, 0.035):
        streifen(a, [(0.945, 0.655 - d * 0.4), (0.815 + d, 0.53)], 0.011, "vorn", 0.004, "rot", -1, True, 0.02)
        streifen(a, [(0.815 + d, 0.53), (0.94, 0.4 + d)], 0.011, "vorn", 0.004, "rot", -1, True, 0.02)
        streifen(a, [(0.815, 0.53 + d), (0.66, 0.545 + d)], 0.011, "vorn", 0.004, "rot", -1, True, 0.02)
    # Auspuff im Rücken
    a.rohr([(0.17, -1.42, 0.705), (0.175, -1.62, 0.735)], 0.05, "metall", 18, True, 1.25)
    a.rohr([(0.17, -1.42, 0.705), (0.175, -1.623, 0.735)], 0.043, "schwarz", 18, True, 1.25)


AUTO = gtp([
    oeffnung("vorn", 1.9, 2.8, 0.17, NIERE, 0.025),
    oeffnung("vorn", 1.7, 2.8, 0.2, [(0.545, 0.395), (0.605, 0.41), (0.64, 0.37), (0.59, 0.23), (0.5, 0.2), (0.55, 0.3)], 0.015),
    oeffnung("vorn", 1.7, 2.8, 0.022, FELD, 0.02, "schwarzglanz"),
    # Einlass vorn in den hinteren Kotflügeln
    oeffnung("vorn", -1.45, -0.6, 0.12, [(0.745, 0.7), (0.745, 0.8), (0.87, 0.8), (0.88, 0.7)], 0.02),
    # dunkle Fläche vor dem Hinterrad
    oeffnung("seite", 0.6, 1.3, 0.004, [(-0.62, 0.3), (-0.98, 0.52), (-1.16, 0.5), (-1.2, 0.2), (-0.62, 0.2)], 0.02, "karbon", "karbon"),
    oeffnung("oben", 0.5, 1.2, 0.03, [(0.1, -1.5), (0.25, -1.5), (0.28, -1.8), (0.14, -1.86)], 0.03, "dunkelmetall"),
    oeffnung("vorn", -2.8, -2.1, 0.03, ECKE, 0.02, "karbon"),
], anbauteile, {
    # dicke Nase mit Kante über den Nieren
    "dach": [(2.5, 0.3, 0.4), (2.3, 0.31, 0.468), (2.0, 0.32, 0.53), (1.7, 0.33, 0.57), (1.4, 0.36, 0.603), (1.18, 0.42, 0.636), (0.98, 0.468, 0.725), (0.7, 0.465, 0.848), (0.35, 0.435, 0.95), (0.0, 0.408, 0.992), (-0.4, 0.375, 0.985),
             (-0.8, 0.315, 0.928), (-1.2, 0.245, 0.842), (-1.6, 0.175, 0.75), (-2.0, 0.12, 0.655), (-2.38, 0.09, 0.57)],
    "mitte": [(2.5, 0.405), (2.3, 0.475), (2.0, 0.54), (1.7, 0.583), (1.4, 0.622), (1.18, 0.669), (0.98, 0.768), (0.7, 0.9), (0.35, 1.003), (0.0, 1.046), (-0.4, 1.038), (-0.8, 0.975), (-1.2, 0.886), (-1.6, 0.79), (-2.0, 0.685), (-2.38, 0.59)],
    "guertel": [(2.5, 0.52, 0.385), (2.3, 0.54, 0.45), (2.0, 0.55, 0.505), (1.7, 0.55, 0.538), (1.4, 0.55, 0.555), (1.15, 0.555, 0.572), (0.95, 0.565, 0.59), (0.6, 0.58, 0.61), (0.2, 0.585, 0.618), (-0.3, 0.57, 0.622), (-0.75, 0.53, 0.625),
                (-1.05, 0.485, 0.62), (-1.35, 0.42, 0.605), (-1.7, 0.35, 0.585), (-2.05, 0.28, 0.56), (-2.38, 0.24, 0.535)],
}, bug=BUG, vorn_oben=[(0.69, 1.66), (0.905, 1.64), (0.915, 1.22), (0.69, 1.24)], heck=[(-0.62, 0.5), (0.62, 0.5), (0.7, 0.34), (0.92, 0.2), (0.92, 0.05), (-0.92, 0.05), (-0.92, 0.2), (-0.7, 0.34)],
    kante={"schweller": 0.85, "schulter": 0.7, "kamm": 0.5, "guertel": 0.3, "dach": 0.45})
