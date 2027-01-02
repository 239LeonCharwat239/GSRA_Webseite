# Stock Car Brasil (Limousinen auf Rohrrahmen): gemeinsame Grundform für Cruze und Corolla. Eigene Maße nennt die Simulation nicht;
# Radstand 2,75 m, Länge 4,75 m und Breite 2,0 m sind aus den Bildern über den Reifen abgeschätzt. Flaches, weit nach hinten gezogenes Dach,
# breite Kotflügel, Blech mit Auspuff hinter dem Vorderrad, schwarze Räder, Flügel an zwei geschwungenen Stützen.
from tourenwagen import TEILE, auf_laenge, heckteile, oeffnung, rennteile, streifen, tourenwagen, waben

FORM = {
    "dach": [(2.24, 0.3, 0.665), (2.08, 0.34, 0.735), (1.85, 0.38, 0.8), (1.33, 0.44, 0.875), (1.0, 0.61, 0.91), (0.6, 0.605, 1.065), (0.2, 0.585, 1.215), (-0.2, 0.575, 1.276), (-0.7, 0.56, 1.262), (-1.15, 0.535, 1.18), (-1.55, 0.51, 1.085), (-1.9, 0.49, 1.03), (-2.3, 0.47, 1.018)],
    "mitte": [(2.24, 0.67), (2.08, 0.743), (1.85, 0.81), (1.33, 0.887), (1.0, 0.926), (0.6, 1.085), (0.2, 1.248), (-0.2, 1.314), (-0.7, 1.298), (-1.15, 1.208), (-1.55, 1.1), (-1.9, 1.038), (-2.3, 1.024)],
}


def brasil(gesicht, oeffnungen):
    def anbauteile(a):
        rennteile(a, {**TEILE, "splitter": (0.97, 1.78), "splitter_z": 0.06, "splitter_vor": 0.1, "splitter_hoch": 0.2, "schweller": (0.975, 0.92, -0.93, 0.065, 0.08), "stuetzen": "oben", "fluegel": (-2.02, 1.34, 0.27, 0.86, (-1.86, 1.02), 0.42)})
        gesicht(a)
        # Blech hinter dem Vorderrad mit dem Ende des Auspuffs
        for s in (1, -1):
            x = a.haut_x(0.7, 0.3) if hasattr(a, "haut_x") else 0.9
            a.platte([(0.8, 0.14), (0.66, 0.14), (0.66, 0.6), (0.8, 0.6)], "seite", x + 0.002, x + 0.012, "metall", 0.003, True)
            a.rohr([(s * (x - 0.02), 0.73, 0.27), (s * (x + 0.02), 0.73, 0.27)], 0.045, "schwarz", 20, True)
        heckteile(a, 0.63, 0.82, (0.42, 0.99, 0.72), (), 0.4, 0.3)

    return tourenwagen([
        *oeffnungen,
        oeffnung("oben", 0.6, 1.2, 0.04, [[(0.2, 1.64), (0.5, 1.56), (0.48, 1.38), (0.24, 1.42)]], 0.02),
        oeffnung("vorn", -2.7, -1.8, 0.018, [(-0.26, 0.58), (0.26, 0.58), (0.24, 0.48), (-0.24, 0.48)], 0.02, "mulde", "mulde"),
        oeffnung("vorn", -2.7, -1.7, 0.03, [(-0.74, 0.42), (0.74, 0.42), (0.8, 0.22), (-0.8, 0.22)], 0.03, "karbon"),
    ], anbauteile, FORM, {"vorn": (0.845, 1.375, 0.345, 0.29), "hinten": (0.845, -1.375, 0.345, 0.29), "halb": 2.38, "felge": 3},
        abbild={"laengs": auf_laenge(1.375, 2.33, 2.42), "breit": (0.7, 1.08), "hoch": [(-9, -8.985), (0.7, 0.715), (0.86, 0.85), (1.32, 1.32), (9, 9.0)]})


__all__ = ["brasil", "oeffnung", "streifen", "waben"]
