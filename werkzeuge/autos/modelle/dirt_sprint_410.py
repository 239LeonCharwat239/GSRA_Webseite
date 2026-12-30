# Dirt Sprint Car 410 (mit Flügeln; dieselbe Bauart fahren die Klassen 360 und 305)
# Radstand rund 2,21 m (84 bis 90 Zoll), Spur und Räder nach den üblichen Klassenmaßen aus eigenem Wissen: Hinterräder rund
# 84 cm hoch und 40 cm breit, großer Flügel 5 × 5 Fuß, vorn 2 × 3 Fuß. Form aus den Bildern der Simulation.
from sprint import sprintwagen

AUTO = sprintwagen(2.21, (0.72, 0.335, 0.22), (0.78, 0.42, 0.4), 1.82, fluegel={"z": 1.36, "platte": (0.26, 0.34)}, nase={"z": 0.42})
