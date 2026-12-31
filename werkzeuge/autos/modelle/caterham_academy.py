# Caterham Academy: Einsteigerfassung mit Straßenzulassung – Scheinwerfer, Frontscheibe, Stofftüren; Maße und Form in caterham.py
from caterham import anbauteile, wagen

AUTO = wagen(lambda a: anbauteile(a, True), felge=1)
