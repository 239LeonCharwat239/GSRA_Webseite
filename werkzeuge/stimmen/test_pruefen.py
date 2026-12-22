# Prüfungen der Stimmen-Werkstatt, ohne Zusatzpakete: python test_pruefen.py
import json
import math
import re
import unittest
from pathlib import Path

from pruefen import abstand, anfang_stimmt, natuerlich, tonhoehe, verstanden

PLAN = json.loads((Path(__file__).resolve().parent / "stimmen.json").read_text(encoding="utf-8"))


def stimme(hz: float, rate: int = 24000, s: float = 1.0) -> list[float]:
    """Künstlicher Sprechton: Grundton mit Obertönen"""
    return [0.2 * sum(math.sin(2 * math.pi * hz * n * i / rate) / n for n in (1, 2, 3, 4)) for i in range(int(rate * s))]


class Pruefen(unittest.TestCase):
    def test_tonhoehe(self):
        for hz in (90, 120, 180, 220, 340):
            mitte, hoch = tonhoehe(stimme(hz), 24000)
            self.assertLess(abs(mitte / hz - 1), 0.06, f"{hz} Hz, gemessen {mitte:.0f}")
            self.assertGreaterEqual(hoch, mitte)
        self.assertEqual(tonhoehe([0.0] * 24000, 24000), (0.0, 0.0))
        self.assertEqual(tonhoehe([], 24000), (0.0, 0.0))

    def test_quietscheente_faellt_durch(self):
        for name, s in PLAN["stimmen"].items():
            self.assertFalse(natuerlich(340, s["hz"]), name)
            self.assertTrue(natuerlich(110 if name.startswith("m-") else 185, s["hz"]), name)
        self.assertEqual(abstand(185, [160, 225]), 0)
        self.assertEqual(abstand(340, [160, 225]), 115)

    def test_verstanden(self):
        self.assertEqual(verstanden("Noch sieben Runden, Box in Runde dreiundzwanzig.", "Noch 7 Runden, Box in Runde 23."), 1)
        self.assertLess(verstanden("Neue schnellste Runde im Feld!", "Eue schnellste Runde im Feld."), 1)
        self.assertTrue(anfang_stimmt("Neue Runde.", "neue Runde"))
        self.assertFalse(anfang_stimmt("Neue Runde.", "Eue Runde"))
        self.assertFalse(anfang_stimmt("Neue Runde.", ""))

    def test_plan(self):
        self.assertGreaterEqual(PLAN["versuche"], PLAN["behalten"])
        self.assertGreater(sum(n.startswith("w-") for n in PLAN["stimmen"]), 4, "vor allem Frauenstimmen gewünscht")
        for name, s in PLAN["stimmen"].items():
            self.assertRegex(name, r"^[mw]-[a-z]+$")
            self.assertEqual(sorted(s), ["beschreibung", "hz", "text", "titel"])
            self.assertTrue(80 <= len(s["text"]) <= 170, name)
        ablauf = (Path(__file__).resolve().parents[2] / ".github/workflows/stimmen.yml").read_text(encoding="utf-8")
        liste = re.search(r"stimme: \[([^\]]+)\]", ablauf)
        self.assertEqual([x.strip() for x in liste.group(1).split(",")], list(PLAN["stimmen"]), "Ablauf und Plan müssen dieselben Stimmen nennen")


if __name__ == "__main__":
    unittest.main()
