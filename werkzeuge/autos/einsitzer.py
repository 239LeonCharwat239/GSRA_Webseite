# Baukasten für Einsitzer (Wunsch 29.12.: „weitere Formel-Autos, muss alles rein“): Jedes Auto in modelle/ nennt nur, was es
# von den anderen unterscheidet – Räder, Nase, Haube, Seitenkästen, Flügel. Cockpit und Fahrerplatz sind überall gleich
# (siehe formelwagen.py). Maße in Metern: x quer, y nach vorn, z hoch.
#
#   V, H     Räder (quer, längs, Halbmesser, Breite)
#   nase     Querschnitte von der Spitze bis vor das Cockpit: (y, halbe Breite, unten, oben, Rundung 0…1)
#   haube    Querschnitte hinter dem Fahrer: (y, halbe Breite, unten, Schulterhöhe, Oberkante, halbe Breite oben)
#   kasten, front, heck, boden, motor …: Angaben für die Funktionen darunter; mehr(a) = was nur dieses Auto hat
import math

from bausteine import streifen
from formelwagen import CFK, LACK, airbox, aufhaengung, cockpit_oeffnung, cockpitrand, formel, halo, heckleuchte, helm, kamera, kasten_ring, spiegel
from formen import diffusor


def querschnitt(b, zu, zo, r=0.3):
    """Punkte des Rumpfs (Schweller, breiteste Stelle, Schulter, Gürtel, Dachkante, Mitte): r = 0 eckig, 1 rund"""
    h = zo - zu
    return (b * (0.88 - 0.16 * r), zu), (b, zu + h * 0.38), (b * (0.98 - 0.08 * r), zo - h * (0.1 + 0.2 * r)), (b * (0.88 - 0.16 * r), zo - h * (0.045 + 0.075 * r)), (b * (0.68 - 0.2 * r), zo - h * (0.015 + 0.025 * r)), zo


def leib(nase, haube, k, tief):
    """die sechs Linien des Rumpfs aus wenigen Querschnitten"""
    reihen = [(y, *querschnitt(b, zu, zo, *r)) for y, b, zu, zo, *r in nase]
    reihen += [(0.45, (0.3 * k, tief + 0.02), (0.34 * k, 0.4), (0.32 * k, 0.62), (0.275 * k, 0.654), (0.19, 0.667), 0.671),
               (0.1, (0.345 * k, tief), (0.36 * k, 0.4), (0.345 * k, 0.655), (0.295 * k, 0.688), (0.2, 0.692), 0.694),
               (-0.42, (0.36 * k, tief), (0.37 * k, 0.4), (0.33 * k, 0.69), (0.272 * k, 0.735), (0.18, 0.752), 0.765)]
    for y, b, zu, zs, zo, bo in haube:
        reihen.append((y, (b * 0.9, zu), (b, zu + (zs - zu) * 0.45), (b * 0.9, zs), (bo + (b * 0.9 - bo) * 0.6, zs + (zo - zs) * 0.32), (bo, zo - (zo - zs) * 0.16), zo))
    aus = {n: [(r[0], *r[i]) for r in reihen] for i, n in enumerate(("schweller", "breit", "schulter", "guertel", "dach"), 1)}
    aus["mitte"] = [(r[0], r[6]) for r in reihen]
    return aus


def seitenkasten(a, vorn, hinten, breit, oben, innen=0.24, schnitt=0.22, unten=0.05, schmal=0.38, fall=0.62, werkstoff=LACK, einlass=True, rund=0.09, lang=0.0):
    """Seitenkasten: vorn der Einlass, unten eingeschnürt (schnitt = Höhe vorn unten), hinten schmal und abfallend"""
    ringe, l = [], vorn - hinten
    for t, fx, fz, fi, fu in ((0, 0.88, 0.985, 1, 1), (0.06, 0.97, 1.0, 1, 0.75), (0.25, 1.0, 1.02, 1, 0.12), (0.5, 0.96, 0.99, 0.9, 0), (0.72, 0.82, 0.89, 0.62, 0), (0.88, 0.6, 0.76, 0.35, 0), (1, 1, 1, 0.15, 0)):
        if t == 1:
            fx, fz = schmal, fall
        zb, x, z = unten + (schnitt - unten) * fu, breit * fx, oben * fz
        x += (breit - x) * lang * (1 if t < 1 else 0.6)  # lang = 1: gerade Flanke bis nach hinten
        ringe.append(kasten_ring(vorn - l * t, innen * fi, x * 0.94, x, x * 0.91, zb, zb + (z - zb) * 0.25, z - (z - zb) * rund, z, z + 0.035 * (1 - t)))
    b, z = breit * 0.88, oben
    loch = [([(innen + 0.05, z - 0.012), (b - 0.07, z - 0.022), (b - 0.022, z - 0.07), (b - 0.022, schnitt + 0.08), (b - 0.09, schnitt + 0.03), (innen + 0.06, schnitt + 0.03)], "vorn", vorn - 0.34, vorn + 0.4, "schwarz")] if einlass else []
    a.schale(ringe, werkstoff, True, 3, 0.75, loch)


def boden(a, halb, vorn, hinten, heck=(0.5, -0.4, 0.24), radx=0.5, hoehe=0.034):
    """Unterboden: vorn zugespitzt, vor den Hinterrädern eingezogen, Diffusor; heck = (halbe Breite, Länge, Höhe am Ende)"""
    b, l, z = heck
    u = [(0.0, vorn + 0.32), (0.2, vorn + 0.3), (0.27, vorn + 0.04), (halb * 0.8, vorn), (halb, vorn - 0.2), (halb, hinten + 0.32), (halb * 0.88, hinten + 0.16), (radx, hinten + 0.06), (radx, hinten - 0.28), (0.0, hinten - 0.28)]
    a.platte(u + [(-x, y) for x, y in reversed(u[1:-1])], "oben", hoehe, hoehe + 0.012, CFK, 0.003)
    a.platte([(vorn - 0.12, hoehe + 0.012), (hinten + 0.3, hoehe + 0.012), (hinten + 0.18, hoehe + 0.06), (vorn - 0.3, hoehe + 0.035)], "seite", halb - 0.008, halb - 0.001, CFK, 0.0, True)
    if l:
        diffusor(a, hinten - 0.2, hinten - 0.2 + l, b, hoehe + 0.012, z, (b * 0.27, b * 0.65))


def frontfluegel(a, halb, y, z, tiefe=0.27, klappen=1, platte=0.21, innen=0.1, pfeil=0.0, stoff=LACK, klappe=LACK, endplatte=CFK, traeger=True, mitte=0.0, lang=0.0):
    """Hauptblatt mit Klappen je Seite und Endplatten; y, z = Vorderkante in der Mitte; pfeil = wie weit außen zurück"""
    a.blatt([(0.0, y, z + mitte, tiefe, -0.03), (innen + 0.1, y - pfeil * 0.1, z + mitte * 0.5, tiefe * 1.04, -0.05), (halb, y - pfeil, z, tiefe, -0.05)], stoff, True)
    ys, zs, ts = y - tiefe * 0.82, z + 0.034, tiefe * 0.56
    for k in range(klappen):
        w = -0.3 - 0.2 * k
        a.blatt([(innen, ys - pfeil * 0.1, zs + 0.006, ts, w), (halb * 0.6, ys - pfeil * 0.55, zs, ts * 1.08, w), (halb - 0.004, ys - pfeil, zs, ts, w)], klappe, True)
        ys, zs, ts = ys - ts * 0.86, zs + ts * (0.36 + 0.16 * k), ts * 0.8
    v, h = y - pfeil + 0.05, ys - pfeil - 0.05 - lang
    a.platte([(v, z - 0.04), (h, z - 0.045), (h - 0.015, z + 0.05), (h, z + platte), (h + (v - h) * 0.45, z + platte), (v - 0.03, z + platte * 0.6)], "seite", halb, halb + 0.009, endplatte, 0.002, True)
    a.platte([(halb - 0.05, v - 0.02), (halb + 0.012, v - 0.04), (halb + 0.012, h), (halb - 0.04, h)], "oben", z - 0.046, z - 0.039, CFK, 0.0, True)
    if traeger:
        unten = lambda s: (a.haut_z(0.0, s) or 0.4) - 0.1
        a.platte([(y - 0.05, z + mitte), (y - tiefe, z + mitte + 0.01), (y - tiefe - 0.08, unten(y - tiefe - 0.08)), (y - 0.14, unten(y - 0.14))], "seite", 0.07, 0.079, CFK, 0.0, True)


def heckfluegel(a, halb, y, z, tiefe=0.29, klappen=1, platte=(0.07, 0.13, 0.3), unten=None, fuss=(0.09, -0.35, 0.5), stoff=CFK, klappe=LACK, endplatte=LACK, weit=0.2, kerben=0):
    """Hauptblatt, Klappen, Endplatten, Stützen; platte = (vor, über, unter dem Blatt); fuss = (quer, Versatz nach vorn, Höhe)"""
    a.blatt([(0.0, y, z, tiefe, -0.13), (halb, y, z, tiefe, -0.13)], stoff, True)
    ys, zs, ts = y - tiefe * 0.86, z + 0.055, tiefe * 0.62
    for k in range(klappen):
        w = -0.5 - 0.12 * k
        a.blatt([(0.0, ys, zs, ts, w), (halb, ys, zs, ts, w)], klappe, True)
        ys, zs, ts = ys - ts * 0.8, zs + ts * 0.5, ts * 0.75
    vor, ueber, unter = platte
    h = ys - 0.05
    if unten:
        a.blatt([(0.0, y - 0.02, unten, tiefe * 0.8, -0.18), (halb, y - 0.02, unten, tiefe * 0.8, -0.18)], CFK, True)
    a.platte([(y + vor, z + ueber * 0.75), (y - 0.06, z + ueber), (h - weit * 0.3, z + ueber + 0.012), (h - weit * 0.34, z - unter * 0.2), (h + weit * 0.2, z - unter), (y - 0.05, z - unter), (y + vor, z - unter * 0.35)], "seite", halb, halb + 0.009, endplatte, 0.003, True)
    for k in range(kerben):
        a.kasten(halb + 0.0092, halb + 0.0104, h + 0.02, y - 0.05, z + ueber - 0.03 - k * 0.026, z + ueber - 0.022 - k * 0.026, "schwarz", 0.0, True)
    if fuss:
        x, dy, fz = fuss
        a.platte([(y - dy + 0.12, fz), (y - dy - 0.12, fz - 0.06), (y - tiefe * 0.6, z - 0.01), (y - tiefe * 0.05, z + 0.0)], "seite", x, x + 0.009, CFK, 0.0, True)


def getriebe(a, y0, y1, b, unten, oben, stoff=CFK, rippen=True):
    """Getriebe mit Rippen und Aufprallkasten"""
    n = [(y0, b, unten, oben), (y0 + (y1 - y0) * 0.35, b * 0.92, unten + 0.02, oben - 0.03), (y0 + (y1 - y0) * 0.7, b * 0.72, unten + 0.08, oben - 0.06), (y1, b * 0.5, unten + 0.16, oben - 0.09)]
    a.schale([[(-w * 0.7, y, u), (w * 0.7, y, u), (w, y, u + 0.05), (w, y, o - 0.05), (w * 0.6, y, o), (-w * 0.6, y, o), (-w, y, o - 0.05), (-w, y, u + 0.05)] for y, w, u, o in n], stoff, False, 2, 0.35)
    if rippen:
        for k in range(4):
            y, t = y0 + (y1 - y0) * (0.18 + k * 0.12), 1 - k * 0.05
            a.kasten(-b * 0.97 * t, b * 0.97 * t, y - 0.005, y + 0.005, unten + 0.08, oben - 0.045, "dunkelmetall", 0.003)


def motor(a, y0, y1, z0, z1, b=0.15, rohre=4, trichter=True, stoff="dunkelmetall"):
    """freiliegender V-Motor: Block, zwei geneigte Bänke, Ansaugtrichter, Auspuffkrümmer mit Endrohr"""
    l = y0 - y1
    a.kasten(-b, b, y1, y0, z0, z0 + (z1 - z0) * 0.55, stoff, 0.012)
    a.platte([(b * 0.5, z0 + (z1 - z0) * 0.5), (b * 1.25, z0 + (z1 - z0) * 0.42), (b * 1.65, z0 + (z1 - z0) * 0.86), (b * 0.95, z1)], "vorn", y1 + 0.02, y0 - 0.02, "metall", 0.01, True)
    for k in range(rohre):
        y = y0 - l * (k + 0.5) / rohre
        if trichter:
            a.rohr([(b * 0.62, y, z1 - 0.05), (b * 0.5, y, z1 + 0.05)], 0.021, "metall", 12, True)
            a.rohr([(b * 0.5, y, z1 + 0.04), (b * 0.49, y, z1 + 0.066)], 0.028, "metall", 12, True)
            a.rohr([(b * 0.49, y, z1 + 0.05), (b * 0.489, y, z1 + 0.0675)], 0.022, "schwarz", 12, True)
        a.rohr([(b * 1.35, y, z0 + (z1 - z0) * 0.62), (b * 1.9, y - 0.03, z0 + (z1 - z0) * 0.5), (b * 1.9, y - 0.12, z0 + (z1 - z0) * 0.42), (b * 1.6, y1 - 0.12, z0 + (z1 - z0) * 0.45)], 0.019, "metall", 10, True)
    a.rohr([(b * 1.6, y1 - 0.08, z0 + (z1 - z0) * 0.45), (b * 1.2, y1 - 0.4, z0 + (z1 - z0) * 0.55), (b * 1.1, y1 - 0.75, z0 + (z1 - z0) * 0.58)], 0.038, "metall", 14, True)
    a.rohr([(b * 1.1, y1 - 0.7, z0 + (z1 - z0) * 0.578), (b * 1.1, y1 - 0.752, z0 + (z1 - z0) * 0.58)], 0.033, "schwarz", 14, True)


def windschutz(a, hoch=0.1, breit=0.27, bis=70, stoff="glas"):
    """niedrige gewölbte Scheibe vor dem Fahrer"""
    reihen = []
    for i in range(17):
        w = math.radians(-bis + 2 * bis * i / 16)
        x, y = breit * math.sin(w), 0.26 + 0.35 * math.cos(w)
        z = (a.haut_z(x, y) or 0.66) - 0.004
        h = hoch * (0.45 + 0.55 * math.cos(w))
        reihen.append([(x, y, z), (x * 0.97, y - h * 0.45, z + h * 0.55), (x * 0.9, y - h * 0.95, z + h)])
    a.flaeche(reihen, stoff)


def buegel(a, z=1.0, y=-0.43, halb=0.19, stoff="schwarz", streben=-0.95, unten=0.66, r=0.019):
    """Überrollbügel hinter dem Fahrer, zwei Streben nach hinten"""
    p = [(halb, y, unten), (halb * 0.97, y, z - 0.17), (halb * 0.88, y, z - 0.09), (halb * 0.7, y, z - 0.035), (halb * 0.42, y, z - 0.006), (0.0, y, z)]
    a.rohr(p, r, stoff, 12, True)
    if streben:
        a.rohr([(halb * 0.8, y - 0.01, z - 0.09), (halb * 0.7, streben, unten - 0.12)], r * 0.8, stoff, 10, True)


def lenker(a, y, xi, zu, zo, rad, stoff="metall", federbein=True):
    """einfache Rohr-Aufhängung älterer und kleiner Wagen: Dreiecklenker, Feder mit Dämpfer außen, Radträger"""
    x, _, r, b = rad
    xa = x - b / 2 + 0.03
    for dy in (0.19, -0.19):
        a.rohr([(xi, y + dy, zu), (xa, y, r - 0.11)], 0.0095, stoff, 8, True)
        a.rohr([(xi, y + dy, zo), (xa - 0.01, y, r + 0.12)], 0.0095, stoff, 8, True)
    a.rohr([(xi, y + 0.13, zo - 0.07), (xa, y + 0.11, r + 0.03)], 0.008, stoff, 8, True)
    a.rohr([(xa - 0.02, y, r - 0.13), (xa - 0.02, y, r + 0.14)], 0.02, "dunkelmetall", 10, True)
    a.rohr([(xa - 0.05, y, r), (xa + 0.03, y, r)], r * 0.42, "dunkelmetall", 22, True)
    if federbein:
        o, u = (xi + 0.02, y - 0.05, zo + 0.02), (xa - 0.09, y - 0.03, r - 0.09)
        a.rohr([o, u], 0.013, "metall", 10, True)
        n, w = 9, []
        for i in range(n * 6 + 1):  # Schraubenfeder
            t, q = 0.18 + 0.6 * i / (n * 6), i * math.pi / 3
            w.append((o[0] + (u[0] - o[0]) * t + 0.026 * math.cos(q), o[1] + (u[1] - o[1]) * t + 0.026 * math.sin(q), o[2] + (u[2] - o[2]) * t + 0.012 * math.cos(q)))
        a.rohr(w, 0.0045, "k-rot", 5, True)


def finne(a, punkte, dicke=0.006, stoff=LACK):
    """Finne auf der Motorhaube; Höhe None = genau auf der Haut (so beginnt sie ohne Stufe)"""
    punkte = [(y, (a.haut_z(0.0, y) or 0.9) - 0.012 if z is None else z) for y, z in punkte]
    a.platte(punkte, "seite", -dicke, dicke, stoff, 0.002)


def hutze(a, x, y0, y1, z, b, h, stoff=LACK):
    """seitlicher Ansaugschnorchel an der Haube"""
    a.rumpf([(y0, x - b, x + b, z - h, z + h), (y0 - 0.12, x - b * 0.95, x + b, z - h, z + h * 1.05), ((y0 + y1) / 2, x - b * 1.1, x + b * 0.6, z - h * 0.8, z + h * 0.8), (y1, x - b * 1.3, x - b * 0.4, z - h * 0.5, z + h * 0.4)], stoff, False, 3, 0.7,
            [([(x - b * 0.8, z - h * 0.8), (x + b * 0.8, z - h * 0.8), (x + b * 0.8, z + h * 0.8), (x - b * 0.8, z + h * 0.8)], "vorn", y0 - 0.16, y0 + 0.2, "schwarz")])


def einsitzer(V, H, nase, haube, halb, felge, kasten=None, front=None, heck=None, flur=None, breit=0.345, tief=0.055, luft=None, bogen=False, lager=(0.14, 0.2, 0.42, 0.1, 0.17, 0.36), rohr=False,
              spiegelort=(0.42, 0.52, 0.745, (0.29, 0.52, 0.65)), leuchte=None, mehr=None, polster="gummi", oeffnungen=(), fugen=None, seite=(-0.75, -0.15, 0.17, 0.45), seiteX=(0.45, 0.8), nummer=(0.105, 1.3, 1.8, 0.25), kante=None, kopf=0.79):
    def teile(a):
        for k in kasten if isinstance(kasten, list) else [kasten] if kasten else []:
            seitenkasten(a, **k)
        if flur:
            boden(a, **flur)
        for f in front if isinstance(front, list) else [front] if front else []:
            frontfluegel(a, **f)
        if heck:
            heckfluegel(a, **heck)
        xv, uv, ov, xh, uh, oh = lager or (0,) * 6
        if not lager:  # eigene Achsen (sprint.py)
            pass
        elif rohr:
            lenker(a, V[1], xv, uv, ov, V)
            lenker(a, H[1], xh, uh, oh, H)
        else:
            aufhaengung(a, V[1], xv, uv, ov, V, True)
            aufhaengung(a, H[1], xh, uh, oh, H, False)
        if bogen:
            halo(a, CFK, bogen if isinstance(bogen, float) else 0.82)
        cockpitrand(a, polster)
        helm(a, z=kopf)
        if spiegelort:
            spiegel(a, *spiegelort)
        if leuchte:
            heckleuchte(a, *leuchte)
        if mehr:
            mehr(a)
    hinten = haube[0][0]
    if luft:  # über dem Einlass bleibt ein Rand stehen
        luft = (luft[0] * 0.95, luft[1], min(luft[2], haube[0][4] - 0.05, haube[1][4] - 0.045), *luft[3:])
    y = sorted({p[0] for p in nase} | {0.62, 0.25, -0.12, -0.42} | {p[0] for p in haube}, reverse=True)
    stellen = [y[0]]
    for p, q in zip(y, y[1:]):
        if p - q > 0.42:
            stellen.append(round((p + q) / 2, 3))
        stellen.append(q)
    masse = {"vorn": V, "hinten": H, "halb": halb, "seite": seite, "seiteX": seiteX, "dach": nummer, "lichter": [(0.0, leuchte[0] - 0.01, leuchte[1])] if leuchte else [], "felge": felge}
    return formel(leib(nase, haube, breit / 0.345, tief), stellen, teile, masse, cockpit_oeffnung(*([airbox(*luft, ab=hinten - 0.08)] if luft else []), *oeffnungen), fugen or [([(0.006, nase[-2][0] + 0.3), (0.2, nase[-2][0] + 0.3)], "oben", 0.2, 0.8)],
                  kante, {-0.42: (0.6, 6), hinten: (0.5, 6), nase[0][0]: (0.35, 4), haube[-1][0]: (0.7, 4)})


__all__ = ["einsitzer", "boden", "buegel", "finne", "frontfluegel", "getriebe", "heckfluegel", "hutze", "kamera", "lenker", "motor", "seitenkasten", "streifen", "windschutz", "CFK", "LACK"]
