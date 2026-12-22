# Bausteine für einzelne Autos (originale.py, gt3.py …): was viele Rennwagen gemeinsam haben, an der Form des jeweiligen
# Autos ausgerichtet – Gitter, Lichtbänder, Käfig, Schweller, Diffusor, Flügel.
import math

from formen import spiegel


def drin(p, umriss):
    x, y, innen = p[0], p[1], False
    for (ax, ay), (bx, by) in zip(umriss, umriss[1:] + umriss[:1]):
        if (ay > y) != (by > y) and x < (bx - ax) * (y - ay) / (by - ay) + ax:
            innen = not innen
    return innen


def waben(a, umriss, tiefe, von=1, weite=0.03, strich=0.0022, werkstoff="dunkelmetall"):
    """Wabengitter in einer Öffnung vorn (von 1), hinten (−1) oder oben (0, Umriss quer–längs); folgt der Haut in der Tiefe"""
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
                    y = a.haut_y(qx, qz, von) if von else a.haut_z(qx, qz)
                    if y is None:
                        break
                    ecken.append((qx, y - von * tiefe, qz) if von else (qx, qz, y - tiefe))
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
    y_u = max(y_b, a.f["raeder"][1][0] + a.f["raeder"][1][2] + 0.05)  # unten vor dem Hinterrad
    a.rohr([(x_unten + 0.06, y_u, 0.25), (x_unten + 0.09, y_u, 0.7), d(y_b), (0.0, y_b, L["mitte"][0](y_b) - 0.05)], r, w, 8, True)
    a.rohr([d(y_b), (x_unten - 0.05, y_h, L["guertel"][1](y_h) - 0.12)], r, w, 8, True)
    a.rohr([d(y_b), (-x_unten, y_u, 0.35)], r, w, 8)
    a.rohr([d(y_a + (y_b - y_a) * 0.42), (0.0, y_a + (y_b - y_a) * 0.42, L["mitte"][0](y_a + (y_b - y_a) * 0.42) - 0.055)], r, w, 8, True)
    y_t = min(y_a - 0.05, a.f["raeder"][0][0] - a.f["raeder"][0][2] - 0.05)  # hinter dem Vorderrad
    for z0, z1 in ((0.3, 0.62), (0.62, 0.3)):
        a.rohr([(x_unten + 0.1, y_t, z0), (x_unten + 0.13, (y_a + y_b) / 2, 0.46), (x_unten + 0.08, y_u, z1)], r, w, 8, True)


def unterboden(a, y0, ende, halb, z1, finnen, ueber=None):
    """Diffusor: ansteigende Fläche mit senkrechten Finnen bis fast zum Boden; mit ueber folgt er der Rundung des Hecks und
    steht überall gleich weit heraus"""
    k = lambda t: 0.082 + (z1 - 0.082) * t ** 1.5
    bis = lambda x: ende if ueber is None else max(ende, (a.haut_y(x, z1 + 0.16, -1) or ende) - ueber)
    rad = a.f["raeder"][1][0] - a.f["raeder"][1][2] - 0.02  # neben dem Hinterrad nur so breit, wie Platz ist
    def punkt(x, t):
        y = y0 + (bis(x) - y0) * t
        return (max(-0.66, min(0.66, x)) if y > rad else x, y, k(t))
    a.flaeche([[punkt(halb * (i / 6 - 1), t / 8) for i in range(13)] for t in range(9)], "karbon")
    for x in (*finnen, halb - 0.006):
        ende = bis(x)
        rand = [(y0 + (ende - y0) * t / 8, k(t / 8)) for t in range(3, 9)]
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


def glas(vorn, hinten, seiten):
    return {"umrisse": [(u, "oben", a, b) for u, a, b in vorn + hinten] + [(u, "seite", a, b) for u, a, b in seiten], "tiefe": 0.008, "r": 0.028, "boden": "glas", "wand": "schwarz"}


def scheiben(seite, mitte, oben, heck, fenster, rand, breit=0.71, breit_oben=0.59):
    """Front-, Heck- und Seitenscheiben mit schwarzem Rand. Frontscheibe: Fuß außen und in der Mitte, Oberkante (y);
    heck = (vorn, hinten, halbe Breite vorn, hinten); rand = Umriss des schwarzen Felds um die Seitenfenster"""
    v0, v1, b0, b1 = heck
    spiegeln = lambda p: [(-x, y) for x, y in p[::-1]] + [(x, y) for x, y in p if x]
    vorn = lambda a, m, o, b, c: spiegeln([(0, m), (0.43, m - 0.03), (b, a), (c, o + 0.05)]) + [(0, o)]
    hinten = lambda v, h, b, c: spiegeln([(0, v), (b, v - 0.04), (c, h + 0.05)]) + [(0, h)]
    return [schwarz_rand(vorn(seite, mitte, oben, breit, breit_oben), hinten(v0, v1, b0 + 0.03, b1 + 0.03), rand),
            glas([(vorn(seite + 0.017, mitte - 0.015, oben + 0.165, breit - 0.02, breit_oben + 0.01), 0.76, 1.6)], [(hinten(v0 - 0.04, v1 + 0.04, b0, b1), 0.88, 1.6)], fenster)]


def zug(punkte, k=6):
    """weicher Linienzug durch die Punkte"""
    z = []
    for i in range(len(punkte) - 1):
        a, b, c, d = punkte[max(0, i - 1)], punkte[i], punkte[i + 1], punkte[min(len(punkte) - 1, i + 2)]
        for j in range(k):
            t = j / k
            z.append(tuple(0.5 * (2 * q + (r - p) * t + (2 * p - 5 * q + 4 * r - s) * t * t + (3 * q - p - 3 * r + s) * t ** 3) for p, q, r, s in zip(a, b, c, d)))
    return z + [tuple(punkte[-1])]


def band(punkte, breiten):
    """Umriss eines Bandes entlang eines weichen Zugs; breiten je Punkt"""
    P = zug([(*p, w) for p, w in zip(punkte, breiten)])
    links, rechts = [], []
    for i, (x, y, w) in enumerate(P):
        q, r = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]
        l = math.dist(q[:2], r[:2]) or 1
        nx, ny = -(r[1] - q[1]) / l * w / 2, (r[0] - q[0]) / l * w / 2
        links.append((x + nx, y + ny))
        rechts.append((x - nx, y - ny))
    return links + rechts[::-1]


def heckfluegel_gt(a, y, z, tiefe, halb, fuss, x, platte=0.14, hals=(0.11, 0.075, 0.05), neigung=0.17):
    """Flügel mit kleinen Endplatten, von oben gehalten; fuss = (y, z) der Stützen auf der Karosserie, hals = ihre Breite unten, in der Mitte, oben"""
    a.fluegel(halb, y, z, tiefe, -neigung, "karbon", 0.1, 0.05, 0.02)
    hz = z + tiefe * neigung
    a.platte([(y + 0.03, z - 0.015), (y - 0.005, z + 0.055), (y - tiefe * 0.93, hz + 0.055), (y - tiefe - 0.03, hz + 0.03), (y - tiefe - 0.015, z - 0.01), (y - tiefe * 0.8, z - platte * 0.92), (y - tiefe * 0.35, z - platte), (y - 0.01, z - platte * 0.55)],
             "seite", halb, halb + 0.009, "karbon", 0.003, True)
    fy, fz = fuss
    mitte = [(fy, fz - 0.05), (fy + (y - fy) * 0.45 + 0.03, fz + (z - fz) * 0.5), (y + 0.055, z + 0.005), (y - 0.01, z + 0.075), (y - tiefe * 0.42, z + 0.085)]
    a.platte(band(mitte, [hals[0], (hals[0] + hals[1]) / 2, hals[1], hals[2], hals[2] * 0.7]), "seite", x - 0.007, x + 0.007, "karbon", 0.0, True)


def rennteile(a, t):
    """alles, was jeder GT3 hat; t = Maße dazu (siehe gt3.py)"""
    f = a.f["masse"]
    x, y, m = t["scheibe"]
    a.ablage([(-x, y), (-x * 0.58, y + (m - y) * 0.82), (0.0, m), (x * 0.58, y + (m - y) * 0.82), (x, y)], f["innen"][3] - 0.09, f["innen"][1] - 0.01)
    a.splitter(*t["splitter"], 0.056, 0.073, t.get("splitter_vor", 0.05), t.get("splitter_hoch", 0.2))
    for von, bis, breit in t.get("canards", []):
        a.leitblech(von, bis, breit)
    schweller(a, *t["schweller"])
    kaefig(a, *t["kaefig"])
    antennen(a, *t["antenne"])
    px, py, pz = t["spiegel"]
    spiegel(a, px, py, pz, t.get("spiegel_fuss", (0.84, py + 0.04, pz - 0.12)), t.get("spiegel_gross", (0.105, 0.064, 0.055)))
    wischer(a, t["wischer"])
    unterboden(a, *t["diffusor"], ueber=t.get("diffusor_ueber", 0.02))
    heckfluegel_gt(a, *t["fluegel"])


def beide(umriss):
    """Umriss (quer, …) und sein Spiegelbild – für Öffnungen, die nicht von selbst gespiegelt werden (keil)"""
    return [umriss, [(-p[0], p[1]) for p in reversed(umriss)]]


def schwarz_rand(vorn, hinten, seite):
    """schwarzer Rand um die Scheiben"""
    return {"umrisse": [(vorn, "oben", 0.72, 1.6), (hinten, "oben", 0.88, 1.6), (seite, "seite", 0.42, 1.3)], "tiefe": 0.0035, "r": 0.03, "boden": "schwarz", "wand": "schwarz"}
