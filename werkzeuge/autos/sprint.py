# Sprint Cars, Midgets und Micros: kurzer Radstand, schmaler Rumpf, Fahrer hoch in der Mitte vor der Hinterachse, Rohrkäfig,
# Starrachsen, runder Tank im Heck, sehr breite Hinterräder; mit oder ohne die großen Flügel.
# Gebaut wird um das Cockpit der Formelwagen (formelwagen.py); danach rückt alles nach oben (HOCH) und so weit nach hinten,
# dass die Mitte des Radstands im Nullpunkt liegt. Angaben in diesem Baukasten: Meter, Höhen schon um HOCH vermindert.
from bausteine import serie, streifen, waben
from einsitzer import einsitzer

HOCH = 0.2


def kaefig(a, z=1.28, x=0.3, vorn=0.56, hinten=-0.42, r=0.02, stoff="schwarz"):
    """Überrollkäfig: vier Säulen, Dachrahmen, Streben nach vorn und hinten, Kreuz hinter dem Fahrer"""
    a.rohr([(x, vorn, 0.6), (x, vorn - 0.03, 0.72), (x * 0.95, vorn - 0.16, z - 0.12), (x * 0.92, vorn - 0.24, z - 0.02), (x * 0.92, vorn - 0.36, z)], r, stoff, 10, True)
    a.rohr([(x * 0.92, vorn - 0.34, z), (x * 0.93, hinten + 0.08, z + 0.025), (x * 0.95, hinten, z - 0.03), (x, hinten - 0.02, z - 0.25), (x, hinten - 0.03, 0.45)], r, stoff, 10, True)
    for y, h in ((vorn - 0.3, z - 0.002), (hinten + 0.06, z + 0.022)):
        a.rohr([(-x * 0.92, y, h), (x * 0.92, y, h)], r, stoff, 10)
    a.rohr([(-x, hinten - 0.02, 0.78), (x, hinten - 0.02, 0.78)], r * 0.9, stoff, 10)
    a.rohr([(-x * 0.95, hinten - 0.01, z - 0.05), (x, hinten - 0.02, 0.6)], r * 0.8, stoff, 10)
    a.rohr([(x * 0.96, hinten, z - 0.1), (x * 0.7, hinten - 0.42, 0.52)], r * 0.8, stoff, 10, True)
    a.rohr([(x * 1.02, vorn - 0.05, 0.8), (x * 1.04, 0.05, 0.84), (x * 1.02, hinten, 0.86)], r * 0.8, stoff, 10, True)  # Seitenrohr auf Armhöhe
    a.rohr([(x * 0.98, vorn - 0.1, 0.92), (x * 0.9, vorn + 0.4, 0.6)], r * 0.75, stoff, 10, True)


def achsen(a, V, H, rahmen=0.27, stoff="metall"):
    """Starrachse vorn und hinten, Längslenker, Dämpfer, Drehstabhebel, Radnaben"""
    xv, yv, rv, bv = V
    xh, yh, rh, bh = H
    zv, zh = rv - HOCH, rh - HOCH
    a.rohr([(-xv + bv * 0.35, yv, zv), (xv - bv * 0.35, yv, zv)], 0.027, stoff, 12)
    a.rohr([(-xh + bh * 0.4, yh, zh), (xh - bh * 0.4, yh, zh)], 0.036, stoff, 14)
    a.kugel((0.0, yh, zh), (0.12, 0.13, 0.13), "dunkelmetall")
    a.rohr([(0.0, yh, zh), (0.0, yh + 0.7, zh + 0.04)], 0.045, "dunkelmetall", 12)
    for z0, z1 in ((zv + 0.06, 0.2), (zv - 0.055, 0.06)):
        a.rohr([(xv - bv * 0.75, yv - 0.01, z0), (rahmen, yv - 0.75, z1)], 0.0125, stoff, 8, True)
    for z0, z1 in ((zh + 0.1, 0.3), (zh - 0.09, 0.1)):
        a.rohr([(xh - bh * 0.72, yh + 0.01, z0), (rahmen + 0.03, yh + 0.72, z1)], 0.014, stoff, 8, True)
    a.rohr([(xv - bv * 0.9, yv - 0.03, zv + 0.03), (rahmen * 0.95, yv - 0.16, 0.56)], 0.018, "k-rot", 10, True)
    a.rohr([(xh - bh * 0.72, yh - 0.03, zh + 0.03), (rahmen, yh - 0.12, 0.62)], 0.02, "k-rot", 10, True)
    for (x, y, r, b), z in ((V, zv), (H, zh)):
        a.rohr([(x - b * 0.42, y, z), (x + b * 0.2, y, z)], r * 0.3, "dunkelmetall", 20, True)
    a.rohr([(-rahmen, yv - 0.06, 0.02), (xv - bv * 0.9, yv - 0.1, zv - 0.03)], 0.011, stoff, 8)  # Spurstange


def stossfaenger(a, vorn, hinten, H, unten=0.06, stoff="metall"):
    """Rohrbügel vorn und hinten, seitliche Bügel vor den Hinterrädern"""
    a.rohr([(0.2, vorn - 0.35, unten + 0.06), (0.22, vorn - 0.05, unten + 0.05), (0.15, vorn, unten + 0.05), (0.0, vorn + 0.012, unten + 0.05)], 0.016, stoff, 10, True)
    a.rohr([(0.2, vorn - 0.35, unten + 0.24), (0.2, vorn - 0.06, unten + 0.2), (0.13, vorn - 0.01, unten + 0.2), (0.0, vorn, unten + 0.2)], 0.014, stoff, 10, True)
    a.rohr([(0.2, hinten + 0.4, unten + 0.1), (0.24, hinten + 0.08, unten + 0.12), (0.16, hinten, unten + 0.12), (0.0, hinten - 0.012, unten + 0.12)], 0.016, stoff, 10, True)
    a.rohr([(0.2, hinten + 0.42, unten + 0.38), (0.24, hinten + 0.1, unten + 0.34), (0.16, hinten + 0.02, unten + 0.34), (0.0, hinten + 0.01, unten + 0.34)], 0.014, stoff, 10, True)
    x, y, r, b = H
    aussen = x + b * 0.18
    for z in (unten + 0.02, unten + 0.17):
        a.rohr([(0.3, y + r + 0.62, z), (aussen - 0.12, y + r + 0.52, z), (aussen, y + r + 0.4, z), (aussen, y + r + 0.16, z), (aussen - 0.1, y + r + 0.07, z), (0.3, y + r + 0.07, z)], 0.0155, stoff, 10, True)


def kruemmer(a, y, x=0.27, z=0.36, zylinder=4, schritt=0.115, endrohr=0.95):
    """Auspuffkrümmer: vier Rohre aus der Haube, die in ein Endrohr laufen"""
    for k in range(zylinder):
        yk = y - k * schritt
        a.rohr([(x - 0.05, yk, z), (x + 0.07, yk - 0.015, z - 0.01), (x + 0.115, yk - 0.09, z - 0.05), (x + 0.12, y - zylinder * schritt - 0.06, z - 0.08)], 0.021, "metall", 10, True)
    ende = y - zylinder * schritt - endrohr * 0.45
    a.rohr([(x + 0.12, y - zylinder * schritt - 0.02, z - 0.08), (x + 0.135, ende + 0.1, z - 0.1), (x + 0.16, ende, z - 0.1)], 0.042, "metall", 14, True)
    a.rohr([(x + 0.153, ende + 0.03, z - 0.1), (x + 0.1605, ende - 0.002, z - 0.1)], 0.036, "schwarz", 14, True)


def dachfluegel(a, halb=0.76, tiefe=1.52, vorn=0.82, z=1.4, steigung=0.27, platte=(0.22, 0.3), stoff="lack"):
    """großer Flügel über dem Käfig: gewölbtes Blatt, Abrisskante, hohe Seitenbleche, vier Stützen"""
    a.blatt([(0.0, vorn, z, tiefe, -steigung), (halb - 0.03, vorn, z, tiefe, -steigung)], stoff, True)
    ye, ze = vorn - tiefe * 0.97, z + tiefe * steigung
    a.rohr([(halb, ye + 0.45, ze + platte[1] * 0.75), (halb * 0.12, vorn - tiefe * 0.45, z + tiefe * steigung * 0.5 + 0.05)], 0.008, "metall", 8, True)
    a.platte([(ye, ze - 0.03), (ye - 0.012, ze - 0.03), (ye - 0.02, ze + 0.055), (ye - 0.008, ze + 0.055)], "seite", -halb, halb, stoff)
    unten, oben = platte
    v, h = vorn + 0.16, ye - 0.16
    a.platte([(v, z - unten * 0.75), (v - 0.12, z - unten), (h + 0.1, z - unten * 0.4 + tiefe * steigung * 0.25), (h, z + tiefe * steigung * 0.4), (h, ze + oben * 0.75), (h + 0.35, ze + oben), (v - 0.5, z + oben * 1.05), (v, z + oben * 0.45)], "seite", halb, halb + 0.012, stoff, 0.003, True)
    for y in (vorn - 0.3, ye + 0.35):  # Versteifungen außen auf den Blechen
        t = (vorn - y) / tiefe
        a.kasten(halb + 0.012, halb + 0.022, y - 0.012, y + 0.012, z - unten * 0.6 + t * tiefe * steigung * 0.6, z + oben * 0.8 + t * tiefe * steigung * 0.6, "metall", 0.0, True)
    for y0, z0, y1 in ((0.2, 1.27, 0.42), (-0.34, 1.3, -0.36)):
        a.rohr([(0.27, y0, z0), (0.3, y1, z + (vorn - y1) * steigung - 0.01)], 0.014, "metall", 8, True)


def nasenfluegel(a, halb=0.45, tiefe=0.6, vorn=2.42, z=0.5, steigung=0.3, hoch=0.3, stoff="lack"):
    a.blatt([(0.0, vorn, z, tiefe, -steigung), (halb - 0.02, vorn, z, tiefe, -steigung)], stoff, True)
    ye, ze = vorn - tiefe * 0.97, z + tiefe * steigung
    a.platte([(ye, ze - 0.02), (ye - 0.01, ze - 0.02), (ye - 0.014, ze + 0.03), (ye - 0.004, ze + 0.03)], "seite", -halb, halb, stoff)
    a.platte([(vorn + 0.05, z - 0.07), (ye - 0.05, z - 0.02), (ye - 0.05, ze + hoch * 0.45), (ye + 0.12, ze + hoch * 0.5), (vorn + 0.05, z + hoch * 0.4)], "seite", halb, halb + 0.009, stoff, 0.002, True)
    for y in (vorn - 0.14, ye + 0.12):
        a.rohr([(0.14, y, z + (vorn - y) * steigung - 0.01), (0.16, y - 0.12, 0.3)], 0.012, "metall", 8, True)

def verkleidung(a, b, hoch=0.86, hinten=0.93, ab=0.98, dach=None, blende=0.0):
    """Keil vor dem Fahrer und hohe Seitenbleche; dach = Höhe des Käfigs: Blechdach darauf, blende = Schild über der Sicht"""
    z = a.haut_z(0.0, ab) or 0.66
    a.platte([(ab, z - 0.03), (0.5, hoch), (0.46, hoch), (0.46, 0.62), (ab, 0.55)], "seite", -b * 0.94, b * 0.94, "lack", 0.01)
    a.platte([(ab - 0.05, 0.56), (0.5, hoch - 0.01), (0.3, hoch + 0.02), (-0.38, hinten), (-0.44, hinten - 0.03), (-0.44, 0.5), (0.0, 0.46)], "seite", b * 1.0, b * 1.0 + 0.007, "lack", 0.002, True)
    if dach:
        x = b * 0.92
        a.platte([(-x, 0.26), (x, 0.26), (x, -0.4), (-x, -0.4)], "oben", dach + 0.022, dach + 0.03, "lack", 0.0)
        if blende:
            a.platte([(0.27, dach + 0.03), (0.35, dach - blende), (0.343, dach - blende), (0.262, dach + 0.024)], "seite", -x, x, "lack")
    # Sitz mit Kopfstütze
    a.platte([(-0.2, 0.62), (-0.3, 0.62), (-0.36, 1.06), (-0.3, 1.08), (-0.24, 0.95)], "seite", -0.17, 0.17, "schwarz", 0.02)
    a.platte([(-0.32, 0.86), (-0.3, 1.06), (-0.12, 1.04), (-0.1, 0.9)], "seite", 0.15, 0.19, "schwarz", 0.012, True)


def sprintwagen(radstand, V, H, halb, sitz=0.48, felge=13, lang=1.0, breit=0.31, fluegel=None, nase=None, zylinder=4, kopf=1.28, tank=1.0, mehr=None, seite=None, stossstange=True, helm=0.96, blech=None, blende=0.0, spitz=0.34):
    """V, H = (quer, Halbmesser, Breite) der Räder; sitz = Augen vor der Hinterachse; lang = Überhang vorn und hinten (Faktor);
    fluegel, nase = Angaben für dachfluegel/nasenfluegel (leer = übliche Größe, None = ohne); blech = Blechdach auf dem Käfig"""
    yh = 0.05 - sitz
    yv, dy = yh + radstand, yh + radstand / 2
    v, h = (V[0], yv, V[1], V[2]), (H[0], yh, H[1], H[2])
    spitze, ende = yv + 0.13 * lang, yh - 0.74 * tank * lang
    b, mitte = breit, (spitze + 0.86) / 2

    def teile(a):
        kaefig(a, kopf)
        verkleidung(a, b, helm - 0.1, helm - 0.03, 0.98, kopf if blech else None, blende)
        achsen(a, v, h, breit - 0.03)
        if stossstange:
            stossfaenger(a, spitze + (0.26 if nase is None else 0.2) * lang, ende - 0.08, h)
        if zylinder:
            kruemmer(a, yv - 0.42, breit - 0.03, 0.4, zylinder, 0.11)
        waben(a, [(-b * 0.4, spitz - 0.02), (b * 0.4, spitz - 0.02), (b * 0.46, 0.19), (-b * 0.46, 0.19)], 0.03, 1, 0.026)
        if fluegel is not None:
            dachfluegel(a, **fluegel)
        if nase is not None:
            nasenfluegel(a, vorn=spitze + 0.36 * lang, **nase)
        if mehr:
            mehr(a)

    f = einsitzer(
        v, h, [(spitze, b * 0.58, 0.16, spitz, 0.35), (spitze - 0.16, b * 0.74, 0.1, spitz + 0.09, 0.3), (mitte, b * 0.9, 0.07, spitz + 0.23, 0.3), (0.86, b * 0.98, 0.06, 0.665, 0.3)],
        [(-0.52, b * 1.0, 0.1, 0.5, 0.7, b * 0.55), (-0.52 - (0.52 + ende) * -0.3, b * 0.98, 0.12, 0.5, 0.68, b * 0.55), (-0.52 - (0.52 + ende) * -0.7, b * 0.86, 0.16, 0.44, 0.6, b * 0.45), (ende, b * 0.4, 0.26, 0.36, 0.44, b * 0.18)],
        halb, felge, breit=b, lager=None, spiegelort=None, polster="schwarz", mehr=teile, seite=seite or (-0.36, 0.3, 0.5, helm - 0.06), seiteX=(b * 0.8, b * 1.2), nummer=(0.12, 1.0, 1.4, 0.5), kopf=helm,
        oeffnungen=[{"umrisse": [([(-b * 0.44, spitz), (b * 0.44, spitz), (b * 0.5, 0.17), (-b * 0.5, 0.17)], "vorn", spitze - 0.3, spitze + 0.4)], "tiefe": 0.09, "r": 0.02}],
        fugen=[([(0.006, 1.0), (0.25, 1.0)], "oben", 0.2, 0.9), ([(1.0, 0.7), (1.0, 0.2)], "seite", 0.1, 0.6)])
    return serie(f, abbild={"laengs": [(-9, -9 - dy), (9, 9 - dy)], "hoch": [(-9, -9 + HOCH), (9, 9 + HOCH)]},
                 masse={"vorn": (V[0], radstand / 2, V[1], V[2]), "hinten": (H[0], -radstand / 2, H[1], H[2]), "halb": halb, "felge": felge, "auge": (0.0, 0.05 - dy, helm + 0.05 + HOCH), "lenkrad": (0.0, 0.42 - dy, helm - 0.14 + HOCH, 0.38),
                        "tafel": (0.41 - dy, helm - 0.09 + HOCH, 0.115), "innen": (b * 0.92, helm - 0.1 + HOCH, 0.42 - dy, 0.6 - dy, kopf + HOCH, 0.2 - dy, b * 0.9, 0.0)})