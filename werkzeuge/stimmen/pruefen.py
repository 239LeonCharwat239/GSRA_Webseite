# Klingt die Stimme natürlich, und ist sie zu verstehen? (Wunsch 22.12.: „menschliche Stimmen, keine Quietscheente“)
#
# Tonhöhe: Erwachsene Frauen sprechen bei etwa 160–230 Hz, Männer bei etwa 85–145 Hz. In der ersten Runde lagen die
# überdrehten Entwürfe bei 330–350 Hz (Frauen) und 210–330 Hz (Männer) – genau die klangen nach Zeichentrick.
# Nur Python selbst, keine Zusatzpakete: So läuft der Test überall (python test_pruefen.py).
import difflib
import math
import re

ZAHLEN = {"null": "0", "eins": "1", "eine": "1", "zwei": "2", "drei": "3", "vier": "4", "sieben": "7", "dreiundzwanzig": "23"}


def woerter(t: str) -> list[str]:
    """Wörter klein und ohne Satzzeichen; Zahlwörter als Ziffern („sieben“ = „7“), sonst gälte Richtiges als Fehler"""
    return [ZAHLEN.get(w, w) for w in re.findall(r"\w+", t.lower())]


def verstanden(soll: str, ist: str) -> float:
    """Anteil der Wörter, die die Spracherkennung richtig verstanden hat"""
    a, b = woerter(soll), woerter(ist)
    treffer = sum(m.size for m in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks())
    return treffer / max(1, len(a))


def anfang_stimmt(soll: str, ist: str) -> bool:
    """Das erste Wort muss sitzen („Neue“, nicht „Eue“)"""
    return woerter(soll)[:1] == woerter(ist)[:1]


def tonhoehe(ton, rate: int) -> tuple[float, float]:
    """Grundton in Hz: Mitte und obere Grenze (95 %). (0, 0), wenn nichts Stimmhaftes zu finden ist."""
    k = max(1, round(rate / 8000))
    y = [sum(ton[i : i + k]) / k for i in range(0, len(ton) - k + 1, k)]  # auf etwa 8 kHz mitteln
    r = rate / k
    fenster, kurz, lang = int(r * 0.03), int(r / 450), int(r / 65)
    hz = []
    for a in range(0, len(y) - fenster - lang, int(r * 0.04)):
        x = y[a : a + fenster]
        e0 = sum(v * v for v in x)
        if math.sqrt(e0 / fenster) < 0.02:
            continue
        aehnlich = [0.0] * (lang + 1)
        for v in range(kurz, lang + 1):
            z = y[a + v : a + v + fenster]
            aehnlich[v] = sum(p * q for p, q in zip(x, z)) / math.sqrt(e0 * sum(q * q for q in z) + 1e-9)
        bestes = max(aehnlich)
        if bestes < 0.6:
            continue
        # erster Gipfel, der fast so gut ist wie der beste – sonst käme oft die halbe Tonhöhe heraus
        for v in range(kurz + 1, lang):
            if aehnlich[v] > 0.9 * bestes and aehnlich[v - 1] <= aehnlich[v] >= aehnlich[v + 1]:
                hz.append(r / v)
                break
    if not hz:
        return 0.0, 0.0
    hz.sort()
    return hz[len(hz) // 2], hz[int(0.95 * (len(hz) - 1))]


def natuerlich(mitte: float, bereich: list[int]) -> bool:
    return bereich[0] <= mitte <= bereich[1]


def abstand(mitte: float, bereich: list[int]) -> float:
    """Wie weit die Tonhöhe vom gewünschten Bereich weg ist (0 = passt)"""
    return max(bereich[0] - mitte, mitte - bereich[1], 0.0)
