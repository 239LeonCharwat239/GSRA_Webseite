# Räder für bauen.py: Rennreifen, Felge mit Zentralverschluss, Bremsscheibe dahinter. Eigene Formen ohne Schriftzüge.
# Gebaut wird ein Rad mit 0,35 m Halbmesser und 0,30 m Breite, Achse = x, Außenseite nach +x, Mitte im Ursprung; die App
# streckt es auf die Maße des Autos. Speichen zuletzt (Merkmal „fahrer“): dreht das Rad schnell, lässt die App sie weg und
# zeichnet den Schleier (szene3d.ts).
import math

SEITEN = 52
RAND = 0.2415  # Felgenhorn des Rads in Grundgröße


def halbmesser(a, r):
    """Halbmesser bei anderer Felgengröße (a.felge = Anteil der Grundgröße): Felge kleiner, Reifenflanke höher"""
    k = getattr(a, "felge", 1.0)
    return r * k if r <= RAND else 0.35 - (0.35 - r) * (0.35 - RAND * k) / (0.35 - RAND)


def ring(a, profil, werkstoff, seiten=SEITEN):
    """Drehkörper um die Achse; profil = (x, Halbmesser)"""
    profil = [(x, halbmesser(a, r)) for x, r in profil]
    a.flaeche([[(x, math.cos(2 * math.pi * k / seiten) * r, math.sin(2 * math.pi * k / seiten) * r) for x, r in profil] for k in range(seiten + 1)], werkstoff)


def speiche(a, stationen, werkstoff="felge"):
    """Balken entlang (Halbmesser, Winkel, x vorn, halbe Breite, Tiefe): vorn schmaler als hinten, dadurch Glanzkanten"""
    reihen = []
    for r, w, x, b, t in stationen:
        r = halbmesser(a, r)
        c, s = math.cos(w), math.sin(w)
        p = lambda q, dx: (x + dx, c * r - s * q, s * r + c * q)
        reihen.append([p(-b * 0.6, 0), p(b * 0.6, 0), p(b, -t * 0.28), p(b * 0.92, -t), p(-b * 0.92, -t), p(-b, -t * 0.28), p(-b * 0.6, 0)])
    a.flaeche(reihen, werkstoff)
    a.teile[-1]["fahrer"] = True


def reifen(a, werkstoff="felge", band=None):
    # Flanke mit Felgenschutz-Wulst und umlaufender Rille, kantige Schulter, heller abgefahrene Lauffläche
    flanke = [(0.117, 0.2385), (0.1255, 0.2415), (0.1335, 0.2465), (0.1355, 0.2505), (0.1345, 0.2545), (0.1415, 0.268), (0.147, 0.285), (0.149, 0.302), (0.1478, 0.3155), (0.1462, 0.3185), (0.1466, 0.3215), (0.1425, 0.3325), (0.1365, 0.3405), (0.1285, 0.3455)]
    innen = [(0.1285, 0.3455), (0.1425, 0.332), (0.149, 0.302), (0.1415, 0.268), (0.117, 0.2385)]
    ring(a, flanke, "reifen")
    ring(a, [(-x, r) for x, r in innen], "reifen", 32)
    ring(a, [(0.1285, 0.3455), (0.118, 0.3488), (0.06, 0.35), (-0.06, 0.35), (-0.118, 0.3488), (-0.1285, 0.3455)], "lauf")
    for w in (math.pi / 2, -math.pi / 2):
        a.rundschrift("GSRA", halbmesser(a, 0.2935), w, 0.024, 0.1498, band or "k-gelb")
    if band:  # farbiges Band auf der Flanke, für die Beschriftung unterbrochen
        for von, bis in ((-60, 60), (120, 240)):
            a.flaeche([[(x, math.cos(math.radians(w)) * halbmesser(a, r), math.sin(math.radians(w)) * halbmesser(a, r)) for x, r in ((0.1488, 0.292), (0.1493, 0.2965), (0.1494, 0.301))] for w in range(von, bis + 1, 5)], band)
    # Felgenhorn, Bett, dunkler Grund, Bremsscheibe mit Topf
    ring(a, [(0.1185, 0.2415), (0.1235, 0.2385), (0.123, 0.2355)], "felge")
    ring(a, [(0.123, 0.2355), (0.1205, 0.2305), (0.108, 0.2275), (0.09, 0.224), (-0.06, 0.219)], werkstoff)
    ring(a, [(-0.06, 0.219), (-0.055, 0.0)], "schwarz", 26)
    ring(a, [(-0.03, 0.201), (0.002, 0.201), (0.004, 0.199), (0.004, 0.124), (0.001, 0.122)], "bremse")
    for k in range(18):  # Schlitze der Scheibe, schräg gestellt
        w = 2 * math.pi * k / 18
        a.flaeche([[(0.0044, math.cos(w + d + e) * halbmesser(a, r), math.sin(w + d + e) * halbmesser(a, r)) for e in (-0.009, 0.009)] for r, d in ((0.132, 0.0), (0.16, 0.07), (0.192, 0.17))], "felgeschwarz")
    ring(a, [(0.001, 0.122), (0.006, 0.117), (0.024, 0.104), (0.03, 0.094), (0.036, 0.0)], "dunkelmetall", 26)
    # Zentralmutter
    ring(a, [(0.05, 0.05), (0.078, 0.047), (0.082, 0.041), (0.082, 0.034), (0.112, 0.031), (0.115, 0.027), (0.115, 0.018), (0.1, 0.0165), (0.1, 0.0)], "dunkelmetall", 26)


def zehn_y(a, werkstoff="felge"):
    """zehn schlanke Speichen, die sich zum Rand hin gabeln"""
    reifen(a, werkstoff)
    for k in range(10):
        w = 2 * math.pi * k / 10
        speiche(a, [(0.038, w, 0.074, 0.0125, 0.03), (0.085, w, 0.074, 0.0095, 0.026), (0.125, w, 0.083, 0.0085, 0.022)], werkstoff)
        for s in (1, -1):
            speiche(a, [(0.112, w + s * 0.01, 0.08, 0.0062, 0.022), (0.165, w + s * 0.068, 0.093, 0.0056, 0.02), (0.229, w + s * 0.118, 0.1085, 0.0066, 0.02)], werkstoff)


def sieben_doppel(a, werkstoff="felge"):
    """sieben Doppelspeichen, zum Rand leicht gespreizt"""
    reifen(a, werkstoff)
    for k in range(7):
        w = 2 * math.pi * k / 7
        for s in (1, -1):
            speiche(a, [(0.04, w + s * 0.26, 0.072, 0.0085, 0.03), (0.095, w + s * 0.135, 0.076, 0.0075, 0.026), (0.16, w + s * 0.1, 0.091, 0.0068, 0.022), (0.229, w + s * 0.092, 0.109, 0.0078, 0.021)], werkstoff)
        speiche(a, [(0.206, w - 0.1, 0.101, 0.006, 0.016), (0.209, w, 0.102, 0.006, 0.016), (0.206, w + 0.1, 0.101, 0.006, 0.016)], werkstoff)


def gerade(a, n=10, breit=1.0, werkstoff="felgeschwarz"):
    """gerade Speichen, zum Rand breiter"""
    reifen(a, werkstoff)
    for k in range(n):
        w = 2 * math.pi * k / n
        speiche(a, [(r, w, x, b * breit, t) for r, x, b, t in ((0.038, 0.072, 0.0135, 0.032), (0.09, 0.074, 0.0105, 0.028), (0.16, 0.089, 0.0105, 0.024), (0.205, 0.102, 0.0135, 0.022), (0.23, 0.109, 0.019, 0.021))], werkstoff)


def formel_felge(a):
    """13 Zoll: zehn schlanke Speichen, hohe Reifenflanke"""
    a.felge = 0.87
    reifen(a, "felge", "k-rot")
    for k in range(10):
        w = 2 * math.pi * k / 10
        speiche(a, [(r, w, x, b, t) for r, x, b, t in ((0.04, 0.082, 0.0125, 0.03), (0.1, 0.085, 0.0095, 0.026), (0.17, 0.095, 0.0088, 0.022), (0.21, 0.104, 0.0115, 0.02), (0.231, 0.11, 0.016, 0.02))], "felge")


def formel_schwarz(a, speichen=12, breite=0.72, mutter="k-rot"):
    """13 Zoll in Schwarz mit zwölf Speichen und roter Zentralmutter (Formel 4, Super Formula)"""
    a.felge = 0.87
    gerade(a, speichen, breite, "felgeschwarz")
    ring(a, [(0.0835, 0.0412), (0.0835, 0.0335), (0.1135, 0.0312), (0.1165, 0.0272), (0.1165, 0.018), (0.1, 0.016)], mutter, 26)


def stahlfelge(a):
    """15 Zoll aus Stahl (NASCAR Trucks und zweite Liga): gewölbte Scheibe mit acht runden Löchern, fünf Radmuttern"""
    a.felge = 0.87
    reifen(a, "felgeschwarz")
    ring(a, [(0.112, 0.2275), (0.098, 0.214), (0.092, 0.2)], "felgeschwarz")
    ring(a, [(0.0795, 0.121), (0.072, 0.1), (0.074, 0.072), (0.094, 0.05), (0.096, 0.036), (0.07, 0.032), (0.066, 0.0)], "felgeschwarz", 40)
    for k in range(8):
        w = 2 * math.pi * k / 8
        speiche(a, [(r, w, x, b, 0.014) for r, x, b in ((0.112, 0.079, 0.0475), (0.122, 0.0805, 0.034), (0.137, 0.083, 0.0265), (0.155, 0.086, 0.0245), (0.173, 0.0885, 0.0275), (0.188, 0.0905, 0.0385), (0.2, 0.092, 0.08))], "felgeschwarz")
    for k in range(5):
        w = 2 * math.pi * (k + 0.25) / 5
        y, z = math.cos(w) * 0.083 * a.felge, math.sin(w) * 0.083 * a.felge
        a.rohr([(0.068, y, z), (0.087, y, z)], 0.0095, "k-gelb", 6)


def formel1_felge(a):
    """18 Zoll mit geschlossener Kappe, wie seit 2022 in der Formel 1"""
    a.felge = 0.94
    reifen(a, "felgeschwarz", "k-rot")
    ring(a, [(0.121, 0.231), (0.118, 0.2), (0.124, 0.13), (0.121, 0.075), (0.108, 0.05)], "schwarzglanz")
    ring(a, [(0.1235, 0.158), (0.1245, 0.152)], "felge")
    for k in range(12):
        w = 2 * math.pi * k / 12
        speiche(a, [(0.085, w, 0.1245, 0.006, 0.006), (0.118, w, 0.1262, 0.0085, 0.006)], "felgedunkel")


def fuenf_doppel(a, werkstoff="felge"):
    """fünf breite Speichen, die sich vor dem Rand teilen (Straßenrad des MX-5 von 2010)"""
    reifen(a, werkstoff)
    for k in range(5):
        w = 2 * math.pi * k / 5
        speiche(a, [(0.04, w, 0.076, 0.024, 0.034), (0.085, w, 0.08, 0.02, 0.03), (0.13, w, 0.088, 0.017, 0.026)], werkstoff)
        for s in (1, -1):
            speiche(a, [(0.11, w + s * 0.05, 0.085, 0.0095, 0.026), (0.165, w + s * 0.16, 0.097, 0.0095, 0.023), (0.23, w + s * 0.23, 0.109, 0.0115, 0.021)], werkstoff)


def fuenf_breit(a):
    """13 bis 15 Zoll: fünf breite Speichen in Silber (ältere Formelwagen, Schulwagen)"""
    a.felge = 0.87
    gerade(a, 5, 2.3, "felge")
    ring(a, [(0.082, 0.05), (0.092, 0.046), (0.098, 0.036), (0.098, 0.0)], "felgedunkel", 30)


def schuessel(a, werkstoff="felge", schrauben=True):
    """15 Zoll, tiefe geschlossene Aluminiumschüssel mit verschraubtem Klemmring (Dirt-Wagen)"""
    a.felge = 0.87
    reifen(a, werkstoff)
    ring(a, [(0.108, 0.232), (0.092, 0.222), (0.06, 0.2), (0.045, 0.16), (0.045, 0.115), (0.062, 0.085), (0.068, 0.055), (0.09, 0.048), (0.092, 0.0)], werkstoff, 44)
    ring(a, [(0.1375, 0.258), (0.1435, 0.254), (0.1435, 0.238), (0.1375, 0.234)], werkstoff, 44)
    for k in range(6):
        w = 2 * math.pi * k / 6
        y, z = math.cos(w) * 0.07 * a.felge, math.sin(w) * 0.07 * a.felge
        a.rohr([(0.05, y, z), (0.076, y, z)], 0.0085, "dunkelmetall", 6)
    for k in range(16 if schrauben else 0):
        w = 2 * math.pi * k / 16
        y, z = math.cos(w) * halbmesser(a, 0.246), math.sin(w) * halbmesser(a, 0.246)
        a.rohr([(0.14, y, z), (0.1475, y, z)], 0.0055, "dunkelmetall", 6)


FELGEN = {"felge-12": fuenf_breit, "felge-13": schuessel, "felge-14": lambda a: schuessel(a, "felgeschwarz"), "felge-11": lambda a: formel_schwarz(a, 10, 0.95, "metall"), "felge-8": fuenf_doppel, "felge-1": lambda a: zehn_y(a, "felgedunkel"), "felge-2": lambda a: sieben_doppel(a, "felgeschwarz"), "felge-3": lambda a: zehn_y(a, "felgeschwarz"), "felge-4": gerade, "felge-5": lambda a: gerade(a, 14, 0.66, "felgeschwarz"), "felge-6": formel_felge, "felge-7": formel1_felge, "felge-9": formel_schwarz, "felge-10": stahlfelge}
