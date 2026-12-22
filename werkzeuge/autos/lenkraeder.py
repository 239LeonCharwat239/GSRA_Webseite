# Rennlenkräder für bauen.py (Wunsch 22.12.: „Die Lenkräder sehen sehr unrealistisch aus“).
#
# Aufbau wie bei echten Rennlenkrädern: gefräste Trägerplatte mit Karbonfront, frei stehende Griffe mit Öffnungen für die
# Finger, kleine Taster mit Schutzring und Beschriftung, Drehschalter mit Skala, Daumenräder, Wippen dahinter und eine
# Schnellkupplung an der Lenksäule. Eigene Formen, keine Marken. Emblem und Bildschirm setzt die App ein (cockpit.ts).
#   Maße in Metern um die Lenkradmitte: x rechts, z oben, Fahrerseite nach −y.
import math

from formen import kreis


def spiegel(umriss):
    """rechte Hälfte (von oben Mitte bis unten Mitte) zum ganzen Umriss ergänzen"""
    return umriss + [(-x, z) for x, z in reversed(umriss)]


FARBEN = ("rot", "blau", "gruen", "gelb", "orange")


def kappe(farbe):
    return "k-" + farbe if farbe in FARBEN else farbe


def taster(a, x, z, y, farbe, text="", r=0.0062, unten=True):
    """Schutzring aus Metall, darin die Kappe; Beschriftung darunter oder darüber"""
    ring = [(math.cos(2 * math.pi * i / 24), math.sin(2 * math.pi * i / 24)) for i in range(25)]
    a.flaeche([[(x + c * r * f, y + t, z + s * r * f) for f, t in ((1.62, 0.0), (1.55, -0.003), (1.28, -0.0042), (1.14, -0.0036), (1.1, 0.0))] for c, s in ring], "dunkelmetall")
    a.flaeche([[(x + c * r * f, y + t, z + s * r * f) for f, t in ((1.0, 0.0), (1.0, -0.0042), (0.9, -0.0056), (0.6, -0.0052), (0.0, -0.005))] for c, s in ring], kappe(farbe))
    if text:
        a.text(text, x, z + (-1 if unten else 1) * (r * 1.62 + 0.003), y - 0.0003, 0.0037)


def drehschalter(a, x, z, y, farbe, text, stellung, r=0.0105):
    """Skala auf der Platte, gerändelter Knopf mit Zeiger"""
    ring = [2 * math.pi * i / 48 for i in range(49)]
    a.flaeche([[(x + math.cos(w) * r * f, y + t, z + math.sin(w) * r * f) for f, t in ((1.52, 0.0), (1.5, -0.0012), (1.12, -0.0012))] for w in ring], "schwarz")
    for k in range(11):
        w = math.radians(225 - 27 * k)
        c, s = math.cos(w), math.sin(w)
        q = 0.0003
        a.platte([(x + c * r * 1.22 - s * q, z + s * r * 1.22 + c * q), (x + c * r * 1.42 - s * q, z + s * r * 1.42 + c * q), (x + c * r * 1.42 + s * q, z + s * r * 1.42 - c * q), (x + c * r * 1.22 + s * q, z + s * r * 1.22 - c * q)],
                 "vorn", y - 0.00155, y - 0.001, "weiss")
    zahn = [r * (1.0 + 0.045 * math.cos(16 * w)) for w in ring]
    a.flaeche([[(x + math.cos(w) * q * f, y + t, z + math.sin(w) * q * f) for f, t in ((1.06, -0.0012), (1.0, -0.003), (0.92, -0.0115), (0.82, -0.013), (0.0, -0.0132))] for w, q in zip(ring, zahn)], kappe(farbe))
    w = math.radians(225 - 27 * stellung)
    c, s, q = math.cos(w), math.sin(w), 0.0009
    a.platte([(x + c * r * 0.1 - s * q, z + s * r * 0.1 + c * q), (x + c * r * 0.86 - s * q, z + s * r * 0.86 + c * q), (x + c * r * 0.86 + s * q, z + s * r * 0.86 - c * q), (x + c * r * 0.1 + s * q, z + s * r * 0.1 - c * q)],
             "vorn", y - 0.0138, y - 0.012, "weiss")
    a.text(text, x, z - r * 1.52 - 0.0045, y - 0.0003, 0.0044)


def daumenrad(a, x, z, y, farbe, halb=0.0055, r=0.0105):
    """Rändelrad, das oben aus der Platte schaut (Achse waagerecht)"""
    for s in (1, -1):
        reihen = []
        for i in range(29):
            w = math.pi * i / 28
            q = r * (1.0 + (0.05 if i % 2 else -0.05))
            reihen.append([(s * x - halb, y + 0.004 - math.sin(w) * r * 0.86, z + math.cos(w) * r * 0.9), (s * x - halb * 0.8, y + 0.004 - math.sin(w) * q, z + math.cos(w) * q),
                           (s * x + halb * 0.8, y + 0.004 - math.sin(w) * q, z + math.cos(w) * q), (s * x + halb, y + 0.004 - math.sin(w) * r * 0.86, z + math.cos(w) * r * 0.9)])
        a.flaeche(reihen, kappe(farbe))


def schraube(a, x, z, y, r=0.0034):
    n = 14
    ring = [2 * math.pi * i / n for i in range(n + 1)]
    a.flaeche([[(x + math.cos(w) * r * f, y + t, z + math.sin(w) * r * f) for f, t in ((1.0, 0.0), (0.96, -0.0014), (0.55, -0.0016), (0.5, -0.0004), (0.0, -0.0004))] for w in ring], "metall")


def griff(a, zug, dick, werkstoff="stoff", naht="naht"):
    """Griff entlang eines Zugs (x, z) mit ovalem Querschnitt; dick = [(quer in der Ebene, tief)]; Naht auf der Innenseite"""
    n = 22
    P = a.weich([(x, 0.0, z) for x, z in zug], 7)
    m = len(P)
    masse = a.weich([(q, t, 0.0) for q, t in dick], 7) if len(dick) == len(zug) else [(dick[0][0], dick[0][1], 0)] * m
    for s in (1, -1):
        reihen, faden = [], []
        for i, p in enumerate(P):
            vor, nach = P[max(0, i - 1)], P[min(m - 1, i + 1)]
            tx, tz = nach[0] - vor[0], nach[2] - vor[2]
            l = math.hypot(tx, tz)
            nx, nz = -tz / l, tx / l  # in der Lenkradebene nach außen
            q, t = masse[i][0], masse[i][1]
            zeile = []
            for k in range(n + 1):
                w = 2 * math.pi * k / n
                c, d = math.cos(w), math.sin(w)
                rr = (abs(c) ** 2.5 + abs(d) ** 2.5) ** (-1 / 2.5)  # leicht kantiges Oval, liegt voll in der Hand
                zeile.append((s * (p[0] + nx * c * rr * q), -d * rr * t, p[2] + nz * c * rr * q))
            reihen.append(zeile)
            w = math.radians(152)
            c, d = math.cos(w), math.sin(w)
            rr = (abs(c) ** 2.5 + abs(d) ** 2.5) ** (-1 / 2.5) * 1.012
            faden.append((p[0] + nx * c * rr * q, -d * rr * t, p[2] + nz * c * rr * q))
        mitte = lambda r: tuple(sum(q[j] for q in r[:-1]) / n for j in range(3))
        reihen = [[mitte(reihen[0])] * (n + 1)] + reihen + [[mitte(reihen[-1])] * (n + 1)]
        a.flaeche(reihen, werkstoff)
        a.rohr([(s * x, y, z) for x, y, z in faden[1:-1:2]], 0.0006, naht, 4)


def nabe(a, z=0.0):
    """Schnellkupplung und Lenksäule"""
    a.rohr([(0, 0.008, z), (0, 0.026, z)], 0.041, "dunkelmetall", 28)
    a.rohr([(0, 0.026, z), (0, 0.044, z)], 0.033, "metall", 28)
    a.rohr([(0, 0.044, z), (0, 0.056, z)], 0.038, "dunkelmetall", 28)
    a.rohr([(0, 0.056, z), (0, 0.33, z)], 0.02, "karbon", 18)


def wippen(a, x0, x1, z0, z1, y=0.028):
    """Schaltwippen aus Karbon hinter dem Lenkrad"""
    a.platte(a.rund([(x0, z0 + 0.012), (x0, z1 - 0.004), (x1 - 0.012, z1), (x1, z1 - 0.018), (x1 - 0.004, z0 + 0.004), (x1 - 0.022, z0)], 0.008), "vorn", y, y + 0.003, "karbon", 0.0008, True)
    a.platte(a.rund([(x0 - 0.018, z0 + 0.02), (x0 - 0.018, z1 - 0.012), (x0 + 0.02, z1 - 0.012), (x0 + 0.02, z0 + 0.02)], 0.004), "vorn", y - 0.012, y, "dunkelmetall", 0.001, True)


def gt(a):
    """GT3: oben und unten offen, Anzeige sitzt dahinter im Armaturenbrett"""
    nabe(a)
    rahmen = spiegel([(0.034, 0.05), (0.083, 0.057), (0.128, 0.071), (0.139, 0.057), (0.107, 0.031), (0.0985, 0.005), (0.1, -0.03), (0.122, -0.062), (0.119, -0.081), (0.078, -0.083), (0.05, -0.09)])
    a.platte(a.rund(rahmen, 0.009), "vorn", -0.007, 0.007, "dunkelmetall", 0.0016)
    front = spiegel([(0.034, 0.047), (0.08, 0.053), (0.096, 0.046), (0.094, 0.026), (0.092, 0.004), (0.094, -0.032), (0.106, -0.058), (0.096, -0.074), (0.074, -0.079), (0.047, -0.086)])
    a.platte(a.rund(front, 0.007), "vorn", -0.0175, -0.0065, "karbon", 0.0022)
    griff(a, [(0.115, 0.0985), (0.139, 0.083), (0.15, 0.05), (0.1535, 0.008), (0.1505, -0.035), (0.1385, -0.074), (0.114, -0.0925)],
          [(0.0105, 0.012), (0.0138, 0.0155), (0.0165, 0.0185), (0.0172, 0.0195), (0.0168, 0.019), (0.0145, 0.0165), (0.0108, 0.0125)])
    # Daumenmulde: kleiner Gummiblock am oberen Arm
    a.kissen((0.121, -0.007, 0.056), (0.013, 0.0105, 0.0095), "gummi", True)
    wippen(a, 0.052, 0.137, -0.012, 0.052)
    y = -0.0175
    links = [("rot", "PIT", -0.0805, 0.039), ("weiss", "FLASH", -0.0785, 0.0125), ("blau", "RADIO", -0.079, -0.014)]
    rechts = [("gruen", "ALT", 0.0805, 0.039), ("weiss", "WIPER", 0.0785, 0.0125), ("gelb", "BOX", 0.079, -0.014)]
    for f, t, x, z in links + rechts:
        taster(a, x, z, y, f, t)
    for f, t, x, z in [("schwarzglanz", "N", -0.0505, 0.0375), ("schwarzglanz", "LIM", 0.0505, 0.0375), ("orange", "MARK", -0.0225, 0.0375), ("schwarzglanz", "OK", 0.0225, 0.0375)]:
        taster(a, x, z, y, f, t, 0.0052)
    drehschalter(a, -0.0735, -0.0465, y, "blau", "TC", 4)
    drehschalter(a, -0.0268, -0.058, y, "schwarzglanz", "MAP", 2)
    drehschalter(a, 0.0268, -0.058, y, "schwarzglanz", "DISP", 5)
    drehschalter(a, 0.0735, -0.0465, y, "rot", "ABS", 6)
    daumenrad(a, 0.1015, 0.052, -0.0125, "gelb", 0.0045, 0.0085)
    for x, z in ((0.036, 0.018), (0.036, -0.022)):
        schraube(a, x, z, y), schraube(a, -x, z, y)


def formel(a):
    """Formel: breiter Karbonkörper mit Bildschirm, unten offen, vier Wippen"""
    nabe(a)
    rahmen = spiegel([(0.06, 0.071), (0.104, 0.068), (0.124, 0.05), (0.108, 0.034), (0.1, 0.0), (0.104, -0.028), (0.116, -0.05), (0.106, -0.07), (0.064, -0.082)])
    a.platte(a.rund(rahmen, 0.01), "vorn", -0.006, 0.014, "karbon", 0.002)
    front = spiegel([(0.056, 0.0675), (0.099, 0.0645), (0.111, 0.049), (0.098, 0.034), (0.0935, 0.0), (0.0965, -0.028), (0.104, -0.05), (0.097, -0.064), (0.06, -0.0765)])
    a.platte(a.rund(front, 0.009), "vorn", -0.0165, -0.0055, "karbon", 0.0025)
    griff(a, [(0.106, 0.062), (0.127, 0.0535), (0.1355, 0.028), (0.137, -0.005), (0.133, -0.038), (0.1205, -0.066), (0.1015, -0.078)],
          [(0.0105, 0.0125), (0.014, 0.016), (0.0165, 0.019), (0.0172, 0.0198), (0.0165, 0.019), (0.0145, 0.0168), (0.0112, 0.013)], "gummi", "naht")
    wippen(a, 0.05, 0.128, 0.002, 0.052, 0.026)
    wippen(a, 0.046, 0.112, -0.052, -0.012, 0.03)
    y = -0.0165
    # Schaltleuchten über dem Bildschirm (dunkel – Drehzahl steht nicht in jeder Runde)
    a.platte(a.rund([(-0.053, 0.0575), (0.053, 0.0575), (0.053, 0.0645), (-0.053, 0.0645)], 0.003), "vorn", y - 0.0012, y, "schwarz")
    for k in range(15):
        a.kissen((-0.049 + k * 0.007, y - 0.0012, 0.061), (0.0022, 0.0012, 0.0022), "ledaus", False, None, 1)
    for f, t, x, z in [("rot", "N", -0.0785, 0.0475), ("gelb", "BOX", -0.076, 0.022), ("blau", "RADIO", -0.0755, -0.0035), ("gruen", "OT", 0.0785, 0.0475), ("weiss", "PIT", 0.076, 0.022), ("orange", "MARK", 0.0755, -0.0035)]:
        taster(a, x, z, y, f, t, 0.0058)
    drehschalter(a, -0.0605, -0.0465, y, "gelb", "DIFF", 5, 0.0098)
    drehschalter(a, 0.0, -0.0585, y, "schwarzglanz", "MODE", 3, 0.0088)
    drehschalter(a, 0.0605, -0.0465, y, "rot", "ENG", 6, 0.0098)
    daumenrad(a, 0.0905, -0.022, -0.012, "blau", 0.0045, 0.0085)
    for x, z in ((0.0875, 0.0605), (0.092, -0.0605)):
        schraube(a, x, z, y, 0.0026), schraube(a, -x, z, y, 0.0026)


def prototyp(a):
    """Prototyp: eckiger Körper mit Bildschirm, Griffe mit Stoff bezogen, unten offen"""
    nabe(a)
    rahmen = spiegel([(0.07, 0.076), (0.112, 0.071), (0.13, 0.052), (0.112, 0.033), (0.105, 0.0), (0.108, -0.032), (0.123, -0.056), (0.113, -0.076), (0.07, -0.086)])
    a.platte(a.rund(rahmen, 0.008), "vorn", -0.006, 0.012, "dunkelmetall", 0.0018)
    front = spiegel([(0.066, 0.0725), (0.107, 0.0675), (0.116, 0.051), (0.102, 0.033), (0.0985, 0.0), (0.101, -0.032), (0.11, -0.055), (0.103, -0.07), (0.066, -0.0805)])
    a.platte(a.rund(front, 0.007), "vorn", -0.0165, -0.0055, "karbon", 0.0022)
    griff(a, [(0.112, 0.071), (0.1345, 0.0595), (0.1425, 0.031), (0.144, -0.004), (0.14, -0.041), (0.1265, -0.0715), (0.106, -0.083)],
          [(0.0105, 0.0125), (0.014, 0.0158), (0.0165, 0.0188), (0.0172, 0.0196), (0.0165, 0.0188), (0.0145, 0.0165), (0.011, 0.0128)])
    wippen(a, 0.054, 0.134, -0.008, 0.05)
    y = -0.0165
    for f, t, x, z in [("rot", "PIT", -0.0845, 0.0495), ("weiss", "FLASH", -0.0825, 0.0235), ("blau", "RADIO", -0.082, -0.0025), ("gruen", "HYB", 0.0845, 0.0495), ("gelb", "BOX", 0.0825, 0.0235), ("orange", "MARK", 0.082, -0.0025)]:
        taster(a, x, z, y, f, t, 0.006)
    drehschalter(a, -0.079, -0.043, y, "blau", "TC", 4, 0.0095)
    drehschalter(a, -0.029, -0.0605, y, "schwarzglanz", "MAP", 2, 0.0088)
    drehschalter(a, 0.029, -0.0605, y, "schwarzglanz", "BIAS", 6, 0.0088)
    drehschalter(a, 0.079, -0.043, y, "rot", "ABS", 5, 0.0095)
    for x, z in ((0.0965, 0.062), (0.0975, -0.0645)):
        schraube(a, x, z, y, 0.0028), schraube(a, -x, z, y, 0.0028)


def cup(a):
    """rundes Lenkrad mit Stoffbezug, drei Speichen und kleiner Tastenplatte; Anzeige dahinter"""
    nabe(a)
    R, n = 0.158, 72
    reihen, faden = [], []
    for i in range(n + 1):
        w = 2 * math.pi * i / n
        grund = 1.0 + 0.1 * max(0.0, math.cos(2 * w)) ** 4  # an den Griffstellen etwas dicker
        reihen.append([((R + math.cos(v) * 0.0148 * grund) * math.cos(w), -math.sin(v) * 0.0168 * grund, (R + math.cos(v) * 0.0148 * grund) * math.sin(w)) for v in (2 * math.pi * k / 18 for k in range(19))])
        v = math.radians(150)
        faden.append(((R + math.cos(v) * 0.0151 * grund) * math.cos(w), -math.sin(v) * 0.0171 * grund, (R + math.cos(v) * 0.0151 * grund) * math.sin(w)))
    a.flaeche(reihen, "stoff")
    for i in range(0, n, 12):
        a.rohr(faden[i:i + 13:2], 0.0006, "naht", 4)
    band = [[((R + math.cos(v) * 0.0154) * math.cos(w), -math.sin(v) * 0.0174, (R + math.cos(v) * 0.0154) * math.sin(w)) for v in (2 * math.pi * k / 18 for k in range(19))] for w in (math.radians(90 + d) for d in (-4, -2, 0, 2, 4))]
    a.flaeche(band, "k-gelb")
    # Speichen: gefräst, mit Langlöchern
    for w0 in (4, 176, 270):
        c, s = math.cos(math.radians(w0)), math.sin(math.radians(w0))
        D = lambda l: [(u * c - v * s, u * s + v * c) for u, v in l]
        breit = 0.019 if w0 != 270 else 0.024
        a.platte(a.rund(D([(0.03, -breit * 1.35), (0.075, -breit), (R - 0.006, -breit * 0.8), (R - 0.006, breit * 0.8), (0.075, breit), (0.03, breit * 1.35)]), 0.006), "vorn", -0.006, -0.001, "dunkelmetall", 0.0012)
    a.platte(kreis(0, 0, 0.052, 40), "vorn", -0.012, 0.008, "dunkelmetall", 0.0016)
    a.platte(a.rund(spiegel([(0.05, 0.026), (0.1, 0.022), (0.108, 0.006), (0.1, -0.012), (0.06, -0.03), (0.03, -0.05)]), 0.008), "vorn", -0.0165, -0.0058, "karbon", 0.002)
    y = -0.0165
    for f, t, x, z in [("rot", "PIT", -0.088, 0.006), ("weiss", "FLASH", -0.0655, 0.006), ("blau", "RADIO", -0.0535, -0.0185), ("gruen", "WIPER", 0.088, 0.006), ("gelb", "BOX", 0.0655, 0.006), ("orange", "MARK", 0.0535, -0.0185)]:
        taster(a, x, z, y, f, t, 0.0054)
    for k in range(6):
        w = math.radians(30 + 60 * k)
        schraube(a, math.cos(w) * 0.0365, math.sin(w) * 0.0365 - 0.002, y, 0.0026)
    wippen(a, 0.05, 0.122, -0.004, 0.05, 0.024)


LENKRAEDER = {"lenkrad-gt": gt, "lenkrad-formel": formel, "lenkrad-prototyp": prototyp, "lenkrad-cup": cup}
