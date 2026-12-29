# Lenkräder für die Anzeigen über dem Spiel (Wunsch 29.12.: „Es muss auf einem neuen Level sein“): eigene 3D-Modelle, in Cycles
# gerendert und als Bild mit Durchsichtigkeit gespeichert. Die App dreht nur noch dieses Bild (app/src/lenkrad-bild.ts).
#
#   blender --background --factory-startup --python werkzeuge/lenkraeder/rendern.py -- <Zielordner> <Namen|alle> [Größe] [Proben]
#
# Ein neues Lenkrad (später je Auto eines) ist eine Funktion mehr in LENKRAEDER. Eigene Formen, keine Marken.
#   Maße: Außenrand = 1; x rechts, z oben, der Fahrer schaut von −y. Das Licht kommt rundum gleich, damit es beim Drehen stimmt –
#   den Schimmer von oben legt die App über das fertig gedrehte Bild.
import json
import math
import os
import re
import sys

import bmesh
import bpy

ZIEL, NAMEN, *REST = sys.argv[sys.argv.index("--") + 1:]
GROESSE = int(REST[0]) if REST else 1024
PROBEN = int(REST[1]) if len(REST) > 1 else 128
HIER = os.path.dirname(os.path.abspath(__file__))
R, DICK, TIEF = 0.868, 0.088, 0.1  # Mittellinie, halbe Dicke und halbe Tiefe des Kranzes


# ---------------------------------------------------------------- Werkstoffe
def stoff(name, farbe, rau=0.5, metall=0.0, lack=0.0, leuchtet=0.0, flor=0.0, koernung=0.0, karbon=False, lackrau=0.06):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    n, l = m.node_tree.nodes, m.node_tree.links
    p = next(x for x in n if x.type == "BSDF_PRINCIPLED")

    def setzen(feld, wert):
        if feld in p.inputs:
            p.inputs[feld].default_value = wert

    f = (*farbe, 1.0)
    setzen("Base Color", f)
    setzen("Roughness", rau)
    setzen("Metallic", metall)
    setzen("Coat Weight", lack)
    setzen("Coat Roughness", lackrau)
    setzen("Sheen Weight", flor)
    setzen("Sheen Roughness", 0.45)
    if leuchtet:
        setzen("Emission Color", f)
        setzen("Emission Strength", leuchtet)
    ort = n.new("ShaderNodeTexCoord")
    if koernung:
        r = n.new("ShaderNodeTexNoise")
        r.inputs["Scale"].default_value = 95
        r.inputs["Detail"].default_value = 6
        b = n.new("ShaderNodeBump")
        b.inputs["Strength"].default_value = koernung
        b.inputs["Distance"].default_value = 0.012
        l.new(ort.outputs["Object"], r.inputs["Vector"])
        l.new(r.outputs[0], b.inputs["Height"])
        l.new(b.outputs["Normal"], p.inputs["Normal"])
    if karbon:
        # Köper 2/2: die hellen Bündel wandern je Zeile eine Stelle weiter
        t = n.new("ShaderNodeSeparateXYZ")
        l.new(ort.outputs["Object"], t.inputs[0])

        def rechne(art, a, b):
            x = n.new("ShaderNodeMath")
            x.operation = art
            for i, w in enumerate((a, b)):
                if w is None:
                    continue
                if isinstance(w, (int, float)):
                    x.inputs[i].default_value = w
                else:
                    l.new(w, x.inputs[i])
            return x.outputs[0]

        zelle = [rechne("FLOOR", rechne("MULTIPLY", t.outputs[k], 62.0), None) for k in ("X", "Z" if karbon == "welt" else "Y")]
        hell = rechne("LESS_THAN", rechne("FLOORED_MODULO", rechne("ADD", zelle[0], zelle[1]), 4.0), 1.5)
        mix = n.new("ShaderNodeMapRange")
        mix.inputs["To Min"].default_value = 0.007
        mix.inputs["To Max"].default_value = 0.036
        l.new(hell, mix.inputs["Value"])
        l.new(mix.outputs[0], p.inputs["Base Color"])
    return m


def werkstoffe():
    return {
        "wildleder": stoff("wildleder", (0.012, 0.0125, 0.0145), 0.58, flor=0.06, koernung=0.4),
        "leder": stoff("leder", (0.012, 0.0125, 0.0145), 0.46, koernung=0.28),
        "karbon": stoff("karbon", (0.02, 0.02, 0.022), 0.34, 0.25, lack=1.0, karbon=True),
        "karbonkranz": stoff("karbonkranz", (0.02, 0.02, 0.022), 0.42, 0.25, lack=0.45, karbon="welt", lackrau=0.22),
        "alu": stoff("alu", (0.052, 0.056, 0.066), 0.42, 0.55),
        "hellalu": stoff("hellalu", (0.55, 0.58, 0.63), 0.24, 1.0),
        "schwarz": stoff("schwarz", (0.0035, 0.004, 0.006), 0.2, lack=1.0),
        "gummi": stoff("gummi", (0.011, 0.0115, 0.013), 0.7, koernung=0.2),
        "gelb": stoff("gelb", (1.0, 0.55, 0.0), 0.5, leuchtet=0.18, koernung=0.2),
        "naht": stoff("naht", (1.0, 0.55, 0.0), 0.6, leuchtet=0.25),
        "licht": stoff("licht", (0.002, 0.085, 1.0), 0.4, leuchtet=1.15),
        "zeichenblau": stoff("zeichenblau", (0.004, 0.1, 1.0), 0.4, leuchtet=0.8, lack=0.3),
        "zeichengelb": stoff("zeichengelb", (1.0, 0.52, 0.0), 0.35, leuchtet=0.7, lack=0.6),
        "zeichenrand": stoff("zeichenrand", (0.82, 0.87, 0.95), 0.25, 0.9, leuchtet=0.1),
        "t-rot": stoff("t-rot", (0.85, 0.02, 0.018), 0.3, leuchtet=0.42, lack=0.7),
        "t-blau": stoff("t-blau", (0.012, 0.17, 1.0), 0.3, leuchtet=0.55, lack=0.7),
        "t-gruen": stoff("t-gruen", (0.02, 0.6, 0.12), 0.3, leuchtet=0.38, lack=0.7),
        "t-gelb": stoff("t-gelb", (1.0, 0.5, 0.0), 0.3, leuchtet=0.4, lack=0.7),
        "t-orange": stoff("t-orange", (1.0, 0.2, 0.0), 0.3, leuchtet=0.42, lack=0.7),
        "t-grau": stoff("t-grau", (0.3, 0.33, 0.38), 0.35, lack=0.5),
    }


W = {}


# ---------------------------------------------------------------- Bausteine
def objekt(name, netz, werkstoff, glatt=True):
    o = bpy.data.objects.new(name, netz)
    bpy.context.collection.objects.link(o)
    netz.materials.append(W[werkstoff])
    if glatt:
        for p in netz.polygons:
            p.use_smooth = True
    return o


def flaeche(name, reihen, werkstoff):
    """Punktreihen zu einer glatten Haut"""
    bm = bmesh.new()
    v = [[bm.verts.new(p) for p in r] for r in reihen]
    for a, b in zip(v, v[1:]):
        for i in range(len(a) - 1):
            try:
                bm.faces.new((a[i], a[i + 1], b[i + 1], b[i]))
            except ValueError:
                pass
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    netz = bpy.data.meshes.new(name)
    bm.to_mesh(netz)
    bm.free()
    return objekt(name, netz, werkstoff)


def kranzstueck(von, bis, werkstoff, faktor=1.0, griff=0.0, n=3.0):
    """Stück des Kranzes in Grad (0 = rechts, 90 = oben); griff = dicker an 3 und 9 Uhr"""
    m, reihen = max(2, int(abs(bis - von) / 1.2)), []
    for i in range(m + 1):
        w = math.radians(von + (bis - von) * i / m)
        d = faktor * (1 + griff * max(0.0, math.cos(2 * (w - math.radians(6 if math.cos(w) > 0 else -6)))) ** 5)
        zeile = []
        for k in range(49):
            v = 2 * math.pi * k / 48
            c, s = math.cos(v), math.sin(v)
            rr = (abs(c) ** n + abs(s) ** n) ** (-1 / n) * (0.94 if n > 2.2 else 1)
            q = R + c * rr * DICK * d
            zeile.append((q * math.cos(w), -s * rr * TIEF * d, q * math.sin(w)))
        reihen.append(zeile)
    mitte = lambda z: tuple(sum(p[j] for p in z[:-1]) / 48 for j in range(3))
    return flaeche("kranz", [[mitte(reihen[0])] * 49] + reihen + [[mitte(reihen[-1])] * 49], werkstoff)


def naht(von, bis, farbe="naht", schritt=2.1):
    """Kreuznaht innen am Kranz: kurze schräge Fäden"""
    n, v = int((bis - von) / schritt), math.radians(142)
    for i in range(n):
        w = math.radians(von + (i + 0.5) * schritt)
        for s in (-1, 1):
            a, b = w - s * 0.0095, w + s * 0.0095
            p = [((R + math.cos(v + t * 0.17) * DICK * 1.035) * math.cos(x), -math.sin(v + t * 0.17) * TIEF * 1.045, (R + math.cos(v + t * 0.17) * DICK * 1.035) * math.sin(x)) for x, t in ((a, -1), (b, 1))]
            rohr(p, 0.0031, farbe, 6)


def rohr(punkte, r, werkstoff, ecken=10, zu=False):
    k = bpy.data.curves.new("rohr", "CURVE")
    k.dimensions = "3D"
    k.bevel_depth = r
    k.bevel_resolution = max(1, ecken // 4)
    s = k.splines.new("POLY")
    s.points.add(len(punkte) - 1)
    for p, q in zip(s.points, punkte):
        p.co = (*q, 1)
    s.use_cyclic_u = zu
    k.use_fill_caps = True
    k.materials.append(W[werkstoff])
    o = bpy.data.objects.new("rohr", k)
    bpy.context.collection.objects.link(o)
    return o


def rund(u, r, n=9):
    """Ecken eines Umrisses abrunden"""
    aus = []
    for i, p in enumerate(u):
        a, b = u[i - 1], u[(i + 1) % len(u)]
        la, lb = math.dist(p, a), math.dist(p, b)
        q = min(r, la * 0.48, lb * 0.48)
        s, e = [p[j] + (a[j] - p[j]) * q / la for j in (0, 1)], [p[j] + (b[j] - p[j]) * q / lb for j in (0, 1)]
        for k in range(n + 1):
            t = k / n
            aus.append(tuple((1 - t) ** 2 * s[j] + 2 * t * (1 - t) * p[j] + t * t * e[j] for j in (0, 1)))
    return aus


def spiegel(u):
    return u + [(-x, z) for x, z in reversed(u) if abs(x) > 1e-9]


def kreis(x, z, r, n=72):
    return [(x + r * math.cos(2 * math.pi * i / n), z + r * math.sin(2 * math.pi * i / n)) for i in range(n)]


def platte(umrisse, vorn, dicke, werkstoff, fase=0.008):
    """Platte mit abgerundeter Kante; weitere Umrisse sind Löcher. vorn = Abstand der Vorderseite von der Kranzmitte zum Fahrer hin"""
    k = bpy.data.curves.new("platte", "CURVE")
    k.dimensions = "2D"
    k.fill_mode = "BOTH"
    k.extrude = max(0.0, dicke / 2 - fase)
    k.bevel_depth = fase
    k.bevel_resolution = 4
    k.offset = -fase
    for u in umrisse:
        s = k.splines.new("POLY")
        s.points.add(len(u) - 1)
        for p, q in zip(s.points, u):
            p.co = (q[0], q[1], 0, 1)
        s.use_cyclic_u = True
    k.materials.append(W[werkstoff])
    o = bpy.data.objects.new("platte", k)
    o.rotation_euler = (math.pi / 2, 0, 0)
    o.location = (0, -(vorn - dicke / 2), 0)
    bpy.context.collection.objects.link(o)
    return o


def drehteil(x, z, vorn, profil, werkstoff, ecken=72, zahn=0.0, zaehne=0):
    """Drehkörper um (x, z): Profil aus (Halbmesser, Höhe zum Fahrer hin)"""
    ring = [2 * math.pi * i / ecken for i in range(ecken + 1)]
    return flaeche("dreh", [[(x + math.cos(w) * r * (1 + zahn * math.cos(zaehne * w)), -(vorn + h), z + math.sin(w) * r * (1 + zahn * math.cos(zaehne * w))) for r, h in profil] for w in ring], werkstoff)


def ring(x, z, vorn, r, breite, werkstoff, hoehe=0.014):
    return drehteil(x, z, vorn, [(r + breite, 0), (r + breite * 0.94, hoehe * 0.7), (r + breite * 0.7, hoehe), (r + breite * 0.3, hoehe), (r + breite * 0.06, hoehe * 0.7), (r, 0)], werkstoff)


def taster(x, z, vorn, farbe, r=0.04):
    ring(x, z, vorn, r * 1.12, r * 0.42, "alu", 0.02)
    drehteil(x, z, vorn, [(r * 1.04, 0), (r * 1.04, 0.018), (r * 0.9, 0.028), (r * 0.5, 0.0315), (0, 0.032)], farbe)


def drehknopf(x, z, vorn, farbe, r=0.058, zeigt=50):
    drehteil(x, z, vorn, [(r * 1.42, 0), (r * 1.38, 0.007), (r * 1.1, 0.008)], "schwarz")
    drehteil(x, z, vorn, [(r * 1.04, 0.006), (r, 0.04), (r * 0.88, 0.052), (r * 0.8, 0.054), (0, 0.054)], farbe, 128, 0.045, 18)
    w = math.radians(zeigt)
    c, s, q = math.cos(w), math.sin(w), r * 0.1
    platte([[(x + c * r * 0.1 - s * q, z + s * r * 0.1 + c * q), (x + c * r * 0.78 - s * q, z + s * r * 0.78 + c * q), (x + c * r * 0.78 + s * q, z + s * r * 0.78 - c * q), (x + c * r * 0.1 + s * q, z + s * r * 0.1 - c * q)]], vorn + 0.06, 0.012, "zeichenrand", 0.001)


def schraube(x, z, vorn, r=0.018):
    drehteil(x, z, vorn, [(r, 0), (r * 0.95, 0.009), (r * 0.6, 0.011), (r * 0.5, 0.003), (0, 0.003)], "hellalu", 24)


def punktweg(d):
    """nur M/L/Z, wie im Logo → Umrisse"""
    return [[(float(a), float(b)) for a, b in re.findall(r"(-?[\d.]+)[ ,](-?[\d.]+)", t)] for t in d.replace("Z", "").split("M") if t.strip()]


def emblem(breite, vorn, z=0.0, rand=True):
    """GSRA-Schriftzug aus den Umrissen des Logos: heller Rand, darauf erhaben die Buchstaben in Blau und Gelb"""
    with open(os.path.join(HIER, "logo.json"), encoding="utf-8") as f:
        logo = json.load(f)
    f, mx, my = breite / 531.0, 275.5, 190.5
    for b in logo["buchstaben"]:
        u = [[((x - mx) * f, (my - y) * f + z) for x, y in teil] for teil in punktweg(b["d"])]
        if rand:
            o = platte(u, vorn, 0.02, "zeichenrand", 0.002)
            o.data.offset = 0.0066 * breite / 0.5
        platte(u, vorn + 0.013, 0.022, "zeichengelb" if b["farbe"].lower().startswith("#f") else "zeichenblau", 0.0022)


# ---------------------------------------------------------------- Lenkräder
def gt(_):
    """Rund, Griffe in Wildleder, oben und unten Sichtkarbon, Tastenplatte mit blauer Lichtkante"""
    for a, b in ((-50, 50), (130, 230)):
        kranzstueck(a, b, "wildleder", 1.0, 0.09)
        naht(a + 3, b - 3)
    kranzstueck(50, 130, "karbonkranz", 0.965, 0, 2.3)
    kranzstueck(230, 310, "karbonkranz", 0.965, 0, 2.3)
    for w in (50, 130, 230, 310):
        kranzstueck(w - 0.8, w + 0.8, "hellalu", 1.035)
    kranzstueck(86.2, 93.8, "gelb", 1.012, 0, 2.3)
    for s in (1, -1):
        m = lambda u: [(s * x, z) for x, z in u]
        platte([rund(m([(0.3, 0.25), (0.52, 0.205), (0.815, 0.155), (0.822, -0.135), (0.56, -0.17), (0.3, -0.27)]), 0.05), rund(m([(0.615, 0.115), (0.752, 0.094), (0.757, -0.078), (0.625, -0.1)]), 0.035)], 0.035, 0.05, "alu", 0.012)
        platte([rund(m([(0.36, 0.33), (0.47, 0.405), (0.66, 0.385), (0.7, 0.31), (0.655, 0.17), (0.4, 0.17)]), 0.05)], -0.05, 0.022, "karbon", 0.006)
        platte([rund(m([(0.38, -0.18), (0.6, -0.17), (0.655, -0.27), (0.6, -0.36), (0.45, -0.36), (0.36, -0.29)]), 0.05)], -0.05, 0.022, "karbon", 0.006)
    platte([rund([(-0.2, -0.24), (-0.262, -0.81), (0.262, -0.81), (0.2, -0.24)], 0.03), rund([(-0.105, -0.42), (-0.15, -0.735), (0.15, -0.735), (0.105, -0.42)], 0.045)], 0.03, 0.05, "alu", 0.012)
    schild = spiegel([(0.0, 0.352), (0.33, 0.345), (0.5, 0.262), (0.582, 0.12), (0.57, -0.09), (0.455, -0.255), (0.24, -0.365), (0.0, -0.378)])
    platte([rund([(x * 1.03, z * 1.045) for x, z in schild], 0.09)], 0.07, 0.03, "licht", 0.004)
    platte([rund(schild, 0.085)], 0.105, 0.05, "karbon", 0.014)
    drehteil(0, 0, 0.1, [(0.3, 0), (0.297, 0.014), (0.283, 0.02), (0.0, 0.022)], "schwarz", 128)
    ring(0, 0, 0.104, 0.293, 0.026, "hellalu", 0.026)
    emblem(0.555, 0.13)
    for x, z, f in ((-0.442, 0.158, "t-rot"), (-0.486, 0.012, "t-blau"), (-0.427, -0.137, "t-gelb"), (0.442, 0.158, "t-gruen"), (0.486, 0.012, "t-orange"), (0.427, -0.137, "t-grau")):
        taster(x, z, 0.104, f)
    for x, z in ((0.335, 0.262), (0.29, -0.268)):
        schraube(x, z, 0.104), schraube(-x, z, 0.104)


def klassisch(_):
    """Tiefes, rundes Lenkrad: Wildleder rundum, drei gelochte Speichen, Prallknopf mit Emblem"""
    kranzstueck(0, 360, "wildleder", 1.0, 0.05)
    naht(0, 360)
    kranzstueck(86.4, 93.6, "gelb", 1.012, 0.05)
    for w0 in (0, 180, 270):
        c, s = math.cos(math.radians(w0)), math.sin(math.radians(w0))
        D = lambda u: [(a * c - b * s, a * s + b * c) for a, b in u]
        unten = w0 == 270
        a = 0.145 if unten else 0.128
        platte([rund(D([(0.24, -a * 1.45), (0.5, -a), (0.815, -a * 0.98), (0.815, a * 0.98), (0.5, a), (0.24, a * 1.45)]), 0.04), *[kreis(*D([(q, 0)])[0], r) for q, r in ((0.475, 0.074), (0.622, 0.058), (0.742, 0.042))]], 0.0, 0.045, "alu", 0.012)
    drehteil(0, 0, -0.02, [(0.375, 0), (0.37, 0.05), (0.35, 0.064), (0.0, 0.064)], "alu", 128)
    for k in range(6):
        w = math.radians(30 + 60 * k)
        schraube(math.cos(w) * 0.337, math.sin(w) * 0.337, 0.042, 0.02)
    ring(0, 0, 0.042, 0.3, 0.012, "licht", 0.01)
    drehteil(0, 0, 0.042, [(0.296, 0), (0.292, 0.04), (0.268, 0.058), (0.0, 0.064)], "schwarz", 128)
    ring(0, 0, 0.09, 0.268, 0.016, "hellalu", 0.016)
    emblem(0.51, 0.128)


def formel(_):
    """Formel: Karbonkörper mit Bildschirm, seitliche Griffe, unten offen, Leuchtband und Drehschalter"""
    f = 6.42
    m = lambda u: [(x * f, z * f + 0.02) for x, z in u]
    platte([rund(m(spiegel([(0.0, 0.0735), (0.06, 0.0735), (0.106, 0.0695), (0.127, 0.05), (0.11, 0.034), (0.102, 0.0), (0.106, -0.028), (0.118, -0.05), (0.107, -0.072), (0.066, -0.083), (0.05, -0.066), (0.0, -0.064)])), 0.07)], 0.02, 0.09, "licht", 0.006)
    platte([rund(m(spiegel([(0.0, 0.072), (0.058, 0.072), (0.104, 0.068), (0.1235, 0.05), (0.108, 0.034), (0.1, 0.0), (0.104, -0.028), (0.1155, -0.05), (0.105, -0.0705), (0.0655, -0.081), (0.051, -0.0645), (0.0, -0.0625)])), 0.07)], 0.075, 0.08, "karbon", 0.02)
    # Griffe: ovale Rohre, in der Mitte dicker
    zug = [(0.104, 0.0635), (0.127, 0.0555), (0.1375, 0.029), (0.139, -0.005), (0.135, -0.039), (0.122, -0.0685), (0.1, -0.0805)]
    dick = [0.0095, 0.0135, 0.0162, 0.0168, 0.0162, 0.0138, 0.0098]

    def weich(werte, je=12):
        aus = []
        for i in range(len(werte) - 1):
            a, b, c, d = (werte[max(0, min(len(werte) - 1, i + k))] for k in (-1, 0, 1, 2))
            for q in range(je):
                t = q / je
                aus.append(tuple(0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3) for j in range(len(b))))
        return aus + [werte[-1]]

    P = weich([(x * f, z * f + 0.02, d * f) for (x, z), d in zip(zug, dick)])
    for s in (1, -1):
        reihen, faden = [], []
        for i, (x, z, d) in enumerate(P):
            a, b = P[max(0, i - 1)], P[min(len(P) - 1, i + 1)]
            tx, tz = b[0] - a[0], b[1] - a[1]
            l = math.hypot(tx, tz)
            nx, nz = -tz / l, tx / l
            kreuz = lambda w: (abs(math.cos(w)) ** 2.7 + abs(math.sin(w)) ** 2.7) ** (-1 / 2.7)
            ort = lambda w, g=1.0: (s * (x + nx * math.cos(w) * kreuz(w) * d * g), -0.04 - math.sin(w) * kreuz(w) * d * 1.15 * g, z + nz * math.cos(w) * kreuz(w) * d * g)
            reihen.append([ort(2 * math.pi * k / 40) for k in range(41)])
            faden.append((ort(math.radians(40), 1.02), ort(math.radians(140), 1.02)))
        mitte = lambda q: tuple(sum(p[j] for p in q[:-1]) / 40 for j in range(3))
        flaeche("griff", [[mitte(reihen[0])] * 41] + reihen + [[mitte(reihen[-1])] * 41], "wildleder")
        for k in (0, 1):
            for i in range(6, len(faden) - 7, 2):
                rohr([faden[i][k], faden[i + 1][k]], 0.0042, "naht", 6)
    v = 0.074
    platte([rund([(-0.365, -0.115), (-0.365, 0.262), (0.365, 0.262), (0.365, -0.115)], 0.035)], v + 0.014, 0.03, "schwarz", 0.006)
    emblem(0.66, v + 0.022, 0.075)
    platte([rund([(-0.37, 0.318), (0.37, 0.318), (0.37, 0.398), (-0.37, 0.398)], 0.02)], v + 0.012, 0.03, "schwarz", 0.004)
    for k in range(11):
        drehteil(-0.315 + k * 0.063, 0.358, v + 0.012, [(0.021, 0), (0.019, 0.006), (0, 0.008)], "t-gruen" if k < 4 else "t-gelb" if k < 7 else "t-rot" if k < 9 else "t-blau", 28)
    for x, z, farbe in ((-0.515, 0.315, "t-rot"), (-0.49, 0.155, "t-gelb"), (-0.485, -0.005, "t-blau"), (0.515, 0.315, "t-gruen"), (0.49, 0.155, "t-orange"), (0.485, -0.005, "t-grau")):
        taster(x, z, v, farbe, 0.039)
    drehknopf(-0.4, -0.262, v, "t-gelb", 0.06, 120)
    drehknopf(0.0, -0.262, v, "t-grau", 0.06, 90)
    drehknopf(0.4, -0.262, v, "t-rot", 0.06, 50)
    for x, z in ((0.6, 0.41), (0.585, -0.42)):
        schraube(x, z, v, 0.016), schraube(-x, z, v, 0.016)


LENKRAEDER = {"gt": gt, "rund": klassisch, "formel": formel}


# ---------------------------------------------------------------- Licht, Kamera, Bild
def buehne():
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = PROBEN
    s.cycles.use_denoising = True
    s.cycles.max_bounces = 6
    s.render.film_transparent = True
    s.render.resolution_x = s.render.resolution_y = GROESSE
    s.render.image_settings.file_format = "WEBP" if PROBEN >= 64 else "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.render.image_settings.quality = 90
    s.view_settings.view_transform = "Standard"
    s.view_settings.look = "None"
    s.view_settings.exposure = 0.0
    s.render.threads_mode = "FIXED"
    s.render.threads = 6  # der Rechner bleibt benutzbar
    welt = bpy.data.worlds.new("welt")
    welt.use_nodes = True
    welt.node_tree.nodes["Background"].inputs[0].default_value = (0.5, 0.58, 0.72, 1)
    welt.node_tree.nodes["Background"].inputs[1].default_value = 0.22
    s.world = welt
    n = 12
    for i in range(n):
        w = 2 * math.pi * i / n
        for r, y, staerke, groesse in ((3.2, -1.3, 17, 0.9), (2.1, 1.0, 34, 0.8)):
            l = bpy.data.lights.new("ring", "AREA")
            l.energy = staerke
            l.size = groesse
            l.color = (1.0, 0.985, 0.96) if y < 0 else (0.45, 0.62, 1.0)
            o = bpy.data.objects.new("ring", l)
            o.location = (math.cos(w) * r, y, math.sin(w) * r)
            o.rotation_euler = (-o.location).to_track_quat("-Z", "Y").to_euler()
            s.collection.objects.link(o)
    # Licht genau aus der Blickrichtung: eine Glanzlinie auf dem Scheitel des Kranzes, bei jedem Einschlag gleich
    # (nur dort – auf den glatten Platten gäbe es eine weiße Spiegelung in der Mitte)
    rund_ = bpy.data.collections.new("rund")
    for name, watt, gross in (("scheitel", 250, 1.1), ("fuellung", 95, 2.0)):
        l = bpy.data.lights.new(name, "AREA")
        l.energy = watt
        l.size = gross
        o = bpy.data.objects.new(name, l)
        o.location = (0, -5, 0)
        o.rotation_euler = (math.pi / 2, 0, 0)
        s.collection.objects.link(o)
        if name == "scheitel":
            o.light_linking.receiver_collection = rund_
        else:
            o.visible_glossy = False
    k = bpy.data.cameras.new("kamera")
    k.type = "ORTHO"
    k.ortho_scale = 2.0
    o = bpy.data.objects.new("kamera", k)
    o.location = (0, -8, 0)
    o.rotation_euler = (math.pi / 2, 0, 0)
    s.collection.objects.link(o)
    s.camera = o


for name in LENKRAEDER if NAMEN == "alle" else NAMEN.split(","):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    W.clear()
    W.update(werkstoffe())
    buehne()
    LENKRAEDER[name](None)
    for o in bpy.context.scene.objects:
        if o.name.startswith(("kranz", "griff")):
            bpy.data.collections["rund"].objects.link(o)
    bpy.context.scene.render.filepath = os.path.join(ZIEL, f"lenkrad-{name}" + (".webp" if PROBEN >= 64 else ".png"))
    bpy.ops.render.render(write_still=True)
with open(os.path.join(ZIEL, "fertig.txt"), "w", encoding="utf-8") as f:
    f.write("fertig\n")
