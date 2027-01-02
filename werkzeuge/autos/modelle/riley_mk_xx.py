# Riley Mk XX Daytona Prototype (2008)
# Gesicht aus den Bildern der Simulation: tief heruntergezogene spitze Nase zwischen rundlichen, freistehenden Kotflügeln, große
# runde Leuchten hinter klaren Abdeckungen, zwei flache Kühlöffnungen, hohe Kabine mit großer Scheibe, Spiegel auf langen Armen,
# Flügel auf zwei Stützen, seitliche Platten am Heck.
from daytona import LINIEN, daytona, grundteile, kreis, lamellen, oeffnung, streifen, teile, waben

LAMPE = kreis(0.79, 0.555, 0.125, 26, 1.12)
KUEHLER = [(0.07, 0.27), (0.3, 0.29), (0.4, 0.25), (0.38, 0.16), (0.07, 0.15)]
FORM = {
    "kamm": [(2.36, 0.69, 0.42), (2.22, 0.675, 0.57), (2.02, 0.655, 0.72), (1.75, 0.645, 0.815), (1.39, 0.65, 0.845), (1.08, 0.67, 0.815), (0.8, 0.71, 0.765), *LINIEN["kamm"][7:]],
    "guertel": [(2.36, 0.52, 0.26), (2.22, 0.51, 0.31), (2.02, 0.49, 0.375), (1.75, 0.475, 0.45), (1.39, 0.48, 0.545), (1.08, 0.53, 0.63), (0.8, 0.58, 0.69), *LINIEN["guertel"][7:]],
    "dach": [(2.36, 0.2, 0.25), (2.22, 0.2, 0.315), (2.02, 0.21, 0.4), (1.75, 0.22, 0.49), (1.39, 0.28, 0.595), (1.08, 0.43, 0.685), (0.86, 0.52, 0.775), *LINIEN["dach"][7:]],
    "mitte": [(2.36, 0.252), (2.22, 0.32), (2.02, 0.408), (1.75, 0.502), (1.39, 0.612), (1.08, 0.712), (0.86, 0.82), *LINIEN["mitte"][7:]],
}


def anbauteile(a):
    grundteile(a, teile({"splitter": (0.985, 1.84, 0.055, 0.073, 0.06, 0.13), "spiegel": (0.86, 1.12, 0.99, (0.74, 1.14, 0.8), (0.1, 0.06, 0.055)),
                         "fluegel": (-1.98, 1.15, 0.27, 0.92, [(-1.95, 1.05), (-1.97, 1.2), (-2.34, 1.23), (-2.35, 1.03)], "lack"), "stuetzen": [([(-1.76, 0.82), (-1.96, 0.8), (-2.14, 1.15), (-2.02, 1.155)], 0.3)]}))
    a.auflegen(kreis(0.79, 0.555, 0.088, 26, 1.1), "vorn", 0.022, "metall", 1, 0.004, True, 0.05)
    a.auflegen(kreis(0.79, 0.555, 0.06, 24, 1.1), "vorn", 0.018, "led", 1, 0.004, True, 0.05)
    a.auflegen(LAMPE, "vorn", 0.002, "glas", 1, 0.004, True, 0.05)
    for s in (1, -1):
        waben(a, [(s * x, z) for x, z in KUEHLER][::s], 0.05, 1, 0.022)
    # senkrechte Platten hinter den Hinterrädern
    a.platte([(-1.88, 0.3), (-1.9, 0.8), (-2.36, 0.86), (-2.38, 0.3)], "seite", 0.965, 0.978, "lack", 0.004, True)
    for x in (0.68, 0.8):
        a.auflegen(kreis(x, 0.69, 0.045, 20), "vorn", 0.004, "rot", -1, 0.004, True, 0.04)
    lamellen(a, -0.5, 0.5, (0.5, 0.57, 0.64))


AUTO = daytona([
    oeffnung("vorn", 1.6, 2.8, 0.07, KUEHLER, 0.015), oeffnung("vorn", 1.3, 2.8, 0.04, LAMPE, 0.005, "reflektor"),
    oeffnung("vorn", 1.5, 2.8, 0.06, [(0.56, 0.3), (0.64, 0.3), (0.64, 0.2), (0.56, 0.2)], 0.012),
    oeffnung("seite", 0.6, 1.3, 0.05, [(-0.74, 0.7), (-0.42, 0.66), (-0.42, 0.58), (-0.74, 0.54)], 0.015),
    oeffnung("vorn", -2.8, -1.9, 0.01, [(0.6, 0.76), (0.89, 0.76), (0.89, 0.62), (0.6, 0.62)], 0.015, "schwarzglanz"),
    oeffnung("vorn", -2.8, -1.9, 0.08, [(-0.54, 0.7), (0.54, 0.7), (0.56, 0.44), (-0.56, 0.44)], 0.02),
    oeffnung("vorn", -2.8, -1.7, None, [(-0.6, 0.38), (0.6, 0.38), (0.64, 0.2), (-0.64, 0.2)], 0.02),
], anbauteile, FORM, {"felge": 8})
