# Dirt Micro Sprint und Outlaw Micro Sprint (ohne Flügel)
# Wie der Micro Sprint mit Flügeln, nur ohne sie; dafür mit Blechdach.
from modelle.dirt_micro_sprint import FORM
from sprint import sprintwagen

AUTO = sprintwagen(1.6, (0.56, 0.25, 0.17), (0.6, 0.29, 0.27), 1.26, blech=True, blende=0.09, **FORM)
