# Dirt Big Block Modified und 358 Modified (Nordost-Bauart)
# Radstand rund 2,74 m (eigenes Wissen): schmale Haube mit Rohrbügel, hohe breite Kabine unter einem flachen Dach, hohes Heck,
# Fahrer nahe der Mitte. Form aus den Bildern der Simulation.
from dirt import modified

MAUL = [(-0.2, 0.52), (0.2, 0.52), (0.22, 0.32), (-0.22, 0.32)]
AUTO = modified([(1.92, 0.28, 0.27, 0.56), (1.62, 0.34, 0.2, 0.68), (0.62, 0.38, 0.18, 0.9)], dach=1.47, radstand=2.74, V=(0.78, 0.345, 0.26), H=(0.76, 0.4, 0.36), kabine=-0.04, flanke=0.9, heck=-2.06, spoilerhoch=0.0, felge=14, sitz=-0.16, halb=2.12,
                dachx=0.72, deck=0.1, maul=MAUL, hinten=0.2)
