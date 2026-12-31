# Automodelle der GSRA-App in Blender bauen (Wunsch 22.12.: „3D-Automodelle nochmal überarbeiten“, langfristig je Auto eins)
#
#   blender --background --factory-startup --python werkzeuge/autos/bauen.py -- <Name|alle> <Zielordner>
#
# formen.py: allgemeine Bauformen (Rückfall für Autos ohne eigenes Modell), originale.py und modelle/: einzelne Autos nach
# ihrem Vorbild (modelle/bmw_m4_gt3.py baut bmw-m4-gt3.auto), bausteine.py: was viele Rennwagen gemeinsam haben,
# lenkraeder.py und felgen.py: Lenkräder und Räder. Jedes Auto ist eine kurze Beschreibung: ein paar Linien (Schweller, breiteste Stelle, Schulter, Gürtel,
# Dachkante, Mitte) und Umrisse für Scheiben, Öffnungen, Leuchten und Fugen. Daraus entsteht hier
#   1. ein Kontrollgitter, das Blender weich unterteilt (Catmull-Clark, Kanten nach Bedarf scharf),
#   2. die Karosserie: Radhäuser, Einlässe, Scheiben, Leuchten und Fugen werden wirklich herausgeschnitten,
#   3. Anbauteile (Splitter, Diffusor, Flügel, Spiegel …),
#   4. eine Schattentiefe je Ecke (wie viel Himmel die Stelle sieht) und eine kleine Datei für die App (auto-datei.ts).
# Alles selbst gezeichnet, keine Markenzeichen und Schriftzüge. Maße in Metern: x rechts, y vorn, z oben, Mitte Auto = 0.
import importlib
import io
import math
import os
import struct
import sys

import bpy
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from felgen import FELGEN  # noqa: E402
from formelwagen import FORMELN  # noqa: E402
from formen import AUTOS  # noqa: E402
from lenkraeder import LENKRAEDER  # noqa: E402
from originale import ORIGINALE  # noqa: E402
from packen import packen  # noqa: E402

# Werkstoffe: (Nummer in der App, Farbe) – die Nummern stehen in app/src/automodelle.ts
STOFFE = {
    "lack": (1, (1.0, 1.0, 1.0)), "glas": (4, (0.03, 0.034, 0.042)), "schwarz": (0, (0.028, 0.028, 0.031)), "rahmen": (0, (0.05, 0.05, 0.054)),
    "karbon": (11, (0.13, 0.13, 0.15)), "metall": (9, (0.6, 0.62, 0.66)), "dunkelmetall": (9, (0.2, 0.2, 0.22)), "led": (5, (0.93, 0.96, 1.0)),
    "rot": (5, (0.95, 0.12, 0.1)), "rotglas": (4, (0.3, 0.018, 0.016)), "reflektor": (9, (0.45, 0.47, 0.5)), "haken": (0, (0.75, 0.1, 0.06)),
    "helm": (0, (0.86, 0.87, 0.9)), "spiegel": (9, (0.62, 0.66, 0.72)), "kaefig": (0, (0.5, 0.51, 0.53)), "mulde": (1, (1.0, 1.0, 1.0)), "ledgelb": (5, (1.0, 0.82, 0.12)), "ledorange": (5, (1.0, 0.42, 0.06)), "reifen": (12, (0.135, 0.135, 0.14)), "bremse": (15, (0.52, 0.52, 0.54)), "felge": (9, (0.58, 0.59, 0.62)), "felgedunkel": (9, (0.3, 0.305, 0.32)), "felgeschwarz": (9, (0.165, 0.166, 0.174)),
    # Lenkräder: Bezug, Gummi, Naht, Kappen der Taster
    "stoff": (0, (0.21, 0.21, 0.22)), "gummi": (0, (0.16, 0.16, 0.168)), "naht": (0, (0.8, 0.62, 0.05)), "weiss": (0, (0.82, 0.83, 0.85)), "schwarzglanz": (9, (0.09, 0.09, 0.1)), "ledaus": (4, (0.05, 0.06, 0.06)),
    "k-rot": (0, (0.72, 0.07, 0.05)), "k-blau": (0, (0.05, 0.2, 0.72)), "k-gruen": (0, (0.06, 0.45, 0.17)), "k-gelb": (0, (0.92, 0.68, 0.03)), "k-orange": (0, (0.9, 0.34, 0.04)),
    # Lauffläche des Reifens (abgefahren, heller als die Flanke)
    "lauf": (12, (0.185, 0.183, 0.185)),
}

BODEN = ("karbon", "schwarz", "rahmen", "schwarzglanz", "dunkelmetall", "mulde")  # Böden von Vertiefungen, siehe Auto.fertig


def stoff(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)


def bestoffen(m, werkstoff):
    """jeder Körper führt dieselbe Werkstoffliste in derselben Reihenfolge – so übersteht der Werkstoff jeden Schnitt
    (der Löser „MANIFOLD“ überträgt nur die Nummer, nicht den Namen)"""
    m.materials.clear()
    for n in STOFFE:
        m.materials.append(stoff(n))
    m.polygons.foreach_set("material_index", [list(STOFFE).index(werkstoff)] * len(m.polygons))
    m.update()


def objekt(name, ecken, flaechen, werkstoff):
    m = bpy.data.meshes.new(name)
    m.from_pydata([tuple(map(float, e)) for e in ecken], [], [tuple(int(i) for i in f) for f in flaechen])
    m.validate()
    bestoffen(m, werkstoff)
    o = bpy.data.objects.new(name, m)
    bpy.context.scene.collection.objects.link(o)
    return o


def aussen(o):
    """Flächen einheitlich nach außen drehen"""
    import bmesh
    b = bmesh.new()
    b.from_mesh(o.data)
    bmesh.ops.recalc_face_normals(b, faces=b.faces)
    b.to_mesh(o.data)
    b.free()
    o.data.update()
    return o


def angewandt(o):
    """Modifikatoren anwenden"""
    d = bpy.context.evaluated_depsgraph_get()
    m = bpy.data.meshes.new_from_object(o.evaluated_get(d), preserve_all_data_layers=True, depsgraph=d)
    o.modifiers.clear()
    o.data = m
    return o


def weg(o):
    bpy.data.objects.remove(o, do_unlink=True)


def verknuepfen(a, b, art):
    """a (ohne | mit | geschnitten) b; b wird danach gelöscht. „MANIFOLD“ verträgt die nach innen versetzte Haut (sie
    überschneidet sich an engen Rundungen selbst) und ist schneller; „EXACT“ springt ein, wenn ein Körper nicht dicht ist"""
    vorher = a.data
    for loeser in ("MANIFOLD", "EXACT"):
        n = a.modifiers.new("schnitt", "BOOLEAN")
        n.object, n.operation, n.solver = b, art, loeser
        if loeser == "EXACT":
            n.material_mode = "TRANSFER"
        angewandt(a)
        if len(a.data.polygons) and not (art == "DIFFERENCE" and len(a.data.vertices) == len(vorher.vertices) and loeser == "MANIFOLD"):
            break
        a.data = vorher
    weg(b)
    if len(a.data.polygons) == 0:
        raise RuntimeError(f"Schnitt leer: {a.name} {art}")
    return a


# ---------------------------------------------------------------- Linien und Umrisse
def verlauf(tabelle, k):
    """weicher Verlauf ohne Überschwingen durch die Stützpunkte (y, …), Spalte k"""
    t = sorted(tabelle, key=lambda r: r[0])
    x, w = [r[0] for r in t], [r[k] for r in t]
    n = len(t)
    d = [(w[i + 1] - w[i]) / (x[i + 1] - x[i]) for i in range(n - 1)]
    m = [d[0]] + [0 if d[i - 1] * d[i] <= 0 else 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]) for i in range(1, n - 1)] + [d[-1]]

    def f(y):
        i = 0
        while i + 2 < n and y > x[i + 1]:
            i += 1
        h = x[i + 1] - x[i]
        u = min(1.0, max(0.0, (y - x[i]) / h))
        a, b, c = u * u * (3 - 2 * u), h * u * (1 - u) ** 2, h * u * u * (u - 1)
        return w[i] * (1 - a) + w[i + 1] * a + m[i] * b + m[i + 1] * c
    return f


def rund(ecken, r, fein=4):
    """Vieleck mit runden Ecken"""
    aus, n = [], len(ecken)
    for i in range(n):
        a, b, c = (np.array(ecken[j % n], float) for j in (i - 1, i, i + 1))
        u, v = a - b, c - b
        lu, lv = np.linalg.norm(u), np.linalg.norm(v)
        t = min(r, lu * 0.45, lv * 0.45)
        p, q = b + u / lu * t, b + v / lv * t
        for k in range(fein + 1):
            s = k / fein
            aus.append(tuple((1 - s) ** 2 * p + 2 * s * (1 - s) * b + s * s * q))
    return aus


def strich(punkte, breite):
    """Linienzug als schmale Vielecke (Fugen); jedes Stück etwas über das Ende hinaus"""
    aus = []
    for a, b in zip(punkte, punkte[1:]):
        a, b = np.array(a, float), np.array(b, float)
        d = (b - a) / np.linalg.norm(b - a)
        q = np.array([-d[1], d[0]]) * breite / 2
        a, b = a - d * breite * 0.45, b + d * breite * 0.45
        aus.append([tuple(a - q), tuple(b - q), tuple(b + q), tuple(a + q)])
    return aus


RAUM = {"seite": lambda p, t: (t, p[0], p[1]), "oben": lambda p, t: (p[0], p[1], t), "vorn": lambda p, t: (p[0], t, p[1])}


def prisma(umriss, sicht, a, b, werkstoff="schwarz"):
    """Umriss aus einer Sicht (seite: y–z, oben: x–y, vorn: x–z) als Säule von a bis b"""
    n, r = len(umriss), RAUM[sicht]
    e = [r(p, a) for p in umriss] + [r(p, b) for p in umriss]
    f = [tuple(range(n)), tuple(range(2 * n - 1, n - 1, -1))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return aussen(objekt("prisma", e, f, werkstoff))


def zusammen(liste):
    """mehrere Körper zu einem Objekt (überlappungsfrei)"""
    a = liste[0]
    if len(liste) > 1:
        with bpy.context.temp_override(active_object=a, selected_editable_objects=liste, object=a, selected_objects=liste):
            bpy.ops.object.join()
    return a


def beidseits(umriss, sicht):
    """Umriss rechts und links; bei „seite“ steckt die Seite im Bereich (a, b)"""
    return [umriss] if sicht == "seite" else [umriss, [(-p[0], p[1]) for p in reversed(umriss)]]


# ---------------------------------------------------------------- Karosserie
class Auto:
    mass, reichweite, boden, abstand = 1, 0.9, True, 0.004  # Maßstab in der Datei; Himmelslicht: Strahlenlänge, Boden, Startabstand

    def __init__(self, name, form):
        self.name, self.f, self.teile = name, form, []
        L = form["linien"]
        self.l = {k: [verlauf(L[k], i) for i in range(1, len(L[k][0]))] for k in L}
        self.gitter()

    def ring(self, y):
        """rechte Hälfte des Querschnitts: Mitte Boden → Schweller → breiteste Stelle → Schulter → Gürtel → Dachkante → Mitte oben"""
        (sx, sz), (mx, mz), (cx, cz), (bx, bz), (rx, rz) = ([g(y) for g in self.l[k]] for k in ("schweller", "breit", "schulter", "guertel", "dach"))
        t = self.l["mitte"][0](y)
        ein = self.l["taille"][0](y) if "taille" in self.l else 0.0
        kamm = [tuple(g(y) for g in self.l["kamm"])] if "kamm" in self.l else []  # innere Oberkante hoher Kotflügel (Prototyp)
        return [(0, sz), (sx * 0.55, sz), (sx, sz), (sx + (mx - sx) * 0.4 - ein, sz + (mz - sz) * 0.42), (mx, mz), (cx, cz), *kamm, (bx, bz), (rx, rz),
                (rx * 0.5, rz + (t - rz) * 0.76), (0, t)]

    def gitter(self):
        y = self.f["stellen"]
        ringe = []
        for s in y:
            r = self.ring(s)
            ringe.append([(x, s, z) for x, z in r] + [(-x, s, z) for x, z in reversed(r[1:-1])])
        n, m = len(ringe[0]), len(y)
        h = n // 2
        ecken = [p for r in ringe for p in r]
        fl = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(m - 1) for i in range(n)]
        for k in (0, m - 1):  # Bug und Heck schließen: untere mit oberer Kette verbinden
            for i in range(h // 2):
                r = [i, i + 1, h - 1 - i, h - i]
                r = r if r[1] != r[2] else [r[0], r[1], r[3]]
                fl.append(tuple(k * n + j for j in r))
                fl.append(tuple(k * n + (n - j) % n for j in r))
        o = aussen(objekt("gitter", ecken, fl, "lack"))
        # Kanten: scharf nach Linie (längs) und Stelle (quer)
        q = o.data.attributes.new("crease_edge", "FLOAT", "EDGE")
        namen = ["schweller", "", "", "schulter", *(["kamm"] if "kamm" in self.l else []), "guertel", "dach"]
        laengs = {i + 2: self.f["kante"][k] for i, k in enumerate(namen) if k in self.f["kante"]}
        quer = self.f["querkanten"]
        for e in o.data.edges:
            a, b = e.vertices
            ka, ia, kb, ib = a // n, a % n, b // n, b % n
            ia, ib = min(ia, n - ia), min(ib, n - ib)
            w = 0.0
            if ka != kb and ia == ib and ia in laengs:
                g = laengs[ia]
                w = g((y[ka] + y[kb]) / 2) if callable(g) else g
            elif ka == kb and ia != ib:
                w = quer.get(y[ka], (0, 0, 0))[0] if min(ia, ib) >= quer.get(y[ka], (0, 0, 0))[1] else 0.0
                if ka in (0, m - 1):
                    w = max(w, self.f["endkante"][0 if ka == 0 else 1])
            q.data[e.index].value = w
        self.roh = o
        self.fein, self.haut = self.unterteilt(4), self.unterteilt(self.f.get("stufe", 3))
        weg(o)
        self.nachschlagen()

    def nachschlagen(self):
        """feine Haut für Normalen und Auflagepunkte vormerken"""
        d = self.fein.data
        d.calc_loop_triangles()
        self.fp = np.array([v.co for v in d.vertices])
        self.fn = np.array([v.normal for v in d.vertices])
        self.ft = np.array([t.vertices for t in d.loop_triangles])
        self.baum = BVHTree.FromPolygons([tuple(p) for p in self.fp], [tuple(t) for t in self.ft.tolist()], all_triangles=True)

    def unterteilt(self, stufe):
        o = bpy.data.objects.new("koerper", self.roh.data.copy())
        bpy.context.scene.collection.objects.link(o)
        s = o.modifiers.new("weich", "SUBSURF")
        s.levels = s.render_levels = stufe
        s.quality = 4
        angewandt(o)
        self.verformen(o.data)
        return o

    def verformen(self, m):
        """Bug und Heck in der Draufsicht gewölbt, Haube mit Sicken – überall gleich, damit alle Fassungen zusammenpassen"""
        p = np.empty(len(m.vertices) * 3)
        m.vertices.foreach_get("co", p)
        p = p.reshape(-1, 3)
        x, y, z = np.abs(p[:, 0]), p[:, 1].copy(), p[:, 2].copy()
        w = self.f["woelbung"]
        glatt = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
        p[:, 1] -= w["bug"] * (x / 0.95) ** w.get("bug_hoch", 2.4) * glatt((y - w["bug_ab"]) / w.get("bug_weite", 0.55))
        hinten = glatt((w["heck_ab"] - y) / w.get("heck_weite", 0.5))
        p[:, 1] += w["heck"] * (x / 0.95) ** w.get("heck_hoch", 2.4) * hinten
        # Heck oben weiter vorn als unten (und Nase unten weiter vorn als oben)
        knick, weich = np.clip(z - 0.6, 0, 1), w.get("heck_weich", 0.0)  # heck_weich: der Knick bei 0,6 m läuft über diese Höhe rund aus
        if weich:
            knick = np.where(np.abs(z - 0.6) < weich, (z - 0.6 + weich) ** 2 / (4 * weich), knick)
        p[:, 1] += w.get("heck_neigung", 0.0) * knick * glatt((w["heck_ab"] - 0.3 - y) / 0.4)
        for (x0, breit, hoehe, y0, y1) in self.f.get("sicken", []):
            oben = glatt((z - 0.45) / 0.15)
            p[:, 2] += hoehe * np.exp(-((x - x0) / breit) ** 2) * glatt((y - y0) / 0.15) * glatt((y1 - y) / 0.25) * oben
        # abgesetzte Kotflügel: hinter dem Vorderrad springt die Flanke nach innen (lang > 0) und läuft wieder aus, vor dem
        # Hinterrad genauso nach vorn (lang < 0) – wie bei den echten Rennwagen mit ihren aufgesetzten Verbreiterungen
        for (y0, tiefe, lang, z0, z1) in self.f.get("absatz", []):
            weg_ = (y0 - y) * math.copysign(1, lang)
            stufe = glatt(weg_ / 0.03) * (1 - glatt((weg_ - 0.05) / (abs(lang) - 0.05)))
            p[:, 0] -= np.sign(p[:, 0]) * tiefe * stufe * glatt((z - z0) / 0.1) * (1 - glatt((z - z1) / 0.12)) * (x > 0.5)
        m.vertices.foreach_set("co", p.ravel())
        m.update()

    def innen(self, tiefe, werkstoff):
        """die Haut um tiefe nach innen versetzt – Boden für flache Vertiefungen (Scheiben, Fugen, Leuchten)"""
        o = bpy.data.objects.new("innen", self.haut0.copy())
        bpy.context.scene.collection.objects.link(o)
        m = o.data
        p, n = np.empty(len(m.vertices) * 3), np.empty(len(m.vertices) * 3)
        m.vertices.foreach_get("co", p)
        m.vertex_normals.foreach_get("vector", n)
        m.vertices.foreach_set("co", p - n * tiefe)
        bestoffen(m, werkstoff)
        return o

    def vertiefen(self, umrisse, tiefe, boden, wand="rahmen", einseitig=False):
        """Vertiefungen folgen der Form: Säulen minus versetzte Haut, das Ergebnis aus der Karosserie schneiden.
        umrisse: Liste (Umriss, Sicht, a, b) – bei „seite“ werden a, b für links gespiegelt"""
        koerper = []
        for umriss, sicht, a, b in umrisse:
            if sicht == "seite":
                koerper += [prisma(umriss, sicht, a, b, wand), prisma(umriss, sicht, -b, -a, wand)]
            else:
                mitte = min(p[0] for p in umriss) < 0 < max(p[0] for p in umriss)
                koerper += [prisma(u, sicht, a, b, wand) for u in ([umriss] if mitte or einseitig else beidseits(umriss, sicht))]
        if tiefe is None:  # durchgehende Öffnung mit eigenem Boden
            for k in koerper:
                verknuepfen(self.haut, k, "DIFFERENCE")
            return
        s = verknuepfen(zusammen(koerper), self.innen(tiefe, boden), "DIFFERENCE")
        verknuepfen(self.haut, s, "DIFFERENCE")

    def keil(self, oben, seite, r=0.05, werkstoff="mulde"):
        """Mulde mit schrägem Boden (Haube): Umriss von oben und von der Seite, geschnitten wird, was in beiden liegt"""
        k = verknuepfen(prisma(rund(oben, r), "oben", 0.2, 1.7, werkstoff), prisma(seite, "seite", -1.3, 1.3, werkstoff), "INTERSECT")
        verknuepfen(self.haut, k, "DIFFERENCE")

    def aushoehlen(self, oben, z0, z1, wandstaerke, werkstoff="schwarz"):
        """Innenraum eines offenen Autos: Umriss von oben ab Höhe z0, die Außenhaut bleibt als Schale stehen"""
        k = verknuepfen(prisma(rund(oben, 0.07), "oben", z0, z1, werkstoff), self.innen(wandstaerke, werkstoff), "INTERSECT")
        verknuepfen(self.haut, k, "DIFFERENCE")

    def auf(self, sicht, p, von=None):
        """Punkt der Karosserie, den man aus der Sicht an der Stelle p sieht; von = +1/−1 (rechts/links bzw. vorn/hinten)"""
        v = von or 1
        start, richtung = {"seite": ((2.0 * v, p[0], p[1]), (-v, 0, 0)), "oben": ((p[0], p[1], 2.5), (0, 0, -1)), "vorn": ((p[0], 4.0 * v, p[1]), (0, -v, 0))}[sicht]
        t = self.baum.ray_cast(Vector(start), Vector(richtung))
        return (np.array(t[0]), np.array(t[1])) if t[0] is not None else (None, None)

    def auflegen(self, umriss, sicht, tiefe, werkstoff, von=1, dicke=0.004, spiegeln=True, fein=0.03):
        """dünnes Teil, das der Form folgt (Lichtstreifen in Leuchten): Umriss auf die Haut gelegt, um tiefe versenkt"""
        mx, my = (sum(p[i] for p in umriss) / len(umriss) for i in (0, 1))
        rand = []
        for a, b in zip(umriss, umriss[1:] + umriss[:1]):
            k = max(1, int(math.dist(a, b) / fein))
            rand += [(a[0] + (b[0] - a[0]) * i / k, a[1] + (b[1] - a[1]) * i / k) for i in range(k)]
        pkt, achse = [], {"seite": 0, "vorn": 1, "oben": 2}[sicht]
        mitte, _ = self.auf(sicht, (mx, my), von)
        for q in rand + [(mx, my)]:
            o, n = self.auf(sicht, q, von)
            if o is None:
                return
            # Randpunkte, die am Teil vorbei weit dahinter treffen (Leuchte → Tür), gehören nicht dazu
            if abs(o[achse] - mitte[achse]) < 0.4:
                pkt.append(o - n * tiefe)
        n = len(pkt) - 1
        for s in ([1, -1] if spiegeln else [1]):
            e = [(p[0] * s, p[1], p[2]) for p in pkt]
            self.teile.append(objekt("auflage", e, [(n, i, (i + 1) % n) for i in range(n)], werkstoff))

    # ------------------------------------------------------------ Anbauteile
    def kasten(self, x0, x1, y0, y1, z0, z1, werkstoff="karbon", fase=0.0, spiegeln=False):
        e = [(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)]
        f = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        for s in ([1, -1] if spiegeln else [1]):
            o = aussen(objekt("kasten", [(s * a, b, c) for a, b, c in e], f, werkstoff))
            if fase:
                self.fase(o, fase)
            self.teile.append(o)

    def haut_x(self, y, z):
        p, _ = self.auf("seite", (y, z))
        return None if p is None else float(p[0])

    def haut_y(self, x, z, von=1):
        p, _ = self.auf("vorn", (x, z), von)
        return None if p is None else float(p[1])

    def haut_z(self, x, y):
        p, _ = self.auf("oben", (x, y))
        return None if p is None else float(p[2])

    def splitter(self, breite, hinten, z0, z1, vor, probe, seite=True):
        """Lippe vorn: folgt der Stoßstange im Abstand vor, außen kleine Endplatten"""
        rand = []
        for x in np.linspace(0, breite - 0.03, 14):
            y = self.haut_y(float(x), probe)
            if y is None or y < hinten + 0.1:
                break
            rand.append((float(x), y + vor))
        rand += [(breite, max(hinten + 0.06, rand[-1][1] - 0.09)), (breite, hinten)]
        self.platte([p for p in reversed(rand)] + [(-x, y) for x, y in rand[1:]], "oben", z0, z1, self.f.get("splitter", "karbon"), 0.004)
        if seite:
            v = rand[-2][1]
            self.platte([(hinten, z0 + 0.004), (v, z0 + 0.004), (v - 0.015, z0 + 0.06), (v - 0.1, z0 + 0.105), (hinten, z0 + 0.12)], "seite", breite - 0.012, breite - 0.002, "karbon", 0.0, True)
        return rand

    def leitblech(self, von, bis, breit):
        """Leitblech an der Ecke der Stoßstange: folgt der Haut von (y, z) nach (y, z), außen hochgestellt"""
        reihen = []
        for i in range(9):
            t = i / 8
            y, z = von[0] + (bis[0] - von[0]) * t, von[1] + (bis[1] - von[1]) * t ** 1.6
            x = self.haut_x(y, z)
            if x is None:
                continue
            b = breit * (0.25 + 0.75 * math.sin(min(1.0, t * 1.3) * math.pi / 2))
            reihen.append([(x - 0.02, y, z), (x + b * 0.8, y, z + 0.004), (x + b, y, z + 0.022)])
        self.flaeche(reihen, "karbon", True)

    def spiegelglas(self, x, y, z, b, h):
        """rundes Glas hinten am Außenspiegel"""
        r = min(b, h) * 0.85
        self.platte(rund([(x - b, z - h), (x + b, z - h), (x + b, z + h), (x - b, z + h)], r), "vorn", y - 0.002, y + 0.02, "spiegel", 0.0, True)

    def ablage(self, rand, y0, z0):
        """schwarze Fläche unter der Frontscheibe: von der Vorderkante des Armaturenbretts (y0, z0) bis zum Scheibenfuß"""
        reihen = []
        for a, b in zip(rand, rand[1:]):
            for k in range(6):
                x, y = (a[i] + (b[i] - a[i]) * k / 6 for i in (0, 1))
                reihen.append([(x, y0, z0), (x, (y0 + y) / 2, (z0 + self.haut_z(x, y)) / 2 - 0.008), (x, y, self.haut_z(x, y) - 0.014)])
        x, y = rand[-1]
        reihen.append([(x, y0, z0), (x, (y0 + y) / 2, (z0 + self.haut_z(x, y)) / 2 - 0.008), (x, y, self.haut_z(x, y) - 0.014)])
        self.flaeche(reihen, "schwarz")
        self.teile[-1]["innen"] = True

    def niete(self, x, y, r=0.013, werkstoff="metall", spiegeln=True):
        """Haubenhalter und ähnliche kleine runde Teile, senkrecht auf der Haut"""
        o, n = self.auf("oben", (x, y))
        if o is not None:
            self.rohr([tuple(o - n * 0.003), tuple(o + n * 0.005)], r, werkstoff, 12, spiegeln)

    def rumpf(self, spanten, werkstoff="lack", spiegeln=False, stufe=3, enden=0.6, schnitte=()):
        """weicher Körper aus Kästen (y, x0, x1, z0, z1) – Seitenkästen, Hutzen; schnitte = (Umriss, Sicht, a, b, Werkstoff)"""
        e, f, m = [], [], len(spanten)
        for y, x0, x1, z0, z1 in spanten:
            xm, zm = (x0 + x1) / 2, (z0 + z1) / 2
            e += [(x, y, z) for x, z in ((x0, z0), (xm, z0), (x1, z0), (x1, zm), (x1, z1), (xm, z1), (x0, z1), (x0, zm))]
        f = [(k * 8 + i, k * 8 + (i + 1) % 8, (k + 1) * 8 + (i + 1) % 8, (k + 1) * 8 + i) for k in range(m - 1) for i in range(8)]
        for k in (0, m - 1):
            y, x0, x1, z0, z1 = spanten[k]
            e.append(((x0 + x1) / 2, y, (z0 + z1) / 2))
            f += [(k * 8 + (i - 1) % 8, k * 8 + i, k * 8 + i + 1, len(e) - 1) for i in (0, 2, 4, 6)]
        o = aussen(objekt("rumpf", e, f, werkstoff))
        q = o.data.attributes.new("crease_edge", "FLOAT", "EDGE")
        for k in o.data.edges:
            a, b = k.vertices
            if a // 8 == b // 8 and a // 8 in (0, m - 1) and max(a, b) < m * 8:
                q.data[k.index].value = enden
        s = o.modifiers.new("weich", "SUBSURF")
        s.levels = s.render_levels = stufe
        angewandt(o)
        for umriss, sicht, a, b, w in schnitte:
            verknuepfen(o, prisma(umriss, sicht, a, b, w), "DIFFERENCE")
        self.teile.append(o)
        if spiegeln:
            self.spiegelbild(o)
        return o

    def schale(self, ringe, werkstoff="lack", spiegeln=False, stufe=3, enden=0.6, schnitte=()):
        """weicher Körper aus Querschnitten: ringe = Listen gleich vieler Punkte (x, y, z), eine gerade Anzahl; Enden geschlossen"""
        n, m = len(ringe[0]), len(ringe)
        e = [p for r in ringe for p in r]
        f = [(k * n + i, k * n + (i + 1) % n, (k + 1) * n + (i + 1) % n, (k + 1) * n + i) for k in range(m - 1) for i in range(n)]
        for k in (0, m - 1):
            e.append(tuple(sum(p[j] for p in ringe[k]) / n for j in range(3)))
            f += [(k * n + (i - 1) % n, k * n + i, k * n + i + 1, len(e) - 1) for i in range(0, n, 2)]
        o = aussen(objekt("schale", e, f, werkstoff))
        q = o.data.attributes.new("crease_edge", "FLOAT", "EDGE")
        for k in o.data.edges:
            a, b = k.vertices
            if max(a, b) < m * n and a // n == b // n and a // n in (0, m - 1):
                q.data[k.index].value = enden
        s = o.modifiers.new("weich", "SUBSURF")
        s.levels = s.render_levels = stufe
        angewandt(o)
        for umriss, sicht, a, b, w in schnitte:
            verknuepfen(o, prisma(umriss, sicht, a, b, w), "DIFFERENCE")
        self.teile.append(o)
        if spiegeln:
            self.spiegelbild(o)
        return o

    def blatt(self, stationen, werkstoff="karbon", spiegeln=False, woelbung=0.1, dicke=0.05):
        """Flügelblatt mit wechselnder Tiefe und Stellung: stationen = (x, y und z der Vorderkante, Tiefe, Anstellung; negativ =
        Hinterkante hoch), dazwischen weich"""
        n, prof = 12, []
        for i in range(n + 1):
            u = (1 - math.cos(math.pi * i / n)) / 2
            prof.append((u, dicke * math.sqrt(u) * (1 - u) * 1.5 + 0.006))
        for i in range(n - 1, 0, -1):
            u = (1 - math.cos(math.pi * i / n)) / 2
            prof.append((u, -woelbung * math.sqrt(u) * (1 - u) * 1.9))
        g = [verlauf(stationen, k) for k in range(1, 5)]
        x0, x1 = stationen[0][0], stationen[-1][0]
        s = max(1, round((x1 - x0) / 0.07)) if len(stationen) > 2 else 1
        e, m, f = [], len(prof), []
        for k in range(s + 1):
            x = x0 + (x1 - x0) * k / s
            y, z, t, w = (h(x) for h in g)
            c, d = math.cos(w), math.sin(w)
            e += [(x, y - u * t * c - h * t * d, z - u * t * d + h * t * c) for u, h in prof]
        for k in range(s):
            f += [(k * m + i, k * m + (i + 1) % m, (k + 1) * m + (i + 1) % m, (k + 1) * m + i) for i in range(m)]
        f += [tuple(range(m)), tuple(range((s + 1) * m - 1, s * m - 1, -1))]
        o = aussen(objekt("blatt", e, f, werkstoff))
        self.teile.append(o)
        if spiegeln:
            self.spiegelbild(o)

    def kugel(self, mitte, radien, werkstoff, quer=(-180, 180), hoch=(-90, 90), schritte=(28, 16)):
        """Ellipsoid oder ein Ausschnitt davon; quer = Winkel um die Hochachse (0 = vorn), hoch = über dem Äquator (Grad)"""
        reihen = []
        for j in range(schritte[1] + 1):
            b = math.radians(hoch[0] + (hoch[1] - hoch[0]) * j / schritte[1])
            zeile = []
            for i in range(schritte[0] + 1):
                a = math.radians(quer[0] + (quer[1] - quer[0]) * i / schritte[0])
                zeile.append((mitte[0] + radien[0] * math.cos(b) * math.sin(a), mitte[1] + radien[1] * math.cos(b) * math.cos(a), mitte[2] + radien[2] * math.sin(b)))
            reihen.append(zeile)
        self.flaeche(reihen, werkstoff)

    def spiegelbild(self, o):
        m = o.data.copy()
        p = np.empty(len(m.vertices) * 3)
        m.vertices.foreach_get("co", p)
        p[0::3] *= -1
        m.vertices.foreach_set("co", p)
        m.flip_normals()
        n = bpy.data.objects.new(o.name, m)
        bpy.context.scene.collection.objects.link(n)
        for k in o.keys():
            n[k] = o[k]
        self.teile.append(n)

    def fase(self, o, breite, stufen=2):
        b = o.modifiers.new("fase", "BEVEL")
        b.width, b.segments, b.limit_method, b.angle_limit = breite, stufen, "ANGLE", 0.7
        return angewandt(o)

    def platte(self, umriss, sicht, a, b, werkstoff="karbon", fase=0.0, spiegeln=False):
        """flaches Teil mit beliebigem Umriss; spiegeln = auch links"""
        for s in ([1, -1] if spiegeln else [1]):
            if s == 1:
                o = prisma(umriss, sicht, a, b, werkstoff)
            elif sicht == "seite":
                o = prisma(umriss, sicht, -b, -a, werkstoff)
            else:
                o = prisma([(-p[0], p[1]) for p in reversed(umriss)], sicht, a, b, werkstoff)
            if fase:
                self.fase(o, fase)
            self.teile.append(o)

    def flaeche(self, reihen, werkstoff, spiegeln=False):
        """Fläche aus Punktreihen (alle gleich lang)"""
        n = len(reihen[0])
        for s in ([1, -1] if spiegeln else [1]):
            e = [(s * p[0], p[1], p[2]) for r in reihen for p in r]
            o = objekt("flaeche", e, [(k * n + i, k * n + i + 1, (k + 1) * n + i + 1, (k + 1) * n + i)[::s] for k in range(len(reihen) - 1) for i in range(n - 1)], werkstoff)
            o["duenn"] = True  # von beiden Seiten zu sehen
            self.teile.append(o)

    def netz(self, ecken, flaechen, werkstoff):
        """viele kleine Flächen in einem Stück (Wabengitter)"""
        if flaechen:
            o = objekt("netz", ecken, flaechen, werkstoff)
            o["duenn"] = True
            self.teile.append(o)

    def rohr(self, punkte, r, werkstoff, seiten=8, spiegeln=False, flach=1.0):
        """Rohr entlang eines weichen Linienzugs"""
        P = [np.array(p, float) for p in punkte]
        weg_ = []
        if len(P) == 2:
            weg_ = P
        else:
            for i in range(len(P) - 1):
                a, b, c, d = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
                for k in range(5):
                    u = k / 5
                    weg_.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3))
            weg_.append(P[-1])
        e, f = [], []
        for i, p in enumerate(weg_):
            t = weg_[min(len(weg_) - 1, i + 1)] - weg_[max(0, i - 1)]
            t /= np.linalg.norm(t)
            h = np.array([0, 0, 1.0]) if abs(t[2]) < 0.9 else np.array([1.0, 0, 0])
            u = np.cross(t, h)
            u /= np.linalg.norm(u)
            v = np.cross(t, u)
            for k in range(seiten):
                w = 2 * math.pi * k / seiten
                e.append(p + (u * math.cos(w) * flach + v * math.sin(w)) * r)
        for i in range(len(weg_) - 1):
            f += [(i * seiten + k, i * seiten + (k + 1) % seiten, (i + 1) * seiten + (k + 1) % seiten, (i + 1) * seiten + k) for k in range(seiten)]
        f += [tuple(range(seiten)), tuple(range(len(e) - 1, len(e) - seiten - 1, -1))]
        for s in ([1, -1] if spiegeln else [1]):
            self.teile.append(aussen(objekt("rohr", [(s * q[0], q[1], q[2]) for q in e], f, werkstoff)))

    def kissen(self, mitte, groesse, werkstoff, spiegeln=False, form=None, stufe=2):
        """weich gerundeter Körper (Spiegel, Hutzen): Quader-Gitter, unterteilt; form(x, y, z in −1…1) verschiebt die Ecken"""
        e = []
        for x in (-1, 0, 1):
            for y in (-1, 0, 1):
                for z in (-1, 0, 1):
                    q = form(x, y, z) if form else (x, y, z)
                    e.append(q)
        f = []
        i = lambda x, y, z: x * 9 + y * 3 + z
        for a in range(2):
            for b in range(2):
                f += [(i(0, a, b), i(0, a, b + 1), i(0, a + 1, b + 1), i(0, a + 1, b)), (i(2, a, b), i(2, a + 1, b), i(2, a + 1, b + 1), i(2, a, b + 1)),
                      (i(a, 0, b), i(a + 1, 0, b), i(a + 1, 0, b + 1), i(a, 0, b + 1)), (i(a, 2, b), i(a, 2, b + 1), i(a + 1, 2, b + 1), i(a + 1, 2, b)),
                      (i(a, b, 0), i(a, b + 1, 0), i(a + 1, b + 1, 0), i(a + 1, b, 0)), (i(a, b, 2), i(a + 1, b, 2), i(a + 1, b + 1, 2), i(a, b + 1, 2))]
        for s in ([1, -1] if spiegeln else [1]):
            o = aussen(objekt("kissen", [(s * (mitte[0] + q[0] * groesse[0]), mitte[1] + q[1] * groesse[1], mitte[2] + q[2] * groesse[2]) for q in e], f, werkstoff))
            m = o.modifiers.new("weich", "SUBSURF")
            m.levels = m.render_levels = stufe
            self.teile.append(angewandt(o))

    def fluegel(self, halb, y, z, tiefe, anstellung, werkstoff="karbon", woelbung=0.1, dicke=0.05, pfeil=0.0):
        """Flügelprofil quer übers Auto (oben fast eben, unten gewölbt), Hinterkante mit kleiner Abrisskante"""
        n, prof = 14, []
        for i in range(n + 1):
            u = (1 - math.cos(math.pi * i / n)) / 2
            prof.append((u, dicke * math.sqrt(u) * (1 - u) * 1.5 + 0.006))
        for i in range(n - 1, 0, -1):
            u = (1 - math.cos(math.pi * i / n)) / 2
            prof.append((u, -woelbung * math.sqrt(u) * (1 - u) * 1.9))
        c, s = math.cos(anstellung), math.sin(anstellung)
        e = []
        for x in np.linspace(-halb, halb, 9):
            zurueck = pfeil * (abs(x) / halb) ** 2
            e += [(x, y - zurueck - u * tiefe * c - h * tiefe * s, z - u * tiefe * s + h * tiefe * c) for u, h in prof]
        m, f = len(prof), []
        for k in range(8):
            f += [(k * m + i, k * m + (i + 1) % m, (k + 1) * m + (i + 1) % m, (k + 1) * m + i) for i in range(m)]
        f += [tuple(range(m)), tuple(range(9 * m - 1, 8 * m - 1, -1))]
        self.teile.append(aussen(objekt("fluegel", e, f, werkstoff)))
        hy, hz = y - pfeil - tiefe * c, z - tiefe * s
        self.kasten(-halb, halb, hy - 0.004, hy + 0.002, hz, hz + 0.018, werkstoff)

    def radkante(self, y0, r, R):
        """umgelegte Kante am Kotflügel: Streifen, der aus der Form herauswächst"""
        stufen = self.f.get("radkante", [(-0.003, -0.05), (-0.003, 0.013), (0.002, 0.0185), (0.03, 0.0185), (0.037, 0.0125), (0.062, 0.004), (0.08, -0.002)])
        for s in (1, -1):
            reihen = []
            for i in range(61):
                w = math.radians(-32 + 244 * i / 60)
                zeile = []
                for d, h in stufen:
                    q = (y0 + math.cos(w) * (R + d), r + math.sin(w) * (R + d))
                    p, _ = self.auf("seite", q, s)
                    zeile = None if p is None or zeile is None or q[1] < self.l["schweller"][1](q[0]) + 0.004 else zeile + [(p[0] + s * h, q[0], q[1])]
                if zeile:
                    reihen.append(zeile)
            self.flaeche(reihen[::s], "lack")
            self.teile[-1]["licht_frei"] = True  # wirft kein Dunkel auf die Haut darunter (sonst Stufen neben der Kante)

    # ------------------------------------------------------------ Ablauf
    def bauen(self):
        f = self.f
        self.haut0 = self.haut.data.copy()
        # Radhäuser: Zylinder, unten offen
        for y0, r, R in f["raeder"]:
            for s in (1, -1):
                n = 56
                kreis = [(y0 + math.cos(2 * math.pi * i / n) * R, r + math.sin(2 * math.pi * i / n) * R) for i in range(n)]
                a, b = (f["radhaus_innen"], 1.4) if s == 1 else (-1.4, -f["radhaus_innen"])
                verknuepfen(self.haut, prisma(kreis, "seite", a, b, "schwarz"), "DIFFERENCE")
        for eintrag in f["oeffnungen"]:
            if "keil" in eintrag:
                self.keil(*eintrag["keil"])
                continue
            if "hohl" in eintrag:
                self.aushoehlen(*eintrag["hohl"])
                continue
            self.vertiefen([(rund(u, eintrag.get("r", 0.02)), s, a, b) for u, s, a, b in eintrag["umrisse"]], eintrag["tiefe"], eintrag.get("boden", "schwarz"), eintrag.get("wand", "rahmen"))
        fugen = [(q, s, a, b) for zug, s, a, b in f["fugen"] for q in strich(zug, f.get("fuge", 0.006))]
        for q in fugen:  # einzeln: die Stücke eines Zugs überlappen sich
            self.vertiefen([q], 0.009, "schwarz", "schwarz")
        # Dachluke über dem Fahrer (links): x0, x1, y0, y1
        if "luke" in f:
            x0, x1, y0, y1 = f["luke"]
            r = rund([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 0.05, 3)
            for q in strich(r + r[:1], 0.005):
                self.vertiefen([(q, "oben", 0.9, 1.6)], 0.007, "schwarz", "schwarz", True)
        for y0, r, R in f["raeder"]:
            self.radkante(y0, r, R)
        f["anbauteile"](self)
        if "abbild" in f:
            self.abbilden(f["abbild"])

    def abbilden(self, w):
        """das fertige Auto auf die Maße eines nahen Verwandten bringen (GT4 und Cup aus der GT3-Form, siehe bausteine.serie):
        längs und hoch über Stützpunkte (alt, neu), quer ab der Tür gestaucht (schmalere Kotflügel). Rund um die Räder ist die
        Abbildung längs eine reine Verschiebung, damit die Radhäuser rund bleiben."""
        L, H, (tuer, k) = w.get("laengs", [(-9, -9), (9, 9)]), w.get("hoch", [(-9, -9), (9, 9)]), w.get("breit", (9, 1))

        def neu(p):
            b = np.abs(p[:, 0])
            return np.stack([np.sign(p[:, 0]) * np.where(b > tuer, tuer + (b - tuer) * k, b), np.interp(p[:, 1], *zip(*L)), np.interp(p[:, 2], *zip(*H))], axis=1)
        for o in [self.fein, self.haut] + self.teile:
            m = o.data
            p = np.empty(len(m.vertices) * 3)
            m.vertices.foreach_get("co", p)
            p = p.reshape(-1, 3)
            if "starr" in o:  # Spiegel behalten ihre Form und rücken nur mit
                q = np.array([list(o["starr"])])
                q[0, 0] *= np.sign(p[:, 0].mean())
                p = p + neu(q) - q
            else:
                p = neu(p)
            m.vertices.foreach_set("co", p.ravel())
            m.update()
        self.f["haube_ab"] = float(np.interp(self.f["haube_ab"], *zip(*L)))
        self.nachschlagen()

    @staticmethod
    def teilen(vieleck, abstand):
        """Vieleck [(Punkt, Normale)] an der Ebene abstand(Punkt) = 0 teilen: (Teil davor, Teil dahinter)"""
        vor, nach = [], []
        for (p, n), (q, m) in zip(vieleck, vieleck[1:] + vieleck[:1]):
            a, b = abstand(p), abstand(q)
            (vor if a >= 0 else nach).append((p, n))
            if a * b < 0:
                t = a / (a - b)
                n2 = n + (m - n) * t
                s = (p + (q - p) * t, n2 / max(1e-9, np.linalg.norm(n2)))
                vor.append(s)
                nach.append(s)
        return vor, nach

    def fertig(self, ziel):
        """alles zu Dreiecken: Lage, Normale, Werkstoff, Farbe und Himmelslicht je Ecke"""
        zeilen, sichtbar, duenn, frei = [], [], [], []
        innen = self.f["masse"]["innen"] if "masse" in self.f else None
        flanke = self.f.get("flanke") or ((-0.6, innen[1] + 0.06, innen[0] - 0.02) if innen else (9, 0, 9))
        # sitzt der Spiegelfuß außerhalb davon (Tür vorn schmaler oder höher), gehört auch das Türstück um ihn dazu: ab y, bis z, ab |x|
        sockel, fleck = [[v.co for v in o.data.vertices] for o in self.teile if o.get("sockel")], None
        if sockel and not self.f.get("offen"):
            fx, fy, fz = np.abs(np.concatenate([np.array(k) for k in sockel])).mean(axis=0)
            if fx < flanke[2] - 0.01 or fz > flanke[1] + 0.01:
                fleck = (fy - 0.14, fz + 0.03, fx - 0.06)
        for o, haut in ([(self.haut, True)] if self.haut else []) + [(t, False) for t in self.teile]:
            m = o.data
            if not haut:
                for p in m.polygons:
                    p.use_smooth = True
                m.set_sharp_from_angle(angle=math.radians(38))
            m.calc_loop_triangles()
            co = np.array([v.co for v in m.vertices])
            nor = np.array([c.vector for c in m.corner_normals])
            merk = {}
            for t in m.loop_triangles:
                name = m.materials[t.material_index].name.split(".")[0]
                pkt = co[list(t.vertices)]
                fl = np.cross(pkt[1] - pkt[0], pkt[2] - pkt[0])
                groesse = np.linalg.norm(fl)
                if groesse < 2e-9:
                    continue
                fl /= groesse
                # aus dem Cockpit zu sehen: alles vor der Scheibe, die Spiegel und die Türhaut, an der sie sitzen (flanke = ab y,
                # bis z, ab |x|) – „aussen“ sind Teile auf der Scheibe, die sonst angeschnitten in der Luft hingen
                vorn = not o.get("fahrer") if self.f.get("offen") else bool(o.get("innen")) or (name != "glas" and not o.get("aussen") and pkt[:, 1].min() > self.f["haube_ab"])
                neben = not vorn and not self.f.get("offen") and name != "glas" and not o.get("aussen") and pkt[:, 1].min() > flanke[0] and pkt[:, 2].min() < flanke[1] and np.abs(pkt[:, 0]).max() > flanke[2]
                if neben and not haut:
                    vorn, neben = pkt[:, 2].max() < flanke[1] and np.abs(pkt[:, 0]).min() > flanke[2], False
                if haut and name == "lack" and fl[2] < -0.75 and pkt[:, 2].max() < 0.24:
                    name = "karbon"
                vieleck = []
                for ecke, v in zip(t.loops, t.vertices):
                    if haut and name in ("lack", "glas", "rotglas"):
                        if v not in merk:
                            merk[v] = self.weiche_normale(co[v])
                        n = merk[v] if np.dot(merk[v], fl) > 0.2 else fl
                    elif haut and name in BODEN:
                        if v not in merk:
                            merk[v] = self.weiche_normale(co[v])
                        n = merk[v] if np.dot(merk[v], fl) > 0.93 else nor[ecke] if np.dot(nor[ecke], fl) > 0.5 else fl
                    else:
                        n = nor[ecke] if np.dot(nor[ecke], fl) > 0 else fl
                    vieleck.append((co[v], n))
                teile = [(vieleck, vorn)]
                if neben:  # Türhaut genau an der Fensterkante teilen, sonst sähe der Fahrer eine gezackte Kante
                    seite = 1 if pkt[:, 0].mean() > 0 else -1
                    unten, oben = self.teilen(vieleck, lambda p: flanke[1] - p[2])
                    aussen_, rest = self.teilen(unten, lambda p: p[0] * seite - flanke[2]) if len(unten) > 2 else ([], [])
                    teile = [(aussen_, True), (rest, False), (oben, False)] if len(aussen_) > 2 else [(vieleck, False)]
                if fleck and haut and not vorn and name != "glas" and pkt[:, 1].max() > fleck[0] and pkt[:, 2].min() < fleck[1] and np.abs(pkt[:, 0]).max() > fleck[2] and pkt[:, 2].max() > fleck[1] - 0.18:  # tiefer verdeckt es die Verkleidung
                    seite, alte, teile = 1 if pkt[:, 0].mean() > 0 else -1, teile, []
                    for ganz, da in alte:
                        ecken, reste = ganz, []
                        for grenze in () if da else (lambda p: p[1] - fleck[0], lambda p: fleck[1] - p[2], lambda p: p[0] * seite - fleck[2]):
                            if len(ecken) > 2:
                                ecken, raus = self.teilen(ecken, grenze)
                                reste.append((raus, False))
                        teile += [*reste, (ecken, True)] if len(ecken) > 2 else [(ganz, False)]
                for ecken, da in teile:
                    for i in range(1, len(ecken) - 1):
                        d = (ecken[0], ecken[i], ecken[i + 1])
                        if len(teile) > 1 and np.linalg.norm(np.cross(d[1][0] - d[0][0], d[2][0] - d[0][0])) < 2e-9:
                            continue
                        sichtbar.append(da)
                        zeilen += [(name, *e) for e in d]
                        duenn += [bool(o.get("duenn"))] * 3
                        frei.append(bool(o.get("licht_frei")))
        namen = [z[0] for z in zeilen]
        lage, normale = np.array([z[1] for z in zeilen]), np.array([z[2] for z in zeilen])
        # gleiche Ecken zusammenfassen
        stoffe = np.array([list(STOFFE).index(n) for n in namen])
        schluessel = np.concatenate([np.round(lage * 1e4 * self.mass), np.round(normale * 60), stoffe[:, None]], axis=1).astype(np.int64)
        _, erste, folge = np.unique(schluessel, axis=0, return_index=True, return_inverse=True)
        lage, normale, stoffe, folge = lage[erste], normale[erste], stoffe[erste], folge.reshape(-1)
        licht = self.himmelslicht(lage, normale, folge, np.array(duenn)[erste], np.array(frei))
        licht = np.where(stoffe == list(STOFFE).index("bremse"), np.maximum(licht, 0.6), licht)  # die Scheibe soll hinter den Speichen zu sehen sein
        # vorderer Teil zuerst: den zeichnet die Cockpit-Sicht als Haube
        dreiecke = folge.reshape(-1, 3)
        vorn = np.array(sichtbar)
        dreiecke = np.concatenate([dreiecke[vorn], dreiecke[~vorn]])
        with io.BytesIO() as d:
            d.write(struct.pack("<4sIIII", b"GSL2" if self.mass != 1 else b"GSA3" if "masse" in self.f else b"GSA2", len(lage), len(dreiecke), int(vorn.sum()), len(STOFFE)))
            for nr, farbe in STOFFE.values():
                d.write(struct.pack("<4B", nr, *(round(f * 255) for f in farbe)))
            d.write(np.round(lage * 1e4 * self.mass).astype("<i2").tobytes())
            d.write(np.clip(np.round(normale * 127), -127, 127).astype("<i1").tobytes())
            d.write(stoffe.astype("<u1").tobytes())
            d.write(np.round(licht * 255).astype("<u1").tobytes())
            d.write(b"\0" * (-d.tell() % 4))
            d.write(dreiecke.astype("<u2" if len(lage) <= 65536 else "<u4").tobytes())
            if "masse" in self.f:
                d.write(b"\0" * (-d.tell() % 4))
                d.write(np.array(masse_zahlen(self.f["masse"]), "<f4").tobytes())
            roh = d.getvalue()
        with open(ziel, "wb") as d:
            d.write(packen(roh))
        return f"{self.name}: {len(lage)} Ecken, {len(dreiecke)} Dreiecke, {os.path.getsize(ziel) // 1024} KB, Maße {np.round(lage.min(axis=0), 2)} bis {np.round(lage.max(axis=0), 2)}"

    def weiche_normale(self, p):
        """Normale der fein unterteilten Form an der nächsten Stelle – so bleibt der Lack trotz der Schnitte glatt"""
        ort, _, i, _ = self.baum.find_nearest(Vector(p))
        a, b, c = self.fp[self.ft[i]]
        v0, v1, v2 = b - a, c - a, np.array(ort) - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        n = d00 * d11 - d01 * d01
        v, w = ((d11 * d20 - d01 * d21) / n, (d00 * d21 - d01 * d20) / n) if n > 1e-18 else (0, 0)
        q = self.fn[self.ft[i]].T @ np.array([1 - v - w, v, w])
        return q / (np.linalg.norm(q) or 1)

    def himmelslicht(self, lage, normale, folge, duenn, frei=None):
        """Anteil des Himmels, den jede Ecke sieht (0…1): Strahlen gegen das ganze Auto und den Boden; frei = Dreiecke, die nichts verdecken"""
        hart = folge.reshape(-1, 3) if frei is None else folge.reshape(-1, 3)[~frei]
        boden = [(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)]
        k = len(lage)
        baum = BVHTree.FromPolygons([tuple(p) for p in lage] + boden, [tuple(t) for t in hart.tolist()] + ([(k, k + 1, k + 2), (k, k + 2, k + 3)] if self.boden else []), all_triangles=True)
        N, gold = 10 if os.environ.get("GSRA_ENTWURF") else 40, math.pi * (3 - math.sqrt(5))
        kugel = [(math.sqrt((i + 0.5) / N), i * gold) for i in range(N)]
        strahl = [(r * math.cos(w), r * math.sin(w), math.sqrt(1 - r * r)) for r, w in kugel]
        aus = np.ones(k)
        for i in range(k):
            aus[i] = 0
            for seite in (1, -1) if duenn[i] else (1,):
                n = Vector(normale[i]) * seite
                u = n.orthogonal().normalized()
                v = n.cross(u)
                p = Vector(lage[i]) + n * self.abstand
                frei = 0.0
                for a, b, c in strahl:
                    t = baum.ray_cast(p, u * a + v * b + n * c, self.reichweite)
                    frei += 1.0 if t[0] is None else min(1.0, t[3] / self.reichweite) ** 1.5 * 0.8
                aus[i] = max(aus[i], frei / N)
        return np.clip(aus * 1.08, 0.06, 1)


def masse_zahlen(m):
    """echte Maße des Autos in fester Reihenfolge (gelesen in auto-datei.ts: masseLesen)"""
    lichter = (m["lichter"] + [(0.0, 0.0, 0.0)] * 4)[:4]
    return [*m["vorn"], *m["hinten"], m["halb"], *m["auge"], *m["lenkrad"], *m["innen"], *m["tafel"], *m["seite"], *m["seiteX"], *m["dach"], len(m["lichter"]), *[z for l in lichter for z in l], m["felge"]]


class Lenkrad(Auto):
    """Lenkrad: dieselben Bausteine ohne Karosserie, fünfmal feinere Maße in der Datei"""
    mass, reichweite, boden, abstand = 5, 0.05, False, 0.0004

    def __init__(self, name, plan):
        self.name, self.plan, self.f, self.teile, self.haut = name, plan, {"offen": True}, [], None

    def bauen(self):
        self.plan(self)

    def rund(self, ecken, r):
        return rund(ecken, r)

    def flaeche(self, reihen, werkstoff, spiegeln=False):
        """hier sind Flächen Hüllen fester Körper: nach außen drehen, nur von außen zu sehen"""
        super().flaeche(reihen, werkstoff, spiegeln)
        for o in self.teile[-2 if spiegeln else -1:]:
            aussen(o)
            o["duenn"] = False

    def weich(self, punkte, k):
        """weicher Zug durch die Punkte, k Zwischenschritte"""
        P, z = [np.array(p, float) for p in punkte], []
        for i in range(len(P) - 1):
            a, b, c, d = P[max(0, i - 1)], P[i], P[i + 1], P[min(len(P) - 1, i + 2)]
            for j in range(k):
                u = j / k
                z.append(tuple(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u ** 3)))
        return z + [tuple(P[-1])]

    def text(self, wort, x, z, y, hoehe, werkstoff="weiss"):
        """Beschriftung, mittig um (x, z), zum Fahrer gedreht"""
        k = bpy.data.curves.new("text", "FONT")
        k.body, k.size, k.resolution_u, k.align_x, k.align_y = wort, hoehe * 1.35, 1, "CENTER", "CENTER"
        t = bpy.data.objects.new("text", k)
        bpy.context.scene.collection.objects.link(t)
        m = bpy.data.meshes.new_from_object(t.evaluated_get(bpy.context.evaluated_depsgraph_get()))
        weg(t)
        self.teile.append(objekt("text", [(x + v.co.x, y, z + v.co.y) for v in m.vertices], [tuple(p.vertices) for p in m.polygons], werkstoff))


class Rad(Lenkrad):
    """Rad: wie das Lenkrad, dünne Schalen sind von beiden Seiten zu sehen"""
    reichweite = 0.12

    def rundschrift(self, wort, r, winkel, hoehe, x, werkstoff):
        """Beschriftung auf der Reifenflanke, im Bogen um die Achse; von außen (+x) zu lesen"""
        self.text(wort, 0.0, 0.0, 0.0, hoehe, werkstoff)
        m = self.teile[-1].data
        p = np.empty(len(m.vertices) * 3)
        m.vertices.foreach_get("co", p)
        p = p.reshape(-1, 3)
        w, h = winkel - p[:, 0] / r, r + p[:, 2]
        m.vertices.foreach_set("co", np.stack([np.full(len(w), x), np.cos(w) * h, np.sin(w) * h], axis=1).ravel())
        m.update()

    def flaeche(self, reihen, werkstoff, spiegeln=False):
        Auto.flaeche(self, reihen, werkstoff, spiegeln)


def modelle(welche):
    """Autos aus modelle/ – nur die verlangten werden geladen"""
    ordner = os.path.join(os.path.dirname(os.path.abspath(__file__)), "modelle")
    namen = [d[:-3] for d in sorted(os.listdir(ordner)) if d.endswith(".py")]
    return {n.replace("_", "-"): importlib.import_module(f"modelle.{n}").AUTO for n in namen if "alle" in welche or n.replace("_", "-") in welche}


def los():
    """Aufruf: -- name1,name2 zielordner [bericht] – „alle“ baut jedes Modell"""
    import traceback
    arg = sys.argv[sys.argv.index("--") + 1:]
    welche, ziel = arg[0].split(","), arg[1]
    os.makedirs(ziel, exist_ok=True)
    bericht = []
    try:
        alle = {**AUTOS, **FORMELN, **ORIGINALE, **modelle(welche), **LENKRAEDER, **FELGEN}
    except Exception as e:
        alle = {}
        bericht.append(f"Laden: FEHLER {e}\n{traceback.format_exc()}")
    bericht += [f"{n}: unbekannt" for n in welche if alle and n != "alle" and n not in alle]
    for name, form in alle.items():
        if "alle" not in welche and name not in welche:
            continue
        for o in list(bpy.data.objects):
            weg(o)
        try:
            a = Lenkrad(name, form) if name in LENKRAEDER else Rad(name, form) if name in FELGEN else Auto(name, form)
            a.bauen()
            bericht.append(a.fertig(os.path.join(ziel, f"{name}.auto")))
        except Exception as e:  # Bericht statt stillem Abbruch: Blender läuft ohne Fenster
            bericht.append(f"{name}: FEHLER {e}\n{traceback.format_exc()}")
    with open(os.path.join(ziel, f"bericht-{arg[2] if len(arg) > 2 else arg[0]}.txt"), "w", encoding="utf8") as d:
        d.write("\n".join(bericht) + "\n")


if __name__ == "__main__":
    los()
