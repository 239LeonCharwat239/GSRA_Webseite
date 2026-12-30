# FIA Cross Car
# Rohrrahmen-Einsitzer mit Motorradmotor im Heck, Radstand rund 2,0 m, Breite rund 1,6 m (eigenes Wissen): spitze flache Nase,
# Käfig mit Dach und kleinem Flügel, lange Dreieckslenker, Schmutzfänger. Form aus den Bildern der Simulation.
from sprint import sprintwagen


def anbauteile(a):
    # kleiner Dachflügel hinten auf dem Käfig, Motor mit Auspuff im Heck
    z = 1.3
    a.fluegel(0.34, -0.3, z + 0.07, 0.24, -0.35, "lack")
    a.platte([(-0.22, z + 0.0), (-0.24, z + 0.24), (-0.62, z + 0.3), (-0.62, z + 0.08)], "seite", 0.34, 0.348, "lack", 0.002, True)
    for y in (-0.38, -0.5):
        a.rohr([(0.25, -0.36, z - 0.03), (0.27, y, z + 0.09)], 0.01, "schwarz", 8, True)
    a.rohr([(0.12, -0.75, 0.5), (0.2, -1.0, 0.56), (0.2, -1.22, 0.6)], 0.05, "metall", 16)
    a.rohr([(0.2, -1.2, 0.596), (0.2, -1.224, 0.6)], 0.042, "schwarz", 16)
    # Seitenkasten mit Kühlluft, kleine Leuchte
    a.kasten(0.3, 0.46, -0.36, 0.5, 0.0, 0.2, "lack", 0.03, True)
    y = a.haut_y(0.0, 0.46, -1) or -1.0
    a.kasten(-0.05, 0.05, y - 0.02, y + 0.01, 0.42, 0.49, "rot", 0.004)


AUTO = sprintwagen(2.0, (0.68, 0.275, 0.18), (0.68, 0.285, 0.22), 1.58, lang=0.85, breit=0.3, kopf=1.2, tank=0.8, felge=4, helm=0.92, blech=True, blende=0.06, zylinder=0, spitz=0.3, mehr=anbauteile)
