# Räder für bauen.py: Rennreifen, Felge mit Zentralverschluss, Bremsscheibe dahinter. Eigene Formen ohne Schriftzüge.
# Gebaut wird ein Rad mit 0,35 m Halbmesser und 0,30 m Breite, Achse = x, Außenseite nach +x, Mitte im Ursprung; die App
# streckt es auf die Maße des Autos. Speichen zuletzt (Merkmal „fahrer“): dreht das Rad schnell, lässt die App sie weg und
# zeichnet den Schleier (szene3d.ts).
import math

SEITEN = 52


def ring(a, profil, werkstoff, seiten=SEITEN):
    """Drehkörper um die Achse; profil = (x, Halbmesser)"""
    a.flaeche([[(x, math.cos(2 * math.pi * k / seiten) * r, math.sin(2 * math.pi * k / seiten) * r) for x, r in profil] for k in range(seiten + 1)], werkstoff)


def speiche(a, stationen, werkstoff="felge"):
    """Balken entlang (Halbmesser, Winkel, x vorn, halbe Breite, Tiefe): vorn schmaler als hinten, dadurch Glanzkanten"""
    reihen = []
    for r, w, x, b, t in stationen:
        c, s = math.cos(w), math.sin(w)
        p = lambda q, dx: (x + dx, c * r - s * q, s * r + c * q)
        reihen.append([p(-b * 0.6, 0), p(b * 0.6, 0), p(b, -t * 0.28), p(b * 0.92, -t), p(-b * 0.92, -t), p(-b, -t * 0.28), p(-b * 0.6, 0)])
    a.flaeche(reihen, werkstoff)
    a.teile[-1]["fahrer"] = True


def reifen(a, werkstoff="felge"):
    halb = [(0.118, 0.239), (0.134, 0.252), (0.1455, 0.278), (0.149, 0.303), (0.1455, 0.325), (0.136, 0.3405), (0.12, 0.3478), (0.06, 0.35)]
    ring(a, halb + [(-x, r) for x, r in reversed(halb)], "reifen")
    # Felgenhorn, Bett, dunkler Grund, Bremsscheibe mit Topf
    ring(a, [(0.1185, 0.2415), (0.1235, 0.238), (0.1215, 0.2305), (0.108, 0.2275), (0.09, 0.224), (-0.06, 0.219)], werkstoff)
    ring(a, [(-0.06, 0.219), (-0.055, 0.0)], "schwarz", 26)
    ring(a, [(0.0, 0.193), (0.004, 0.19), (0.004, 0.108), (0.0, 0.105)], "bremse")
    ring(a, [(0.004, 0.108), (0.03, 0.094), (0.036, 0.0)], "dunkelmetall", 26)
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


def sieben_doppel(a):
    """sieben Doppelspeichen, zum Rand leicht gespreizt"""
    reifen(a)
    for k in range(7):
        w = 2 * math.pi * k / 7
        for s in (1, -1):
            speiche(a, [(0.04, w + s * 0.26, 0.072, 0.0085, 0.03), (0.095, w + s * 0.135, 0.076, 0.0075, 0.026), (0.16, w + s * 0.1, 0.091, 0.0068, 0.022), (0.229, w + s * 0.092, 0.109, 0.0078, 0.021)])
        speiche(a, [(0.206, w - 0.1, 0.101, 0.006, 0.016), (0.209, w, 0.102, 0.006, 0.016), (0.206, w + 0.1, 0.101, 0.006, 0.016)])


def gerade(a, n=10, breit=1.0, werkstoff="felgedunkel"):
    """gerade Speichen, zum Rand breiter"""
    reifen(a, werkstoff)
    for k in range(n):
        w = 2 * math.pi * k / n
        speiche(a, [(r, w, x, b * breit, t) for r, x, b, t in ((0.038, 0.072, 0.0135, 0.032), (0.09, 0.074, 0.0105, 0.028), (0.16, 0.089, 0.0105, 0.024), (0.205, 0.102, 0.0135, 0.022), (0.23, 0.109, 0.019, 0.021))], werkstoff)


FELGEN = {"felge-1": zehn_y, "felge-2": sieben_doppel, "felge-3": lambda a: zehn_y(a, "felgedunkel"), "felge-4": gerade, "felge-5": lambda a: gerade(a, 14, 0.66)}
