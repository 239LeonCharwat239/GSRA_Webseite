# Porsche 911 Cup (992.2, ab 2026)
# Maße wie die 992.1; aus Fotos: Schlitze oben im vorderen Kotflügel, Luftleiter hinter dem Vorderrad, dunkle Schürze mit
# größeren seitlichen Einlässen.
from bausteine import oeffnung, serie
from formen import lamellen
from modelle.porsche_992_cup import ABBILD, BASIS, MASSE, NUESTERN
from originale import porsche_992_gt3r


def anbauteile(a):
    porsche_992_gt3r(a, True)
    lamellen(a, 0.09, 0.3, 1.83, 1.67, 3, 0.022)
    # Luftleiter hinter dem Vorderrad
    a.platte([(1.0, 0.1), (0.9, 0.1), (0.93, 0.42), (0.985, 0.5)], "seite", 0.975, 0.985, "karbon", 0.0, True)


AUTO = serie(BASIS, (0, 4, 5, 6, 7), [
    NUESTERN,
    oeffnung("oben", 0.6, 1.2, 0.028, [[(0.775, y), (0.93, y - 0.015), (0.93, y - 0.045), (0.775, y - 0.03)] for y in (1.4, 1.33, 1.26, 1.19, 1.12)], 0.007),
    oeffnung("vorn", 1.5, 2.6, 0.035, [(0.87, 0.36), (0.965, 0.34), (0.97, 0.2), (0.9, 0.2)], 0.02),
], ABBILD, {**MASSE, "felge": 5}, anbauteile=anbauteile, luke=BASIS["luke"])
