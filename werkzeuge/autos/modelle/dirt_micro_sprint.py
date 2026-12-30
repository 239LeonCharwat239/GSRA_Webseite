# Dirt Micro Sprint und Outlaw Micro Sprint (mit Flügeln)
# Radstand rund 1,6 m, Motorradmotor, kleinere Räder (eigenes Wissen; Form aus den Bildern der Simulation).
from sprint import sprintwagen

FORM = dict(lang=0.7, breit=0.29, kopf=1.16, tank=0.85, felge=14, helm=0.89)
AUTO = sprintwagen(1.6, (0.56, 0.25, 0.17), (0.6, 0.29, 0.27), 1.3, fluegel={"halb": 0.6, "tiefe": 1.2, "vorn": 0.6, "z": 1.23, "platte": (0.2, 0.26)}, nase={"halb": 0.36, "tiefe": 0.42, "z": 0.42, "hoch": 0.24}, **FORM)
