# Prüfungen der Stimmen-Werkstatt, ohne Zusatzpakete: python test_pruefen.py
import json
import math
import re
import struct
import unittest
from pathlib import Path

from packen import VORLAGE, packen, vorlage
from pruefen import abstand, anfang_stimmt, endet_richtig, fassung, fassungen, melodie, mit_nachsatz, natuerlich, ohne_rand, pausen_vor_nachsatz, raender, richtig, tempo, tempo_passt, tonhoehe, verstanden, woerter

HIER = Path(__file__).resolve().parent
PLAN = json.loads((HIER / "stimmen.json").read_text(encoding="utf-8"))


def stimme(hz: float, rate: int = 24000, s: float = 1.0) -> list[float]:
    """Künstlicher Sprechton: Grundton mit Obertönen"""
    return [0.2 * sum(math.sin(2 * math.pi * hz * n * i / rate) / n for n in (1, 2, 3, 4)) for i in range(int(rate * s))]


def abschnitte(*teile: tuple[int, float]) -> list[float]:
    """Ton aus Abschnitten (Millisekunden, Lautstärke) – wie im Test der App (aufnahmen.ts)"""
    return [math.sin(i * 0.06) * laut for ms, laut in teile for i in range(ms * 24)]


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

    def test_melodie_und_tempo(self):
        # gleichbleibender Ton = eintönig; Wechsel zwischen 160 und 220 Hz = bewegt
        self.assertLess(melodie(stimme(180), 24000), 0.5)
        self.assertGreater(melodie(stimme(160) + stimme(220), 24000), 2.5)
        self.assertEqual(melodie([0.0] * 24000, 24000), 0)
        # vier Silben in einer Sekunde Ton, die Stille danach zählt nicht
        self.assertAlmostEqual(tempo(stimme(180) + [0.0] * 24000, 24000, "Eine Runde."), 4, delta=0.2)
        self.assertEqual(tempo([], 24000, "Neue Runde."), 0)
        # ein einzelnes Wort darf je Silbe länger dauern, ein ganzer Satz nicht
        self.assertTrue(tempo_passt(stimme(180, s=0.7), 24000, "feucht."))
        self.assertFalse(tempo_passt(stimme(180, s=4), 24000, "Die Runde zählt nicht."))
        self.assertFalse(tempo_passt(stimme(180, s=0.3), 24000, "Die Runde zählt nicht."))

    def test_nachsatz(self):
        self.assertEqual(mit_nachsatz("Stark!"), "Stark! Ja.")
        self.assertEqual(mit_nachsatz("Runde acht:"), "Runde acht: Ja.")
        self.assertEqual(mit_nachsatz("eins null fünf Komma drei"), "eins null fünf Komma drei. Ja.")
        still = lambda s: [0.0] * int(24000 * s)
        satz, ja = stimme(180, s=0.8) + still(0.15) + stimme(200, s=0.7), stimme(170, s=0.3)
        # Schnitt in der Pause vor dem „Ja“, höchstens 250 ms nach dem Satz; die Pause im Satz zählt nicht (danach zu viel Ton)
        self.assertEqual([round(x / 24000, 1) for x in pausen_vor_nachsatz(satz + still(0.5) + ja + still(0.2), 24000)], [1.9])
        self.assertEqual([round(x / 24000, 2) for x in pausen_vor_nachsatz(satz + still(0.12) + ja, 24000)], [1.75])
        # ohne Pause vor dem „Ja“ oder ganz ohne Nachsatz (langer letzter Teil): nichts zu schneiden
        self.assertEqual(pausen_vor_nachsatz(stimme(180, s=2) + ja, 24000), [])
        self.assertEqual(pausen_vor_nachsatz(still(1), 24000), [])
        self.assertEqual(pausen_vor_nachsatz([], 24000), [])

    def test_raender(self):
        leiser = [v * (1 - i / 12000) ** 2 for i, v in enumerate(stimme(180, s=0.5))]  # Laut, der eine halbe Sekunde ausklingt
        ton = raender([0.0] * 24000 + stimme(180) + leiser + [0.0] * 24000, 24000)
        self.assertAlmostEqual(len(ton) / 24000, 0.1 + 1.5 + 0.1, delta=0.1)  # Stille weg, das Ausklingen bleibt
        self.assertEqual(ton[-1], 0)
        self.assertLessEqual(max(map(abs, ton)), 0.951)
        # gleich laut, egal wie viel Stille dabei war (vorher zählte sie mit)
        for still in (0, 200, 1400):
            ton = raender(abschnitte((still, 0), (900, 0.05)), 24000)[-24 * 900 : -24 * 400]
            self.assertAlmostEqual(math.sqrt(sum(v * v for v in ton) / len(ton)), 0.1, delta=0.005)
        # hört der Ton mitten im Laut auf, wird er wenigstens ausgeblendet (kein Knacken)
        self.assertLess(max(map(abs, raender(stimme(180), 24000)[-24:])), 0.01)
        for leer in ([], [0.0] * 24000):
            self.assertRaises(ValueError, raender, leer, 24000)

    def test_reste_am_rand(self):
        laenge = lambda satz, *teile: len(raender(abschnitte(*teile), 24000, satz)) / 24000
        nur_satz = 0.1 + 0.9 + 0.21  # Luft, Satz, Ausklingen
        for teile in [
            [(130, 0.05), (600, 0), (900, 0.3), (400, 0)],  # Rest der Stimmprobe am Anfang
            [(100, 0), (900, 0.3), (300, 0), (120, 0.04), (100, 0)],
            [(10, 0.01), (70, 0), (170, 0.02), (230, 0), (900, 0.3), (300, 0)],
            [(100, 0), (900, 0.2), (370, 0), (210, 0.3), (200, 0)],  # ein ganzes, lautes „Ja“
        ]:
            self.assertAlmostEqual(laenge("", *teile), nur_satz, delta=0.04, msg=str(teile))
        # das gehört zum Satz
        for soll, *teile in [
            (1.77, (400, 0.2), (570, 0), (490, 0.3), (300, 0)),
            (1.92, (100, 0), (210, 0.035), (100, 0), (1300, 0.3), (300, 0)),
            (1.96, (900, 0.3), (400, 0), (350, 0.3), (300, 0)),
        ]:
            self.assertAlmostEqual(laenge("", *teile), soll, delta=0.12, msg=str(teile))
        # leiser Rest nach kurzer Pause: fällt vorn weg, aber nicht das „Sch“ in „Stark“
        kurz = [(100, 0.045), (80, 0), (900, 0.3), (300, 0)]
        self.assertAlmostEqual(laenge("Neue Bestzeit:", *kurz), nur_satz, delta=0.04)
        for satz in ("Stark gemacht.", "Sprit reicht.", ""):
            self.assertGreater(laenge(satz, *kurz), 1.28, satz)

    def test_stueck_am_rand(self):
        # Kandidaten für „stimmt der Satz auch ohne dieses Stück?“ – entschieden wird nach dem Text
        ton = abschnitte((300, 0.3), (200, 0), (900, 0.3), (200, 0), (300, 0.3))
        self.assertAlmostEqual(len(ohne_rand(ton, 24000, False)) / 24000, 1.6, delta=0.05)
        self.assertAlmostEqual(len(ohne_rand(ton, 24000, True)) / 24000, 1.6, delta=0.05)
        for ganz in (abschnitte((900, 0.3)), abschnitte((1200, 0.3), (200, 0), (1200, 0.3)), abschnitte((300, 0.3), (100, 0), (900, 0.3)), []):
            self.assertIsNone(ohne_rand(ganz, 24000, False))
            self.assertIsNone(ohne_rand(ganz, 24000, True))

    def test_im_zusammenhang(self):
        davor = "Mach einfach so weiter."
        self.assertTrue(endet_richtig(davor, "Du liegst auf Platz zehn.", "Also, die Runde war gut. Mach einfach so weiter. Du liegst auf Platz 10."))
        self.assertTrue(endet_richtig(davor, "Platz drei:", "Mach einfach so weiter Platz 3"))
        for falsch in ("Mach einfach so weiter. Ja, Platz 3.", "Mach einfach so weiter. Platz 13.", "Mach einfach so weiter. Platz 3. Ja.", "Platz 3.", ""):
            self.assertFalse(endet_richtig(davor, "Platz drei:", falsch), falsch)

    def test_richtig(self):
        for soll, ist in [
            ("Du liegst auf Platz zehn.", "Du liegst Platz 10."),
            ("etwa beim Hundertfünfziger-Schild.", "etwa beim 150er Schild"),
            ("rund einhundertzwanzig Meter vor der Kurve.", "Rund 120 m vor der Kurve."),
            ("Bremse weich lösen, acht Kilometer pro Stunde mehr mitnehmen.", "Bremse weich lösen, 8 km/h mehr mitnehmen."),
            ("Dafür gab's zwei X.", "Dafür gab’s 2x."),
            ("Dafür gab's ein X.", "Dafür gabs 1 Ex."),
            ("drei Zehntel über deiner Bestzeit.", "3/10 über deiner Bestzeit."),
            ("einer passt:", "Einer passt."),
            ("Hier ist Marco.", "Hier ist Marko."),
            ("Hier ist Hannah.", "Hier ist Hanna"),
            ("Was du in den Zweikämpfen besser machen kannst.", "Was du in den 2 Kämpfen besser machen kannst."),
            ("Die dreiundzwanzigste Runde zählt nicht.", "Die 23. Runde zählt nicht."),
            ("eins siebenundzwanzig Komma eins.", "127,1."),
            ("eins null fünf Komma drei.", "105,3"),
            ("Die dritte Runde zählt nicht.", "Die 3. Runde zählt nicht."),
            ("Du liegst auf Platz einundzwanzig.", "Du liegst auf Platz 21."),
            ("Jetzt kommt die Outlap, bring die Reifen auf Temperatur.", "Jetzt kommt die Outlab, bring die Reifen auf Temperatur."),
            ("Du liegst auf Platz vier.", "Du liegt auf Platz 4."),
            ("Ich hör dich. Alles gut, leg los.", "Ich höre dich, alles gut, leg los."),
        ]:
            self.assertTrue(richtig(soll, ist), f"{soll} | {ist} {woerter(ist)}")
        for soll, ist in [
            ("eins null fünf Komma drei.", "eins fünf, drei."),
            ("Du liegst auf Platz einundzwanzig, das ist gut so.", "Du liegst auf Platz 22, das ist gut so."),
            ("Neue Bestzeit.", "Eue Bestzeit."),
            ("Jetzt kommt die Outlap, bring die Reifen auf Temperatur.", "Jetzt kommt die Outlap."),
            ("Stark!", ""),
            ("Du liegst auf Platz vier.", "Du liegst auf Platz 5."),
            ("Tanken und Reifen.", "Tanken und Reife."),
            ("Box, diese Runde.", "Box, die Runde."),
            ("Letzte Runde.", "Letzte Rund."),
            ("Kurve vier:", "Kurve 4, ja."),
            ("zwei passen:", "3 passen."),
            ("zu früh.", "zu spät."),
            ("rund dreißig Meter vor der Kurve.", "Rund 30 vor der Kurve."),
        ]:
            self.assertFalse(richtig(soll, ist), f"{soll} | {ist}")

    def test_auswahl_und_paket(self):
        wahl = json.loads((HIER / "gewaehlt.json").read_text(encoding="utf-8"))
        ablauf = (HIER.parents[1] / ".github/workflows/stimmen-paket.yml").read_text(encoding="utf-8")
        teile = re.search(r"teil: \[([\d, ]+)\]", ablauf).group(1).split(",")
        self.assertIn(f"${{{{ matrix.teil }}}} {len(teile)} werkzeuge/stimmen/ansagen.json ansagen vorrat", ablauf, "Anzahl der Teile, frühere Aufnahmen")
        for zeile in re.findall(r"stimme: \[([^\]]+)\]", ablauf):
            self.assertEqual([x.strip() for x in zeile.split(",")], list(wahl), "Ablauf und Auswahl müssen dieselben Stimmen nennen")
        for name in wahl:
            self.assertRegex(name, r"^[mw]-[a-z]+-\d$")
            self.assertTrue(4 <= len(vorlage(HIER / "gewaehlt" / f"{name}.wav")) / 48000 <= 16, name)
        liste = json.loads((HIER / "ansagen.json").read_text(encoding="utf-8"))
        self.assertEqual(len({e["k"] for e in liste}), len(liste), "jeder Schlüssel nur einmal")
        self.assertFalse(any(re.search(r"\d|[:,]\.", e["t"]) for e in liste), "Zahlen in Worten, keine doppelten Satzzeichen")
        # so liest es die App (stimmpaket.rs)
        p = packen("w-test-1", "Test", {VORLAGE: b"abcd", "neue bestzeit": b"OggS1"})
        n = struct.unpack("<I", p[4:8])[0]
        kopf = json.loads(p[8 : 8 + n])
        a, l = kopf["saetze"]["neue bestzeit"]
        self.assertEqual((p[:4], p[8 + n :][a : a + l]), (b"GSRA", b"OggS1"))

    def test_hundertstel_zusammengeschrieben(self):
        for ist in ("Zweihundertstel besser.", "200stel besser.", "2 Hundertstel besser", "2/100 besser."):
            self.assertTrue(richtig("zwei Hundertstel besser.", ist), ist)
        self.assertTrue(richtig("drei Zehntel langsamer.", "Dreizehntel langsamer."))
        for ist in ("Dreihundertstel besser.", "200 besser.", "20 Hundertstel besser."):
            self.assertFalse(richtig("zwei Hundertstel besser.", ist), ist)

    def test_andere_fassungen(self):
        satz = "In der Kurvenmitte fehlen dir vier Kilometer pro Stunde, lös die Bremse weicher."
        self.assertEqual([fassung(satz, v) for v in (1, 2)], [satz, satz])
        self.assertEqual(fassung(satz, 3), "Mitten in der Kurve bist du vier Kilometer pro Stunde langsamer, lös die Bremse weicher.")
        self.assertEqual(fassung(satz, 4), "In der Mitte der Kurve fehlen vier Kilometer pro Stunde, lös die Bremse weicher.")
        self.assertEqual(fassung("zwei zwanzig Komma eins", 3), "zwei Minuten zwanzig Komma eins")
        self.assertEqual(fassung("eins zehn Komma vier", 5), "eine Minute zehn Komma vier")
        self.assertTrue(richtig("zwei Minuten zwanzig Komma eins", "2 Minuten 20,1"))
        self.assertFalse(richtig("zwei Minuten zwanzig Komma eins", "22,1"))
        self.assertEqual(fassungen("eins null fünf Komma zwei"), ["eins null fünf Komma zwei"])
        # Jede Fassung nennt dieselben Zahlen wie der Satz – sonst sagte der Renningenieur etwas Falsches
        for e in json.loads((HIER / "ansagen.json").read_text(encoding="utf-8")):
            zahlen = [re.sub(r"\D", "", "".join(woerter(f))) for f in fassungen(e["t"])]
            self.assertEqual(len(set(zahlen)), 1, e["t"])

    def test_plan(self):
        self.assertGreaterEqual(PLAN["versuche"], PLAN["behalten"])
        self.assertGreater(sum(n.startswith("w-") for n in PLAN["stimmen"]), 4, "vor allem Frauenstimmen gewünscht")
        for name, s in PLAN["stimmen"].items():
            self.assertRegex(name, r"^[mw]-[a-z]+$")
            self.assertEqual(sorted(s), ["beschreibung", "hz", "text", "titel"])
            self.assertTrue(80 <= len(s["text"]) <= 170, name)
        ablauf = (HIER.parents[1] / ".github/workflows/stimmen.yml").read_text(encoding="utf-8")
        liste = re.search(r"stimme: \[([^\]]+)\]", ablauf)
        self.assertEqual([x.strip() for x in liste.group(1).split(",")], list(PLAN["stimmen"]), "Ablauf und Plan müssen dieselben Stimmen nennen")


if __name__ == "__main__":
    unittest.main()
