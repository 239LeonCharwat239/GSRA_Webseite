# Porsche 963 (GTP)
# Aus Foto (Bilder der Simulation von vorn, hinten, schräg oben): flache breite Nase, die über dem offenen Bug schwebt, je vier
# Leuchtfelder in dunklen Gehäusen, runde Kotflügel mit offenem Rücken, dünnes rotes Leuchtband quer unter dem Heck, zwei
# Auspuffrohre im Rücken, große dunkle Finne, hohe Endplatten mit rotem Lichtstrich.
from gtp import endplatten, grundteile, gtp, linse, oeffnung, querrippen

BUG = [(-0.6, 0.245), (0.0, 0.232), (0.6, 0.245), (0.76, 0.27), (0.76, 0.05), (-0.76, 0.05), (-0.76, 0.27)]
LAMPE = [(0.37, 0.3), (0.43, 0.42), (0.86, 0.495), (0.905, 0.465), (0.88, 0.315), (0.8, 0.285), (0.43, 0.262)]


def anbauteile(a):
    grundteile(a, {"finne": [(-0.5, 1.02), (-1.2, 0.84), (-2.0, 0.65), (-2.32, 0.57), (-2.36, 0.66), (-2.24, 1.0), (-2.26, 1.07), (-2.2, 1.09), (-1.0, 1.085), (-0.72, 1.07)], "finne_stoff": "karbon", "fluegel": (-2.13, 1.0, 0.29, 0.985),
                   "kamera": -0.1, "kamera_z": 1.085, "spiegel": (0.82, 1.24, 0.9)})
    endplatten(a, [(-2.03, 0.1), (-2.04, 0.5), (-2.09, 0.82), (-2.14, 1.03), (-2.18, 1.1), (-2.54, 1.115), (-2.555, 1.09), (-2.555, 0.5), (-2.5, 0.12)], licht=[(-2.556, 0.7), (-2.556, 1.08)])
    # vier Leuchtfelder je Seite, zwei über zwei, der Neigung des Gehäuses nach
    linse(a, [(0.475, 0.415), (0.645, 0.444), (0.652, 0.385), (0.46, 0.358)])
    linse(a, [(0.67, 0.449), (0.845, 0.479), (0.862, 0.418), (0.677, 0.389)])
    linse(a, [(0.435, 0.34), (0.655, 0.37), (0.655, 0.315), (0.47, 0.29)])
    linse(a, [(0.68, 0.374), (0.862, 0.4), (0.852, 0.343), (0.68, 0.318)])
    querrippen(a, 0.735, 0.885, (1.45, 1.41, 1.37))
    # Lufthutze: niedrig, schwarz, läuft in den Rücken aus; Leitflossen am Dachrand
    a.rumpf([(0.12, -0.13, 0.13, 1.0, 1.075), (0.03, -0.15, 0.15, 0.99, 1.09), (-0.3, -0.145, 0.145, 0.98, 1.085), (-0.8, -0.1, 0.1, 0.9, 1.0), (-1.15, -0.05, 0.05, 0.82, 0.9)], "karbon", False, 3, 0.9)
    a.kasten(-0.105, 0.105, 0.08, 0.127, 1.035, 1.07, "schwarz", 0.006)
    a.platte([(0.12, 0.96), (-0.35, 0.95), (-0.3, 1.035), (-0.1, 1.045)], "seite", 0.335, 0.343, "karbon", 0.002, True)
    # Auspuff im Rücken
    a.rohr([(0.15, -1.35, 0.72), (0.155, -1.6, 0.752)], 0.058, "metall", 20, True)
    a.rohr([(0.15, -1.35, 0.72), (0.155, -1.603, 0.752)], 0.05, "schwarz", 20, True)
    # Leuchtband quer unter dem Heck
    a.blatt([(-0.975, -2.4, 0.6, 0.13, 0.0), (-0.5, -2.43, 0.565, 0.13, 0.0), (0.0, -2.44, 0.555, 0.13, 0.0), (0.5, -2.43, 0.565, 0.13, 0.0), (0.975, -2.4, 0.6, 0.13, 0.0)], "schwarzglanz", False, 0.06, 0.06)
    for dz in (0.006, -0.012):
        reihen = [[(x, y - 0.133, z + dz), (x, y - 0.133, z + dz + 0.008)] for x, y, z in ((-0.95, -2.402, 0.598), (-0.7, -2.418, 0.58), (-0.5, -2.43, 0.565), (0.0, -2.44, 0.555), (0.5, -2.43, 0.565), (0.7, -2.418, 0.58), (0.95, -2.402, 0.598))]
        a.flaeche(reihen, "rot")
    # Lamellen im Kühlluftauslass der Flanke
    for y in (0.42, 0.34, 0.26, 0.18):
        a.platte([(y, 0.27), (y - 0.01, 0.27), (y - 0.045, 0.45), (y - 0.035, 0.45)], "seite", 0.9, 0.965, "karbon", 0.0, True)


AUTO = gtp([
    oeffnung("vorn", 1.7, 2.8, 0.028, LAMPE, 0.03, "schwarzglanz"),
    oeffnung("seite", 0.6, 1.3, 0.08, [(0.5, 0.455), (0.1, 0.455), (0.0, 0.36), (0.12, 0.26), (0.5, 0.25)], 0.03),
    oeffnung("oben", 0.5, 1.2, 0.03, [(0.08, -1.42), (0.23, -1.42), (0.26, -1.78), (0.12, -1.86), (0.08, -1.8)], 0.03, "dunkelmetall"),
], anbauteile, bug=BUG)
