# Einzelne Autos aus iRacing, so nah wie möglich am Original (Wunsch 22.12.: „jeder Prototyp muss dann 1:1 eigentlich so
# aussehen wie das Original, soweit wie möglich“). Ohne Schriftzüge und Markenzeichen.
#
# So entsteht ein Auto:
#   1. echte Maße suchen (Länge, Breite, Radstand, Spur, Reifen) – Quelle dazuschreiben,
#   2. Fotos von der Seite: Radstand in Bildpunkten = Radstand in Metern, daraus die Höhen und Stellen ablesen,
#   3. Linien, Umrisse und Anbauteile hier eintragen, bauen, neben die Fotos legen, nachbessern,
#   4. Namen in app/src/auto-datei.ts (EINZELN) eintragen.
# Alles selbst gezeichnet – keine fremden 3D-Modelle, keine Dateien aus iRacing.
#
# masse: vorn/hinten = Radmitte quer, längs, Halbmesser, Breite; halb = halbe Länge; auge = Fahrerauge; lenkrad = Mitte und
# Neigung; innen = Armaturenbrett und Dach (siehe InnenMasse in cockpit.ts); tafel = Anzeige; seite, seiteX, dach = Startnummer;
# lichter = Rücklichter; felge = Nummer der Felge (felgen.py).
import math

from formen import auspuff, diffusor, heckfluegel, kreis, lamellen, spiegel


def drin(p, umriss):
    x, y, innen = p[0], p[1], False
    for (ax, ay), (bx, by) in zip(umriss, umriss[1:] + umriss[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            innen = not innen
    return innen


def waben(a, umriss, tiefe, von=1, weite=0.03, strich=0.0022, werkstoff="dunkelmetall"):
    """Wabengitter in einer Öffnung vorn (von 1) oder hinten (−1); folgt der Haut in der Tiefe"""
    s = weite / math.sqrt(3)  # Kantenlänge
    e, f = [], []
    xs, zs = [p[0] for p in umriss], [p[1] for p in umriss]
    reihe, z = 0, min(zs) - weite
    while z < max(zs) + weite:
        x = min(xs) - weite + (weite / 2 if reihe % 2 else 0)
        while x < max(xs) + weite:
            for w in (30, 90, 150):
                p0 = (x + math.cos(math.radians(w)) * s, z + math.sin(math.radians(w)) * s)
                p1 = (x + math.cos(math.radians(w + 60)) * s, z + math.sin(math.radians(w + 60)) * s)
                if not (drin(p0, umriss) and drin(p1, umriss)):
                    continue
                dx, dz = p1[0] - p0[0], p1[1] - p0[1]
                l = math.hypot(dx, dz)
                nx, nz = -dz / l * strich, dx / l * strich
                ecken = []
                for qx, qz in ((p0[0] - nx, p0[1] - nz), (p1[0] - nx, p1[1] - nz), (p1[0] + nx, p1[1] + nz), (p0[0] + nx, p0[1] + nz)):
                    y = a.haut_y(qx, qz, von)
                    if y is None:
                        break
                    ecken.append((qx, y - von * tiefe, qz))
                if len(ecken) == 4:
                    f.append(tuple(range(len(e), len(e) + 4)))
                    e += ecken
            x += weite
        z += s * 1.5
        reihe += 1
    a.netz(e, f, werkstoff)


def streifen(a, punkte, breite, sicht, tiefe, werkstoff, von=1, spiegeln=False, fein=0.03):
    """schmales Band auf der Haut entlang eines Linienzugs (Lichtbänder, Kanten); breite in Metern"""
    reihen = []
    for (x0, y0), (x1, y1) in zip(punkte, punkte[1:]):
        k = max(1, int(math.dist((x0, y0), (x1, y1)) / fein))
        l = math.dist((x0, y0), (x1, y1))
        qx, qy = -(y1 - y0) / l * breite / 2, (x1 - x0) / l * breite / 2
        for i in range(k + ((x1, y1) == punkte[-1])):
            x, y = x0 + (x1 - x0) * i / k, y0 + (y1 - y0) * i / k
            paar = [a.auf(sicht, q, von) for q in ((x + qx, y + qy), (x - qx, y - qy))]
            if all(p[0] is not None for p in paar):
                reihen.append([tuple(p - n * tiefe) for p, n in paar])
    a.flaeche(reihen, werkstoff, spiegeln)


def kaefig(a, y_a, y_b, y_h, x_unten=0.62, innen=0.075):
    """Überrollkäfig: an A-Säule und Dach entlang (von y_a), Hauptbügel bei y_b, Streben nach hinten bis y_h, Türkreuz"""
    L = a.l
    d = lambda y, e=innen: (L["dach"][0](y) - e, y, L["dach"][1](y) - e * 0.7)
    r, w = 0.02, "kaefig"
    a.rohr([(L["guertel"][0](y_a) - 0.1, y_a, 0.45), (L["guertel"][0](y_a) - 0.085, y_a - 0.02, L["guertel"][1](y_a) - 0.06)] + [d(y_a + (y_b - y_a) * t) for t in (0.3, 0.45, 0.6, 0.8, 1.0)], r, w, 8, True)
    a.rohr([(x_unten + 0.06, y_b, 0.25), (x_unten + 0.09, y_b, 0.7), d(y_b), (0.0, y_b, L["mitte"][0](y_b) - 0.05)], r, w, 8, True)
    a.rohr([d(y_b), (x_unten - 0.05, y_h, L["guertel"][1](y_h) - 0.12)], r, w, 8, True)
    a.rohr([d(y_b), (-x_unten, y_b, 0.35)], r, w, 8)
    a.rohr([d(y_a + (y_b - y_a) * 0.42), (0.0, y_a + (y_b - y_a) * 0.42, L["mitte"][0](y_a + (y_b - y_a) * 0.42) - 0.055)], r, w, 8, True)
    y_t = min(y_a - 0.05, a.f["raeder"][0][0] - a.f["raeder"][0][2] - 0.05)  # hinter dem Vorderrad
    for z0, z1 in ((0.3, 0.62), (0.62, 0.3)):
        a.rohr([(x_unten + 0.1, y_t, z0), (x_unten + 0.13, (y_a + y_b) / 2, 0.46), (x_unten + 0.08, y_b, z1)], r, w, 8, True)


def unterboden(a, y0, ende, halb, z1, finnen):
    """Diffusor: ansteigende Fläche mit senkrechten Finnen bis fast zum Boden"""
    k = lambda t: 0.082 + (z1 - 0.082) * t ** 1.5
    a.flaeche([[(x, y0 + (ende - y0) * t / 8, k(t / 8)) for x in (-halb, halb)] for t in range(9)], "karbon")
    rand = [(y0 + (ende - y0) * t / 8, k(t / 8)) for t in range(3, 9)]
    for x in (*finnen, halb - 0.006):
        a.platte([(rand[0][0], 0.078), (ende + 0.02, 0.078), (ende - 0.012, 0.115), (ende - 0.012, z1 + (0.02 if x == halb - 0.006 else 0))] + rand[::-1], "seite", x - 0.005, x + 0.005, "karbon", 0.0, True)


def wischer(a, pkt):
    a.rohr([(x, y, a.haut_z(x, y) + 0.008) for x, y in pkt], 0.0055, "schwarz", 5)


def antennen(a, y, dach_y):
    z = a.haut_z(0.0, y)
    a.rohr([(0.0, y, z - 0.01), (0.0, y - 0.09, z + 0.2)], 0.0028, "schwarz", 5)
    a.kissen((0.0, dach_y, a.haut_z(0.0, dach_y) + 0.005), (0.028, 0.05, 0.016), "schwarz")


def schweller(a, x, vorn, hinten, z0=0.06, z1=0.078, auslauf=0.1):
    """Schwellerbrett, hinten zum Rad hin hochgezogen"""
    a.platte([(0.86, vorn + 0.03), (x - 0.03, vorn), (x, vorn - 0.12), (x + 0.012, hinten + 0.3), (x - 0.005, hinten + 0.06), (0.86, hinten)], "oben", z0, z1, "karbon", 0.003, True)
    a.platte([(hinten + 0.02, z0), (hinten + 0.42, z0), (hinten + 0.2, z0 + auslauf * 0.45), (hinten + 0.03, z0 + auslauf)], "seite", x - 0.018, x - 0.006, "karbon", 0.0, True)


# ---------------------------------------------------------------- Porsche 911 GT3 R (992)
# Länge 4619 mm, Radstand 2507 mm, Breite 2039 mm (vorn) / 2050 mm (hinten), Reifen 30/68-18 und 31/71-18. Aus dem Seitenfoto
# (228 Bildpunkte je Meter): Überhang vorn nur 0,87 m, hinten 1,24 m; Räder stehen fast ohne Luft in den Kotflügeln.
def porsche_992_gt3r(a):
    a.ablage([(-0.7, 0.8), (-0.4, 0.91), (0.0, 0.94), (0.4, 0.91), (0.7, 0.8)], 0.84, 0.75)
    a.splitter(0.985, 1.86, 0.056, 0.072, 0.05, 0.2)
    a.leitblech((2.06, 0.27), (1.82, 0.36), 0.07)
    a.leitblech((2.02, 0.385), (1.82, 0.47), 0.06)
    schweller(a, 1.0, 1.0, -0.68)
    # Front: Gitter, senkrechte Stege, seitliche Kanäle
    waben(a, [(-0.48, 0.345), (0.48, 0.345), (0.53, 0.19), (-0.53, 0.19)], 0.05, 1, 0.042)
    for x in (0.0, 0.27, -0.27):
        y = a.haut_y(x, 0.26)
        a.platte([(y - 0.012, 0.18), (y - 0.07, 0.18), (y - 0.07, 0.355), (y - 0.02, 0.355)], "seite", x - 0.006, x + 0.006, "karbon")
    waben(a, [(0.615, 0.335), (0.775, 0.32), (0.835, 0.205), (0.655, 0.195)], 0.05, 1, 0.042)
    waben(a, [(-0.775, 0.32), (-0.615, 0.335), (-0.655, 0.195), (-0.835, 0.205)], 0.05, 1, 0.042)
    # Scheinwerfer: großes stehendes Oval, vier Lichtpunkte mit Reflektoren, darüber die klare Scheibe
    for dx, dz in ((-0.046, 0.044), (0.046, 0.044), (-0.046, -0.044), (0.046, -0.044)):
        a.auflegen(kreis(0.712 + dx, 0.618 + dz, 0.036, 14), "vorn", 0.03, "metall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(0.712 + dx, 0.618 + dz, 0.03, 14), "vorn", 0.027, "reflektor", 1, 0.004, True, 0.05)
        a.auflegen(kreis(0.712 + dx, 0.618 + dz, 0.014, 8), "vorn", 0.023, "led", 1, 0.004, True, 0.05)
    a.auflegen(kreis(0.712, 0.618, 0.116, 28, 0.97), "vorn", 0.004, "glas", 1, 0.004, True, 0.05)
    # Auslass hinter dem Vorderrad und Einlass vor dem Hinterrad: Lamellen
    for k in range(6):
        z = 0.28 + k * 0.066
        aussen = min(a.haut_x(1.05, z), a.haut_x(0.96, z + 0.02)) - 0.008
        a.platte([(1.05, z), (0.955, z + 0.02), (0.955, z + 0.028), (1.05, z + 0.008)], "seite", 0.8, aussen, "karbon", 0.0, True)
    for k in range(5):
        z = 0.49 + k * 0.05
        aussen = min(a.haut_x(-0.4 - k * 0.02, z), a.haut_x(-0.6, z)) - 0.03
        a.platte([(-0.38 - k * 0.02, z), (-0.62, z + 0.012), (-0.62, z + 0.018), (-0.38 - k * 0.02, z + 0.006)], "seite", 0.8, aussen, "dunkelmetall", 0.0, True)
    # Tankstutzen im hinteren Seitenfenster
    for r, w, t in ((0.058, "rot", 0.004), (0.046, "schwarz", 0.0025), (0.03, "metall", 0.001)):
        a.auflegen(kreis(-0.54, 0.965, r, 18), "seite", t, w, 1, 0.004, True, 0.05)
    for x, y in ((0.3, 2.04), (0.6, 1.02)):
        a.niete(x, y, 0.016, "dunkelmetall")
    wischer(a, [(0.05, 0.88), (0.03, 0.62), (0.0, 0.34)])
    antennen(a, -0.72, -0.28)
    spiegel(a, 0.985, 0.56, 0.925, (0.84, 0.6, 0.8), (0.104, 0.066, 0.056))
    # Abschleppschlaufen
    a.rohr([(-0.3, 2.24, 0.435), (-0.3, 2.31, 0.42), (-0.34, 2.31, 0.42), (-0.34, 2.24, 0.435)], 0.006, "rot", 6)
    # Heck: Lamellen über dem Motor, Lichtband rundum, schwarze Schürze, zwei Endrohre in der Mitte
    lamellen(a, 0.02, 0.4, -1.63, -1.97, 7, 0.02)
    band = [(-0.9, 0.7), (-0.75, 0.742), (-0.6, 0.776), (-0.3, 0.791), (0.3, 0.791), (0.6, 0.776), (0.75, 0.742), (0.9, 0.7)]
    streifen(a, [(x, z + 0.008) for x, z in band], 0.013, "vorn", 0.006, "rot", -1)
    kaefig(a, 0.92, -0.42, -1.3)
    waben(a, [(-0.44, 0.44), (0.44, 0.44), (0.46, 0.31), (-0.46, 0.31)], 0.02, -1, 0.042)
    a.platte([(-0.17, 0.33), (-0.19, 0.43), (-0.13, 0.475), (0.13, 0.475), (0.19, 0.43), (0.17, 0.33)], "vorn", a.haut_y(0.1, 0.45, -1) - 0.004, a.haut_y(0.1, 0.45, -1) + 0.03, "karbon", 0.006)
    a.kasten(-0.04, 0.04, a.haut_y(0.0, 0.66, -1) + 0.02, a.haut_y(0.0, 0.66, -1) + 0.04, 0.625, 0.685, "dunkelmetall", 0.004)
    unterboden(a, -1.55, -2.27, 0.68, 0.25, (0.21, 0.45))
    auspuff(a, 0.078, a.haut_y(0.08, 0.38, -1) - 0.03, 0.375, 0.047)
    a.kasten(-0.03, 0.03, -2.32, -2.29, 0.2, 0.25, "rot", 0.004)
    a.fluegel(0.93, -1.93, 1.27, 0.4, -0.2, "karbon", 0.1, 0.05, 0.02)
    a.platte([(-1.9, 1.255), (-1.93, 1.33), (-2.3, 1.405), (-2.345, 1.385), (-2.32, 1.25), (-2.23, 1.16), (-2.05, 1.135), (-1.94, 1.17)], "seite", 0.93, 0.939, "karbon", 0.003, True)
    a.platte([(-1.62, 0.86), (-1.74, 0.86), (-1.87, 1.2), (-1.9, 1.315), (-1.95, 1.345), (-2.08, 1.365), (-2.08, 1.388), (-1.92, 1.375), (-1.85, 1.33), (-1.79, 1.2)], "seite", 0.394, 0.406, "karbon", 0.0, True)


# ---------------------------------------------------------------- Ferrari 296 GT3
# Radstand 2660 mm, Breite 2050 mm, Spur 1726 mm (vorn) / 1710 mm (hinten); Höhen aus Seitenfotos abgelesen
def ferrari_296_gt3(a):
    a.ablage([(-0.66, 0.955), (-0.4, 1.06), (0.0, 1.09), (0.4, 1.06), (0.66, 0.955)], 0.86, 0.755)
    a.splitter(0.99, 1.76, 0.056, 0.074, 0.06, 0.2)
    a.leitblech((2.04, 0.26), (1.68, 0.36), 0.085)
    a.leitblech((2.02, 0.39), (1.7, 0.49), 0.075)
    schweller(a, 1.005, 0.84, -0.96, 0.06, 0.078, 0.13)
    # Front: breites Wabengitter, seitliche Kanäle, Zusatzlampen dunkel
    waben(a, [(-0.585, 0.355), (0.585, 0.355), (0.63, 0.185), (-0.63, 0.185)], 0.045, 1, 0.044)
    for s in (1, -1):
        y = a.haut_y(s * 0.34, 0.3)
        a.platte([(y - 0.01, 0.17), (y - 0.075, 0.17), (y - 0.075, 0.37), (y - 0.02, 0.37)], "seite", s * 0.34 - 0.007, s * 0.34 + 0.007, "karbon")
    # Scheinwerfer: Lichtlinie oben, zwei Linsen darunter
    streifen(a, [(0.485, 0.512), (0.62, 0.576), (0.84, 0.668)], 0.011, "vorn", 0.012, "led", 1, True)
    for x, z in ((0.585, 0.527), (0.66, 0.553), (0.735, 0.583)):
        a.auflegen(kreis(x, z, 0.027, 14, 0.72), "vorn", 0.02, "metall", 1, 0.004, True, 0.05)
        a.auflegen(kreis(x, z, 0.013, 10, 0.72), "vorn", 0.016, "led", 1, 0.004, True, 0.05)
    a.auflegen(FERRARI_LAMPE, "vorn", 0.004, "glas", 1, 0.004, True, 0.05)
    kaefig(a, 1.0, -0.36, -0.95)
    # Haube: schräge Rampe im Auslass, zwei kleine Einlässe
    lamellen(a, 0.02, 0.33, 1.72, 1.5, 4, 0.03)
    # Kotflügel vorn: Karbonfeld mit Lamellen
    lamellen(a, 0.75, 0.885, 1.56, 1.06, 6, 0.018)
    for x, y in ((0.33, 2.03), (0.6, 1.12)):
        a.niete(x, y, 0.016, "dunkelmetall")
    wischer(a, [(0.05, 1.03), (0.03, 0.76), (0.0, 0.46)])
    antennen(a, -0.5, -0.05)
    spiegel(a, 0.985, 0.62, 0.905, (0.85, 0.62, 0.78), (0.1, 0.062, 0.05))
    # Motorraum: schwarze Abdeckung mit Kiemen an der Heckscheibe
    lamellen(a, 0.2, 0.42, -1.12, -1.3, 4, 0.02)
    # Heck: schmale Leuchten unter der Kante, Wabengitter, zwei hohe Endrohre
    a.auflegen([(0.4, 0.812), (0.8, 0.808), (0.8, 0.797), (0.4, 0.801)], "vorn", 0.006, "rot", -1)
    a.auflegen([(0.4, 0.788), (0.8, 0.784), (0.8, 0.775), (0.4, 0.779)], "vorn", 0.006, "rot", -1)
    waben(a, [(0.09, 0.715), (0.75, 0.715), (0.775, 0.62), (0.66, 0.535), (0.09, 0.535)], 0.012, -1, 0.04, 0.0026, "dunkelmetall")
    waben(a, [(-0.75, 0.715), (-0.09, 0.715), (-0.09, 0.535), (-0.66, 0.535), (-0.775, 0.62)], 0.012, -1, 0.04, 0.0026, "dunkelmetall")
    auspuff(a, 0.27, a.haut_y(0.27, 0.64, -1) - 0.035, 0.64, 0.056)
    a.kasten(-0.045, 0.045, -2.225, -2.19, 0.58, 0.68, "schwarz", 0.006)
    a.kasten(-0.035, 0.035, -2.23, -2.2, 0.595, 0.665, "rot", 0.004)
    unterboden(a, -1.7, -2.28, 0.8, 0.33, (0.2, 0.5))
    heckfluegel(a, 0.935, -1.98, 1.17, 0.35, 0.33, (-1.78, 0.93), 0.18)


FERRARI_LAMPE = [(0.44, 0.512), (0.6, 0.592), (0.87, 0.705), (0.89, 0.655), (0.82, 0.565), (0.62, 0.492), (0.47, 0.478)]
FERRARI_FENSTER = [([(0.56, 0.835), (0.16, 1.062), (-0.02, 1.092), (-0.2, 1.088), (-0.335, 1.05), (-0.325, 0.955), (-0.12, 0.85), (0.3, 0.828)], 0.42, 1.3)]
PORSCHE_FENSTER = [([(0.43, 0.835), (0.1, 1.075), (-0.07, 1.108), (-0.32, 1.108), (-0.3, 0.872), (0.0, 0.848)], 0.42, 1.3),
                   ([(-0.4, 1.1), (-0.66, 1.072), (-0.88, 1.012), (-1.02, 0.95), (-0.9, 0.922), (-0.385, 0.886)], 0.42, 1.3)]


def glas(vorn, hinten, seiten):
    return {"umrisse": [(u, "oben", a, b) for u, a, b in vorn + hinten] + [(u, "seite", a, b) for u, a, b in seiten], "tiefe": 0.008, "r": 0.028, "boden": "glas", "wand": "schwarz"}


ORIGINALE = {
    "porsche-992-gt3r": {
        "linien": {
            "schweller": [(2.31, 0.62, 0.16), (2.1, 0.86, 0.105), (1.8, 0.95, 0.088), (0.9, 0.925, 0.085), (-0.6, 0.94, 0.085), (-1.6, 0.94, 0.115), (-2.05, 0.87, 0.2), (-2.32, 0.78, 0.29)],
            "taille": [(2.31, 0.0), (1.44, 0.0), (0.9, 0.03), (0.2, 0.05), (-0.3, 0.035), (-0.7, 0.0), (-2.32, 0.0)],
            "breit": [(2.31, 0.7, 0.3), (2.1, 0.92, 0.35), (1.88, 1.01, 0.42), (1.65, 1.024, 0.47), (1.44, 1.024, 0.5), (1.12, 1.005, 0.5), (0.92, 0.955, 0.5), (0.6, 0.905, 0.5), (0.1, 0.895, 0.52), (-0.28, 0.91, 0.54), (-0.6, 0.985, 0.58),
                      (-1.067, 1.025, 0.6), (-1.6, 1.012, 0.6), (-2.0, 0.96, 0.6), (-2.32, 0.87, 0.6)],
            "schulter": [(2.31, 0.64, 0.42), (2.12, 0.81, 0.5), (1.9, 0.92, 0.605), (1.7, 0.968, 0.69), (1.44, 0.985, 0.742), (1.1, 0.962, 0.742), (0.85, 0.895, 0.722), (0.1, 0.878, 0.72), (-0.3, 0.892, 0.732), (-0.6, 0.945, 0.765),
                         (-1.067, 0.985, 0.79), (-1.6, 0.965, 0.778), (-2.0, 0.905, 0.752), (-2.32, 0.82, 0.73)],
            "kamm": [(2.31, 0.5, 0.44), (2.2, 0.62, 0.503), (2.0, 0.69, 0.622), (1.8, 0.722, 0.737), (1.6, 0.738, 0.812), (1.44, 0.745, 0.85), (1.2, 0.752, 0.866), (0.98, 0.768, 0.856), (0.75, 0.82, 0.806), (0.1, 0.836, 0.792),
                     (-0.3, 0.838, 0.808), (-0.6, 0.855, 0.846), (-1.067, 0.872, 0.892), (-1.6, 0.846, 0.888), (-2.0, 0.775, 0.866), (-2.32, 0.7, 0.848)],
            "guertel": [(2.31, 0.42, 0.446), (2.12, 0.47, 0.548), (1.9, 0.5, 0.635), (1.7, 0.525, 0.697), (1.44, 0.555, 0.757), (1.2, 0.59, 0.797), (1.0, 0.67, 0.828), (0.86, 0.742, 0.822), (0.5, 0.786, 0.812), (0.1, 0.792, 0.82),
                        (-0.3, 0.786, 0.838), (-0.6, 0.772, 0.868), (-1.0, 0.736, 0.912), (-1.4, 0.69, 0.93), (-1.8, 0.645, 0.915), (-2.1, 0.61, 0.9), (-2.32, 0.58, 0.905)],
            "dach": [(2.31, 0.25, 0.452), (2.12, 0.26, 0.558), (1.9, 0.27, 0.645), (1.7, 0.28, 0.7), (1.44, 0.31, 0.758), (1.2, 0.36, 0.8), (1.0, 0.52, 0.842), (0.88, 0.645, 0.858), (0.5, 0.63, 1.012), (0.28, 0.606, 1.1),
                     (0.0, 0.586, 1.18), (-0.25, 0.575, 1.207), (-0.6, 0.564, 1.192), (-0.95, 0.545, 1.128), (-1.35, 0.52, 1.02), (-1.75, 0.49, 0.93), (-2.05, 0.47, 0.905), (-2.32, 0.46, 0.93)],
            "mitte": [(2.31, 0.455), (2.12, 0.564), (1.9, 0.651), (1.7, 0.706), (1.44, 0.764), (1.2, 0.812), (1.0, 0.858), (0.88, 0.892), (0.5, 1.062), (0.28, 1.155), (0.0, 1.238), (-0.25, 1.26), (-0.6, 1.242), (-0.95, 1.172),
                      (-1.35, 1.06), (-1.75, 0.955), (-2.05, 0.918), (-2.32, 0.945)],
        },
        "stellen": [2.31, 2.21, 2.05, 1.86, 1.65, 1.44, 1.2, 1.0, 0.88, 0.5, 0.1, -0.25, -0.6, -0.95, -1.35, -1.75, -2.05, -2.2, -2.32],
        "kante": {"schweller": 0.7, "kamm": 0.05, "guertel": 0.3, "dach": 0.3},
        "querkanten": {0.88: (0.6, 7), 0.1: (0.25, 8), -2.32: (0.8, 6)}, "endkante": (0.35, 0.6),
        "woelbung": {"bug": 0.36, "bug_ab": 1.62, "bug_weite": 0.68, "heck": 0.42, "heck_ab": -1.35, "heck_weite": 0.95, "heck_hoch": 3.0, "heck_neigung": 0.36},
        "raeder": [(1.44, 0.322, 0.366), (-1.067, 0.335, 0.382)], "radhaus_innen": 0.55, "haube_ab": 0.86,
        "oeffnungen": [
            {"umrisse": [([(-0.8, 0.375), (-0.5, 0.395), (0.5, 0.395), (0.8, 0.375), (0.93, 0.2), (0.9, 0.1), (-0.9, 0.1), (-0.93, 0.2)], "vorn", 1.7, 2.6)], "tiefe": 0.003, "r": 0.04, "boden": "karbon", "wand": "schwarz"},
            {"umrisse": [([(-0.5, 0.36), (0.5, 0.36), (0.555, 0.175), (-0.555, 0.175)], "vorn", 1.9, 2.6)], "tiefe": 0.13, "r": 0.03},
            {"umrisse": [([(0.6, 0.352), (0.785, 0.335), (0.855, 0.19), (0.64, 0.18)], "vorn", 1.7, 2.6)], "tiefe": 0.11, "r": 0.03},
            # Haubenmulde: vorn tief (dort tritt die Kühlluft aus), zur Scheibe hin auslaufend
            {"keil": ([(-0.33, 1.83), (0.33, 1.83), (0.37, 1.5), (0.3, 1.1), (-0.3, 1.1), (-0.37, 1.5)], [(1.84, 1.3), (1.82, 0.588), (1.14, 0.832), (1.05, 1.3)], 0.06)},
            {"umrisse": [([(0.04, 1.8), (0.29, 1.8), (0.31, 1.66), (0.04, 1.66)], "oben", 0.3, 1.2)], "tiefe": 0.15, "r": 0.02},
            {"umrisse": [([(0.42, 1.95), (0.51, 1.9), (0.5, 1.8), (0.43, 1.82)], "oben", 0.3, 1.2)], "tiefe": 0.035, "r": 0.02},
            # Auslass hinter dem Vorderrad, Einlass im hinteren Kotflügel
            {"umrisse": [([(1.066, 0.235), (1.062, 0.63), (0.985, 0.705), (0.95, 0.6), (0.95, 0.235)], "seite", 0.6, 1.3)], "tiefe": 0.075, "r": 0.02},
            {"umrisse": [([(-0.635, 0.735), (-0.45, 0.728), (-0.335, 0.4), (-0.49, 0.47), (-0.6, 0.6)], "seite", 0.6, 1.3)], "tiefe": 0.12, "r": 0.03},
            {"umrisse": [([(-0.29, 0.645), (-0.07, 0.645), (-0.07, 0.612), (-0.29, 0.612)], "seite", 0.7, 1.3)], "tiefe": 0.01, "r": 0.015, "boden": "dunkelmetall", "wand": "schwarz"},
            {"umrisse": [([(0.82, 0.806), (0.1, 1.105), (-0.08, 1.138), (-0.4, 1.134), (-0.7, 1.1), (-0.95, 1.025), (-1.14, 0.94), (-0.95, 0.9), (-0.36, 0.858), (0.1, 0.828), (0.5, 0.812)], "seite", 0.42, 1.3)], "tiefe": 0.0035, "r": 0.03, "boden": "schwarz", "wand": "schwarz"},
            {"umrisse": [([(-0.7, 0.782), (-0.41, 0.918), (0, 0.95), (0.41, 0.918), (0.7, 0.782), (0.585, 0.19), (0, 0.14), (-0.585, 0.19)], "oben", 0.76, 1.6), ([(-0.53, -0.78), (0, -0.74), (0.53, -0.78), (0.49, -1.54), (0, -1.58), (-0.49, -1.54)], "oben", 0.9, 1.6)], "tiefe": 0.0035, "r": 0.03, "boden": "schwarz", "wand": "schwarz"},
            glas([([(-0.68, 0.795), (-0.4, 0.905), (0, 0.935), (0.4, 0.905), (0.68, 0.795), (0.595, 0.375), (0, 0.335), (-0.595, 0.375)], 0.78, 1.6)],
                 [([(-0.5, -0.82), (0, -0.78), (0.5, -0.82), (0.46, -1.5), (0, -1.55), (-0.46, -1.5)], 0.92, 1.6)], PORSCHE_FENSTER),
            {"umrisse": [(kreis(0.712, 0.618, 0.13, 28, 0.97), "vorn", 1.3, 2.7)], "tiefe": 0.004, "r": 0.004, "boden": "schwarz", "wand": "schwarz"},
            {"umrisse": [(kreis(0.712, 0.618, 0.117, 28, 0.97), "vorn", 1.3, 2.7)], "tiefe": 0.045, "r": 0.004, "boden": "dunkelmetall", "wand": "schwarz"},
            # Heck
            {"umrisse": [([(-0.93, 0.725), (-0.6, 0.806), (-0.3, 0.822), (0.3, 0.822), (0.6, 0.806), (0.93, 0.725), (0.92, 0.672), (0.6, 0.745), (0.3, 0.76), (-0.3, 0.76), (-0.6, 0.745), (-0.92, 0.672)], "vorn", -2.7, -1.55)], "tiefe": 0.012, "r": 0.02, "boden": "rotglas", "wand": "schwarz"},
            {"umrisse": [([(-0.42, -1.6), (0.42, -1.6), (0.44, -2.0), (-0.44, -2.0)], "oben", 0.6, 1.4)], "tiefe": 0.03, "r": 0.03},
            # Schlitz unter der Abrisskante, dunkle Aussparung darunter
            {"umrisse": [([(-0.4, 0.893), (0.4, 0.893), (0.42, 0.868), (-0.42, 0.868)], "vorn", -2.7, -1.9)], "tiefe": 0.05, "r": 0.011},
            {"umrisse": [([(-0.13, 0.71), (0.13, 0.71), (0.13, 0.625), (0.1, 0.6), (-0.1, 0.6), (-0.13, 0.625)], "vorn", -2.7, -1.9)], "tiefe": 0.05, "r": 0.02},
            {"umrisse": [([(-0.97, 0.575), (-0.8, 0.585), (-0.62, 0.545), (0.62, 0.545), (0.8, 0.585), (0.97, 0.575), (0.98, 0.33), (0.9, 0.17), (-0.9, 0.17), (-0.98, 0.33)], "vorn", -2.7, -1.62)], "tiefe": 0.005, "r": 0.03, "boden": "karbon", "wand": "schwarz"},
            {"umrisse": [([(-0.46, 0.455), (0.46, 0.455), (0.48, 0.295), (-0.48, 0.295)], "vorn", -2.7, -1.9)], "tiefe": 0.05, "r": 0.03},
            {"umrisse": [([(0.56, 0.47), (0.83, 0.52), (0.87, 0.36), (0.56, 0.3)], "vorn", -2.7, -1.6)], "tiefe": 0.06, "r": 0.025},
        ],
        "fugen": [([(0.9, 0.79), (0.92, 0.6), (0.915, 0.22), (0.8, 0.185), (0.013, 0.184), (-0.25, 0.33), (-0.37, 0.62), (-0.345, 0.86)], "seite", 0.6, 1.3),
                  ([(0.006, 2.16), (0.34, 2.12), (0.52, 1.98), (0.56, 1.7), (0.58, 1.35), (0.7, 0.93)], "oben", 0.4, 1.2), ([(-1.5, 0.42), (-1.6, 0.6), (-1.85, 0.63)], "seite", 0.6, 1.3)],
        "anbauteile": porsche_992_gt3r,
        "masse": {"vorn": (0.838, 1.44, 0.34, 0.3), "hinten": (0.845, -1.067, 0.355, 0.31), "halb": 2.32, "auge": (-0.34, -0.12, 1.02), "lenkrad": (-0.34, 0.33, 0.8, 0.4),
                  "innen": (0.83, 0.76, 0.47, 0.93, 1.165, 0.2, 0.7, 0.17), "tafel": (0.53, 0.852, 0.132), "seite": (-0.2, 0.72, 0.27, 0.73), "seiteX": (0.7, 1.2), "dach": (0.3, -0.62, -0.02, 1.1),
                  "lichter": [(-0.72, -2.0, 0.76), (0.0, -2.24, 0.79), (0.72, -2.0, 0.76)], "felge": 1},
    },
    "ferrari-296-gt3": {
        "linien": {
            "schweller": [(2.3, 0.7, 0.16), (2.1, 0.88, 0.105), (1.75, 0.94, 0.09), (0.85, 0.925, 0.088), (-0.95, 0.93, 0.088), (-1.75, 0.93, 0.12), (-2.05, 0.88, 0.22), (-2.2, 0.84, 0.3)],
            "taille": [(2.3, 0.0), (1.28, 0.0), (0.7, 0.045), (0.0, 0.065), (-0.5, 0.05), (-0.95, 0.0), (-2.2, 0.0)],
            "breit": [(2.3, 0.75, 0.29), (2.12, 0.94, 0.33), (1.75, 1.003, 0.43), (1.28, 1.022, 0.51), (0.92, 0.985, 0.52), (0.62, 0.93, 0.51), (0.1, 0.91, 0.53), (-0.4, 0.93, 0.56), (-0.85, 0.99, 0.6), (-1.38, 1.025, 0.62),
                      (-1.8, 1.012, 0.62), (-2.06, 0.975, 0.62), (-2.2, 0.95, 0.62)],
            "schulter": [(2.3, 0.72, 0.385), (2.14, 0.87, 0.47), (1.9, 0.94, 0.605), (1.6, 0.975, 0.72), (1.28, 0.985, 0.77), (0.98, 0.955, 0.75), (0.65, 0.895, 0.722), (0.1, 0.88, 0.716), (-0.3, 0.885, 0.726), (-0.6, 0.945, 0.79),
                         (-1.0, 0.985, 0.835), (-1.38, 0.992, 0.848), (-1.8, 0.978, 0.828), (-2.06, 0.945, 0.803), (-2.2, 0.925, 0.79)],
            "kamm": [(2.3, 0.64, 0.405), (2.14, 0.72, 0.495), (1.9, 0.765, 0.65), (1.6, 0.785, 0.808), (1.28, 0.792, 0.893), (1.05, 0.8, 0.87), (0.75, 0.826, 0.806), (0.1, 0.835, 0.797), (-0.28, 0.835, 0.822), (-0.52, 0.846, 0.915),
                     (-0.9, 0.85, 0.968), (-1.38, 0.842, 0.988), (-1.8, 0.828, 0.95), (-2.06, 0.815, 0.91), (-2.2, 0.81, 0.89)],
            "guertel": [(2.3, 0.56, 0.408), (2.14, 0.6, 0.492), (1.9, 0.62, 0.602), (1.6, 0.635, 0.705), (1.28, 0.655, 0.772), (1.1, 0.695, 0.808), (0.75, 0.765, 0.808), (0.1, 0.785, 0.818), (-0.3, 0.765, 0.85), (-0.62, 0.71, 0.888),
                        (-1.0, 0.675, 0.905), (-1.4, 0.665, 0.915), (-1.85, 0.665, 0.908), (-2.2, 0.67, 0.892)],
            "dach": [(2.3, 0.33, 0.412), (2.14, 0.35, 0.497), (1.9, 0.37, 0.597), (1.6, 0.4, 0.686), (1.28, 0.46, 0.76), (1.1, 0.62, 0.815), (0.75, 0.625, 0.938), (0.3, 0.578, 1.105), (-0.08, 0.56, 1.152), (-0.4, 0.55, 1.142),
                     (-0.75, 0.53, 1.08), (-1.15, 0.5, 0.988), (-1.55, 0.47, 0.938), (-1.95, 0.46, 0.916), (-2.2, 0.46, 0.902)],
            "mitte": [(2.3, 0.415), (2.14, 0.502), (1.9, 0.605), (1.6, 0.698), (1.28, 0.776), (1.1, 0.828), (0.75, 0.965), (0.3, 1.145), (-0.08, 1.19), (-0.4, 1.176), (-0.75, 1.11), (-1.15, 1.003), (-1.55, 0.948), (-1.95, 0.924), (-2.2, 0.908)],
        },
        "stellen": [2.3, 2.2, 2.04, 1.78, 1.5, 1.28, 1.1, 0.75, 0.3, -0.08, -0.3, -0.5, -0.75, -1.15, -1.5, -1.85, -2.06, -2.2],
        "kante": {"schweller": 0.7, "kamm": 0.22, "guertel": 0.4, "dach": 0.4},
        "querkanten": {1.1: (0.7, 6), 0.3: (0.35, 7), -2.2: (0.9, 5)}, "endkante": (0.55, 0.8),
        "woelbung": {"bug": 0.31, "bug_ab": 1.7, "heck": 0.13, "heck_ab": -1.75, "heck_neigung": 0.12},
        "raeder": [(1.28, 0.327, 0.371), (-1.38, 0.337, 0.385)], "radhaus_innen": 0.55, "haube_ab": 1.0,
        "oeffnungen": [
            {"umrisse": [([(-0.9, 0.42), (-0.66, 0.4), (0.66, 0.4), (0.9, 0.42), (0.95, 0.26), (0.92, 0.1), (-0.92, 0.1), (-0.95, 0.26)], "vorn", 1.7, 2.6)], "tiefe": 0.003, "r": 0.03, "boden": "karbon", "wand": "schwarz"},
            {"umrisse": [([(-0.6, 0.37), (0.6, 0.37), (0.65, 0.17), (-0.65, 0.17)], "vorn", 1.85, 2.6)], "tiefe": 0.13, "r": 0.025},
            {"umrisse": [([(0.715, 0.385), (0.87, 0.4), (0.885, 0.25), (0.73, 0.2)], "vorn", 1.75, 2.6)], "tiefe": 0.09, "r": 0.025},
            # Haube: breiter Auslass, zwei kleine Einlässe
            {"umrisse": [([(-0.4, 1.77), (0.4, 1.77), (0.345, 1.46), (-0.345, 1.46)], "oben", 0.3, 1.2)], "tiefe": 0.075, "r": 0.03},
            {"umrisse": [([(0.14, 1.34), (0.22, 1.33), (0.215, 1.245), (0.145, 1.25)], "oben", 0.3, 1.2)], "tiefe": 0.03, "r": 0.02},
            # Kotflügel: Karbonfeld mit offenen Schlitzen über dem Rad
            {"umrisse": [([(0.725, 1.62), (0.905, 1.58), (0.915, 1.02), (0.725, 1.0)], "oben", 0.6, 1.2)], "tiefe": 0.003, "r": 0.04, "boden": "karbon", "wand": "schwarz"},
            {"umrisse": [([(0.75, y), (0.89, y - 0.01), (0.89, y - 0.05), (0.75, y - 0.04)], "oben", 0.6, 1.2) for y in (1.55, 1.465, 1.38, 1.295, 1.21, 1.125)], "tiefe": 0.024, "r": 0.008},
            # offener Kotflügel hinter dem Vorderrad, Einlass im hinteren Kotflügel (zeigt nach vorn)
            {"umrisse": [([(0.885, 0.24), (0.88, 0.54), (0.79, 0.665), (0.7, 0.62), (0.69, 0.24)], "seite", 0.6, 1.3)], "tiefe": 0.075, "r": 0.03},
            {"umrisse": [([(0.755, 0.9), (0.82, 0.915), (0.9, 0.885), (0.93, 0.8), (0.885, 0.745), (0.8, 0.755)], "vorn", -0.95, -0.2)], "tiefe": 0.16, "r": 0.03},
            {"umrisse": [([(-0.12, 0.66), (0.0, 0.66), (0.0, 0.632), (-0.12, 0.632)], "seite", 0.7, 1.3)], "tiefe": 0.01, "r": 0.012, "boden": "schwarz", "wand": "schwarz"},
            {"umrisse": [([(0.8, 0.822), (0.38, 1.055), (0.14, 1.098), (-0.02, 1.112), (-0.22, 1.108), (-0.375, 1.066), (-0.36, 0.945), (-0.13, 0.828), (0.3, 0.812)], "seite", 0.42, 1.3)], "tiefe": 0.0035, "r": 0.03, "boden": "schwarz", "wand": "schwarz"},
            glas([([(-0.64, 0.965), (-0.4, 1.06), (0, 1.09), (0.4, 1.06), (0.64, 0.965), (0.555, 0.35), (0, 0.31), (-0.555, 0.35)], 0.78, 1.6)],
                 [([(-0.47, -0.52), (0, -0.48), (0.47, -0.52), (0.435, -0.98), (0, -1.02), (-0.435, -0.98)], 0.9, 1.6)], FERRARI_FENSTER),
            {"umrisse": [(kreis(-0.66, 0.985, 0.046, 18), "seite", 0.42, 1.3)], "tiefe": 0.01, "r": 0.004, "boden": "dunkelmetall", "wand": "schwarz"},
            {"umrisse": [([(-0.44, -1.08), (0.44, -1.08), (0.5, -1.45), (0.46, -1.96), (-0.46, -1.96), (-0.5, -1.45)], "oben", 0.7, 1.4)], "tiefe": 0.003, "r": 0.06, "boden": "karbon", "wand": "schwarz"},
            {"umrisse": [([(0.18, -1.11), (0.43, -1.11), (0.45, -1.31), (0.2, -1.31)], "oben", 0.7, 1.4)], "tiefe": 0.03, "r": 0.02},
            # Scheinwerfer: großes dunkles Dreieck, das in den Kotflügel läuft
            {"umrisse": [(FERRARI_LAMPE, "vorn", 1.4, 2.7)], "tiefe": 0.032, "r": 0.018, "boden": "schwarz", "wand": "schwarz"},
            # Heck: Leuchten, großes dunkles Feld, untere Schürze
            {"umrisse": [([(0.36, 0.83), (0.84, 0.825), (0.84, 0.765), (0.38, 0.77)], "vorn", -2.7, -1.85)], "tiefe": 0.014, "r": 0.015, "boden": "rotglas", "wand": "schwarz"},
            {"umrisse": [([(-0.86, 0.745), (0.86, 0.745), (0.885, 0.62), (0.74, 0.5), (-0.74, 0.5), (-0.885, 0.62)], "vorn", -2.7, -1.85)], "tiefe": 0.03, "r": 0.04, "boden": "schwarz", "wand": "schwarz"},
            {"umrisse": [([(-0.88, 0.41), (0.88, 0.41), (0.92, 0.2), (-0.92, 0.2)], "vorn", -2.7, -1.85)], "tiefe": 0.05, "r": 0.02},
        ],
        "fugen": [([(0.67, 0.81), (0.66, 0.6), (0.65, 0.21), (-0.12, 0.21), (-0.3, 0.38), (-0.42, 0.62), (-0.4, 0.93)], "seite", 0.6, 1.3),
                  ([(0.006, 2.13), (0.4, 2.09), (0.61, 1.88), (0.665, 1.45), (0.68, 1.13)], "oben", 0.4, 1.2), ([(-1.8, 0.42), (-1.88, 0.66), (-2.1, 0.7)], "seite", 0.6, 1.3)],
        "anbauteile": ferrari_296_gt3,
        "masse": {"vorn": (0.848, 1.28, 0.345, 0.3), "hinten": (0.85, -1.38, 0.355, 0.31), "halb": 2.32, "auge": (-0.34, -0.14, 0.99), "lenkrad": (-0.34, 0.31, 0.79, 0.4),
                  "innen": (0.86, 0.755, 0.47, 0.96, 1.215, 0.24, 0.77, 0.15), "tafel": (0.51, 0.846, 0.132), "seite": (-0.3, 0.6, 0.27, 0.72), "seiteX": (0.7, 1.2), "dach": (0.3, -0.42, 0.16, 1.05),
                  "lichter": [(-0.6, -2.2, 0.795), (0.6, -2.2, 0.795)], "felge": 2},
    },
}
