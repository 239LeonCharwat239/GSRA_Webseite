# Amerikanische Coupés der Achtziger: die drei Street Stocks auf Asphalt und die NASCAR-Wagen von 1987. Kantige Karosserie mit
# waagerechter Gürtellinie, Stoßfängerstufe vorn und hinten, ohne Außenspiegel, Netz im Fahrerfenster, Rohrkäfig.
# Seitenlinie, Fenster und Höhen aus der Seitenansicht im Handbuch der Street Stocks abgemessen, Breiten aus der Vorderansicht.
# Street Stock: Das Handbuch nennt 5207 × 2007 mm und 2667 mm Radstand; Länge und Radstand passen nicht zu seiner eigenen
#   Seitenansicht. Hier gelten deren Verhältnisse, der Maßstab folgt aus den 26-Zoll-Reifen: Radstand 2880 mm, Breite 1,93 m.
# NASCAR 1987: Radstand 2794 mm (110 Zoll) und Dachhöhe 1,295 m (51 Zoll) nach dem Regelheft der Serie, Umrisse aus Foto.
import numpy as np

from bausteine import antennen, kaefig, oeffnung, rennwagen, streifen, waben
from formen import kreis
from nascar_gen4 import bogenspoiler, tankdeckel
from nascar_stahl import RADKANTE, fensternetz, scheibe_vorn, spoiler

HALB = 1.44
NAMEN = ("schweller", "breit", "schulter", "guertel", "dach", "mitte")
# gemeinsamer Mittelteil (längs, quer, hoch)
MITTE = {
    "schweller": [(1.44, 0.945, 0.185), (0.95, 0.95, 0.18), (-0.9, 0.95, 0.18), (-1.44, 0.945, 0.27)],
    "breit": [(1.44, 0.965, 0.58), (0.9, 0.957, 0.57), (-0.9, 0.957, 0.59), (-1.44, 0.965, 0.61)],
    "schulter": [(1.44, 0.925, 0.822), (0.85, 0.92, 0.835), (0.0, 0.915, 0.832), (-0.9, 0.915, 0.838), (-1.44, 0.92, 0.854)],
    "guertel": [(1.44, 0.76, 0.856), (0.85, 0.775, 0.878), (0.3, 0.77, 0.862), (-0.9, 0.77, 0.868), (-1.44, 0.765, 0.892)],
}


def nase(stufen, unten=0.19):
    """Vorderwagen aus Stufen (längs, Oberkante Mitte, halbe Breite, Abfall zur Schulter): Haube, Nasenkante, Stoßfänger, Schürze"""
    z = {n: [] for n in NAMEN}
    for y, o, b, ab in stufen:
        z["mitte"].append((y, o))
        z["dach"].append((y, b * 0.44, o - 0.004))
        z["guertel"].append((y, b * 0.8, o - ab * 0.35))
        z["schulter"].append((y, b * 0.97, o - ab))
        z["breit"].append((y, b, min(0.56, 0.2 + (o - ab - 0.2) * 0.62)))
        z["schweller"].append((y, b * 0.985, unten))
    return z


def heck(stufen, unten):
    """Hinterwagen aus Stufen wie nase(); unten = (hoch vorn, hoch hinten) der Unterkante"""
    z = nase(stufen)
    y0, y1 = stufen[0][0], stufen[-1][0]
    z["schweller"] = [(y, b * 0.985, unten[0] + (unten[1] - unten[0]) * (y0 - y) / (y0 - y1)) for y, _, b, _ in stufen]
    z["breit"] = [(y, b, min(0.6, unten[1] + (o - ab - unten[1]) * 0.6)) for y, o, b, ab in stufen]
    return z


def linien(vorn, dach, hinten, halb, tief=0.0):
    """alles zu den Linien der Karosserie zusammensetzen und auf den Radstand bringen; tief = Schweller so viel tiefer"""
    um = lambda y: y - np.sign(y) * (HALB - halb) * min(1.0, max(0.0, (abs(y) - 0.9) / (HALB - 0.9)))
    aus = {}
    for n in NAMEN:
        punkte = [*vorn[n], *(dach[n] if n in dach else MITTE[n]), *hinten[n]]
        aus[n] = [(float(um(p[0])), *(p[1:] if n != "schweller" else (p[1], p[2] - tief))) for p in punkte]
    return aus


def mulde(u, d=0.018):
    mx, my = sum(p[0] for p in u) / len(u), sum(p[1] for p in u) / len(u)
    return [(x + (d if x > mx else -d), y + (d if y > my else -d)) for x, y in u]


def coupe(vorn, dach, hinten, fenster, gesicht, eigene=(), nascar=False, haube=1.86, felge=10, bug=0.14, unten=0.19, **neu):
    """vorn, hinten = Stufen (siehe nase, heck); dach = Dachlinien {dach, mitte} und die Querkanten; fenster = Frontscheibe
    (Fuß außen, Fuß Mitte, Oberkante, halbe Breite unten und oben), Heckscheibe (Umriss von oben), Seitenfenster"""
    halb = 1.397 if nascar else HALB
    L = linien(nase(vorn, unten), dach, heck(*hinten), halb, 0.05 if nascar else 0.0)
    um = lambda y: float(y - np.sign(y) * (HALB - halb) * min(1.0, max(0.0, (abs(y) - 0.9) / (HALB - 0.9))))
    stellen = sorted({round(um(y), 4) for y in [*(s[0] for s in vorn), 1.62, HALB, 1.15, *dach["stellen"], -HALB, *(s[0] for s in hinten[0])]}, reverse=True)
    seite, mitte, oben, b, bo = fenster["vorn"]
    r = 0.345 if nascar else 0.33
    ganz = [L["mitte"][0][0], -L["mitte"][-1][0]]
    decke = max(p[1] for p in L["mitte"]) - 0.085

    def teile(a):
        f = a.f["masse"]
        a.ablage([(-b, seite), (-b * 0.65, mitte - 0.02), (0.0, mitte), (b * 0.65, mitte - 0.02), (b, seite)], f["innen"][3] - 0.07, f["innen"][1] - 0.01)
        kaefig(a, 0.72, -0.5, -1.2, 0.62)
        antennen(a, -1.9, -0.3)
        a.kasten(-0.42, 0.42, -2.1, -1.66, 0.22, 0.42, "schwarz", 0.03)
        u = fenster["netz"]
        fensternetz(a, u, 0.065)
        for x, y in ((0.2, haube), (0.62, haube - 0.04), (0.64, 1.1)):
            a.niete(x, y, 0.012, "metall")
        gesicht(a)
    s = [(v, "seite", 0.45, 1.3) for v in fenster["seite"]]
    f = {
        "linien": L, "stellen": stellen, "kante": {"schweller": 0.75, "schulter": 0.6, "guertel": 0.25, "dach": 0.45}, "endkante": (0.4, 0.5), "radhaus_innen": 0.5, "fuge": 0.005,
        "querkanten": {**{round(um(k), 4): v for k, v in dach["kanten"].items()}, **neu.pop("kanten", {})}, "splitter": "schwarz", "radkante": RADKANTE, "absatz": [],
        "woelbung": {"bug": bug, "bug_ab": um(1.75), "bug_weite": 0.55, "bug_hoch": 2.2, "heck": 0.07, "heck_ab": -1.85, "heck_weite": 0.4},
        "raeder": [(halb, r + 0.005, 0.42 if not nascar else 0.405), (-halb, r + 0.005, 0.425 if not nascar else 0.405)], "haube_ab": 0.76,
        "oeffnungen": [
            {"umrisse": [(scheibe_vorn(seite - 0.012, mitte + 0.012, oben - 0.07, b + 0.014, bo - 0.006), "oben", 0.75, 1.6), (mulde(fenster["hinten"], 0.026), "oben", 0.8, 1.6), *((mulde(v), *rest) for v, *rest in s)], "tiefe": 0.0035, "r": 0.018, "boden": "schwarz", "wand": "schwarz"},
            {"umrisse": [(scheibe_vorn(seite, mitte, oben, b, bo), "oben", 0.75, 1.6), (fenster["hinten"], "oben", 0.8, 1.6), *s], "tiefe": 0.009, "r": 0.018, "boden": "glas", "wand": "schwarz"},
            *eigene],
        "fugen": [([(0.006, haube + 0.1), (0.66, haube + 0.08), (0.7, 1.4), (0.715, 0.9)], "oben", 0.5, 1.2), ([(0.006, -1.66), (0.64, -1.66), (0.66, -2.18)], "oben", 0.7, 1.2)],
        "anbauteile": teile,
        "masse": {"vorn": (0.805, halb, r, 0.27), "hinten": (0.805, -halb, r, 0.27), "halb": round(sum(ganz) / 2, 3), "auge": (-0.34, -0.12, decke - 0.14), "lenkrad": (-0.34, 0.3, 0.86, 0.42), "innen": (0.82, 0.83, 0.44, 0.84, decke, 0.18, 0.68, 0.06),
                  "tafel": (0.5, 0.9, 0.125), "seite": (-0.4, 0.6, 0.27, 0.8), "seiteX": (0.6, 1.2), "dach": (0.44, -0.8, 0.12, 1.1), "lichter": [], "felge": felge},
        **neu}
    return rennwagen(f, 0, 0, 0, 0.25, False)


def hutze(a, y0=1.5, y1=0.98, b=0.27, h=0.075):
    """Haubenhutze: vorn flach auslaufend, hinten offen"""
    z = lambda y: a.haut_z(0.0, y)
    a.rumpf([(y0 + 0.16, -0.03, 0.03, z(y0) - 0.05, z(y0) + 0.004), (y0, -b * 0.42, b * 0.42, z(y0) - 0.04, z(y0) + h * 0.45), (y0 - 0.2, -b * 0.95, b * 0.95, z(y0 - 0.2) - 0.03, z(y0 - 0.2) + h), (y1, -b, b, z(y1) - 0.03, z(y1) + h * 1.05)], "lack", False, 2, 0.5)
    a.kasten(-b * 0.86, b * 0.86, y1 - 0.004, y1 + 0.01, z(y1) + 0.006, z(y1) + h * 0.8, "schwarz", 0.004)


def schuerze(a, ecke, hinten, oben, unten, vor, probe):
    """ausgestelltes Blech unter der Nase, sauber um die Ecke: vorn der Front nach (bis quer = ecke), dann der Flanke bis hinten"""
    weg = [(float(x), a.haut_y(float(x), probe)) for x in np.linspace(0, ecke, 15)]
    y = weg[-1][1] - 0.012
    while y > hinten:
        x = a.haut_x(y, probe)
        if x is not None and x > weg[-1][0] - 0.002:
            weg.append((x, y))
        y -= 0.012 if len(weg) < 24 else 0.05
    halb = [(-x, y) for x, y in weg[:0:-1]] + weg
    n = len(halb)
    normal = []
    for i in range(n):
        p, q = halb[max(0, i - 2)], halb[min(n - 1, i + 2)]
        l = np.hypot(q[0] - p[0], q[1] - p[1])
        normal.append((-(q[1] - p[1]) / l, (q[0] - p[0]) / l))
    # an der Flanke läuft das Blech fast senkrecht, vorn steht es um vor heraus
    aussen = lambda i, v: (halb[i][0] + normal[i][0] * min(v, 0.012), halb[i][1] + normal[i][1] * v)
    a.flaeche([[(*aussen(i, 0.01), oben), (*aussen(i, 0.008 + vor * 0.45), (oben + unten) / 2), (*aussen(i, vor), unten)] for i in range(n)], "schwarz")
    a.flaeche([[(*aussen(i, vor), unten), (*aussen(i, -0.05), unten + 0.004)] for i in range(n)], "schwarz")
    for i in range(3, n - 3, 3):
        x, y = aussen(i, 0.009 + vor * 0.2)
        a.kugel((x, y, oben - 0.035), (0.006, 0.005, 0.006), "metall", schritte=(6, 4))


def endrohr(a, y, z=0.2, x=0.935, rechts=False):
    """Auspuff unter der Tür: ovale Öffnung mit Rohr"""
    for s in ((1,) if rechts else (1, -1)):
        a.rohr([(s * (x - 0.12), y + 0.1, z), (s * (x + 0.004), y, z)], 0.05, "schwarz", 20)
        a.rohr([(s * (x - 0.12), y + 0.1, z), (s * (x + 0.012), y - 0.004, z)], 0.036, "metall", 18)
        a.rohr([(s * x, y, z), (s * (x + 0.0135), y - 0.005, z)], 0.03, "schwarz", 18)


# ---------------------------------------------------------------- Dachformen: Stufenheck, Fließheck, gewölbte Heckscheibe
def dachform(punkte, kanten):
    """punkte = (längs, Mitte oben, halbe Breite der Dachkante, Abfall zur Kante)"""
    return {"mitte": [(y, m) for y, m, _, _ in punkte], "dach": [(y, b, m - ab) for y, m, b, ab in punkte], "stellen": [p[0] for p in punkte], "kanten": kanten}


VORNE = [(1.44, 0.882, 0.48, 0.01), (1.0, 0.904, 0.58, 0.017), (0.86, 0.912, 0.69, 0.02), (0.6, 1.075, 0.668, 0.028), (0.32, 1.227, 0.645, 0.036), (0.08, 1.272, 0.636, 0.04)]
DACH_EAGLE = dachform([*VORNE, (-0.3, 1.285, 0.63, 0.042), (-0.7, 1.278, 0.625, 0.04), (-0.92, 1.252, 0.62, 0.037), (-1.1, 1.195, 0.62, 0.03), (-1.44, 1.03, 0.62, 0.018), (-1.64, 0.955, 0.62, 0.01)], {0.86: (0.75, 6), 0.08: (0.3, 7), -1.64: (0.5, 6)})
DACH_STUFE = dachform([*VORNE, (-0.3, 1.287, 0.632, 0.042), (-0.72, 1.28, 0.628, 0.04), (-0.86, 1.258, 0.625, 0.036), (-1.0, 1.165, 0.625, 0.026), (-1.23, 0.965, 0.63, 0.012), (-1.44, 0.94, 0.62, 0.01)], {0.86: (0.75, 6), 0.08: (0.4, 7), -0.86: (0.4, 7), -1.23: (0.65, 6)})
DACH_BLASE = dachform([*VORNE, (-0.3, 1.287, 0.632, 0.042), (-0.72, 1.28, 0.628, 0.04), (-0.95, 1.245, 0.622, 0.034), (-1.2, 1.165, 0.61, 0.03), (-1.55, 1.02, 0.6, 0.024), (-1.86, 0.938, 0.6, 0.008)], {0.86: (0.75, 6), 0.08: (0.4, 7), -1.86: (0.5, 6)})
DACH_FLACH = dachform([(1.44, 0.862, 0.48, 0.01), (1.0, 0.885, 0.58, 0.017), (0.84, 0.895, 0.69, 0.02), (0.58, 1.045, 0.665, 0.028), (0.3, 1.19, 0.635, 0.036), (0.06, 1.232, 0.62, 0.042), (-0.3, 1.243, 0.612, 0.044), (-0.62, 1.23, 0.605, 0.042), (-0.9, 1.18, 0.6, 0.038), (-1.25, 1.05, 0.6, 0.026), (-1.56, 0.93, 0.62, 0.012)], {0.84: (0.75, 6), 0.06: (0.3, 7), -1.56: (0.5, 6)})

__all__ = ["coupe", "hutze", "endrohr", "schuerze", "bogenspoiler", "spoiler", "tankdeckel", "oeffnung", "streifen", "waben", "kreis", "DACH_EAGLE", "DACH_STUFE", "DACH_BLASE", "DACH_FLACH", "dachform", "VORNE"]
