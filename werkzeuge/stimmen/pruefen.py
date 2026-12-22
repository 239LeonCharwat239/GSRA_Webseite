# Klingt die Stimme natürlich, und ist sie zu verstehen? (Wunsch 22.12.: „menschliche Stimmen, keine Quietscheente“)
#
# Tonhöhe: Erwachsene Frauen sprechen bei etwa 160–230 Hz, Männer bei etwa 85–145 Hz. In der ersten Runde lagen die
# überdrehten Entwürfe bei 330–350 Hz (Frauen) und 210–330 Hz (Männer) – genau die klangen nach Zeichentrick.
# Lebendigkeit: In der zweiten Runde gefiel bei den Frauen nur „Klar“. Gemessen hatte nur sie beides: eine bewegte
# Satzmelodie (3,8 und 4,1 Halbtöne Streuung) und zügiges Sprechen (5,9 und 7,2 Silben je Sekunde). Die übrigen klangen
# „gelähmt“ – sie waren eintönig (bis hinunter zu 1,5) oder langsam (um 5,3).
# Nur Python selbst, keine Zusatzpakete: So läuft der Test überall (python test_pruefen.py).
import difflib
import math
import re


def _zahlwoerter() -> dict[str, str]:
    """Zahlwörter 0–100 und ihre Ordnungszahlen („dreiundzwanzig“, „dreiundzwanzigste“) → Ziffern"""
    klein = "null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn".split()
    zehner = ["", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"]
    wort = {i: w for i, w in enumerate(klein)}
    for n in range(20, 100):
        e, z = n % 10, zehner[n // 10]
        wort[n] = f"{'ein' if e == 1 else klein[e]}und{z}" if e else z
    wort[100] = "einhundert"
    ordnung = {1: "erste", 3: "dritte", 7: "siebte", 8: "achte"}
    aus = {"ein": "1", "eine": "1", "hundert": "100"}
    for n, w in wort.items():
        aus[w] = str(n)
        o = ordnung.get(n) or (w + "te" if n < 20 else w + "ste")
        aus[o] = aus[o + "n"] = str(n)
    return aus


ZAHLEN = _zahlwoerter()


def woerter(t: str) -> list[str]:
    """Wörter klein und ohne Satzzeichen. Zahlen einzeln als Ziffern und ohne „Komma“: Die Erkennung schreibt
    „eins siebenundzwanzig Komma eins“ mal als „1,27,1“, mal als „127,1“ – gemeint ist immer 1-2-7-1."""
    aus = []
    for w in re.findall(r"\w+", re.sub(r"['’]", "", t.lower())):  # „geht's“ = „gehts“
        w = ZAHLEN.get(w, w)
        aus += list(w) if w.isdigit() else [] if w == "komma" else [w]
    return aus


def verstanden(soll: str, ist: str) -> float:
    """Anteil der Wörter, die die Spracherkennung richtig verstanden hat"""
    a, b = woerter(soll), woerter(ist)
    treffer = sum(m.size for m in difflib.SequenceMatcher(None, a, b, autojunk=False).get_matching_blocks())
    return treffer / max(1, len(a))


def richtig(soll: str, ist: str) -> bool:
    """Ist die Aufnahme so, wie sie sein soll? Zahlen müssen genau stimmen. Bei ganzen Sätzen darf die Spracherkennung
    einzelne Buchstaben anders schreiben („Outlab“ statt „Outlap“), der Anfang nicht."""
    a, b = "".join(woerter(soll)), "".join(woerter(ist))
    if re.sub(r"\D", "", a) != re.sub(r"\D", "", b):
        return False
    if a == b:
        return True
    # Ein Buchstabe anders („liegt“ statt „liegst“) ist ab 14 Buchstaben erlaubt – Anfang und Ende müssen trotzdem sitzen.
    # Vorher galt das erst ab 25; deshalb fehlen in stimmen-paket-1 viele „Du liegst auf Platz …“.
    genug = 0.95 if len(a) >= 25 else 0.93
    return len(a) >= 14 and a[:3] == b[:3] and a[-3:] == b[-3:] and difflib.SequenceMatcher(None, a, b, autojunk=False).ratio() >= genug


def anfang_stimmt(soll: str, ist: str) -> bool:
    """Das erste Wort muss sitzen („Neue“, nicht „Eue“)"""
    return woerter(soll)[:1] == woerter(ist)[:1]


def verlauf(ton, rate: int) -> list[float]:
    """Grundton in Hz alle 40 ms (0 = nichts Stimmhaftes)"""
    k = max(1, round(rate / 8000))
    y = [sum(ton[i : i + k]) / k for i in range(0, len(ton) - k + 1, k)]  # auf etwa 8 kHz mitteln
    r = rate / k
    fenster, kurz, lang = int(r * 0.03), int(r / 450), int(r / 65)
    hz = []
    for a in range(0, len(y) - fenster - lang, int(r * 0.04)):
        x = y[a : a + fenster]
        e0 = sum(v * v for v in x)
        hz.append(0.0)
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
                hz[-1] = r / v
                break
    return hz


def tonhoehe(ton, rate: int) -> tuple[float, float]:
    """Grundton in Hz: Mitte und obere Grenze (95 %). (0, 0), wenn nichts Stimmhaftes zu finden ist."""
    hz = sorted(h for h in verlauf(ton, rate) if h)
    return (hz[len(hz) // 2], hz[int(0.95 * (len(hz) - 1))]) if hz else (0.0, 0.0)


def melodie(ton, rate: int) -> float:
    """Wie bewegt die Satzmelodie ist: Streuung der Tonhöhe in Halbtönen (eintönig unter 3, lebendig ab 3,5)"""
    hz = sorted(h for h in verlauf(ton, rate) if h)
    if not hz:
        return 0.0
    mitte = hz[len(hz) // 2]
    ht = [12 * math.log2(h / mitte) for h in hz if 0.5 < h / mitte < 2]  # Oktavfehler zählen nicht
    schnitt = sum(ht) / len(ht)
    return math.sqrt(sum((x - schnitt) ** 2 for x in ht) / len(ht))


def pegel(ton, rate: int) -> list[float]:
    """Lautstärke alle 10 ms"""
    n = max(1, rate // 100)
    return [math.sqrt(sum(v * v for v in ton[i : i + n]) / n) for i in range(0, len(ton) - n + 1, n)]


def raender(ton: list[float], rate: int) -> list[float]:
    """Stille am Rand weg, Ende weich ausblenden, gleichmäßige Lautstärke"""
    p, n = pegel(ton, rate), max(1, rate // 100)
    if not p or max(p) < 0.01:
        raise ValueError("nur Stille")
    # Die Grenze richtet sich nach der Stimme (34 dB darunter): Leise ausklingende Laute bleiben ganz, dazu 200 ms Luft
    grenze = max(0.002, 0.02 * sorted(p)[int(0.9 * (len(p) - 1))])
    da = [i for i, v in enumerate(p) if v > grenze]
    aus = ton[max(0, da[0] - 10) * n : (da[-1] + 21) * n]
    blende = min(len(aus), 4 * n)
    for i in range(blende):
        aus[-1 - i] *= i / blende
    laut = min(0.1 / math.sqrt(sum(v * v for v in aus) / len(aus)), 0.95 / max(abs(v) for v in aus))
    return [v * laut for v in aus]


# Das große Modell hört oft auf, während der letzte Laut noch klingt – der Satz wirkt abgehackt (Rückmeldung 22.12.,
# gemessen: bei „Tief“ 5 von 6 Satzenden). Deshalb spricht es nach jedem Satz noch dieses Wort; geschnitten wird in der
# Pause davor, da ist der Satz natürlich ausgeklungen. „Ja“ hat selbst keine Lücke, an der man falsch schneiden könnte.
NACHSATZ = "Ja."


def mit_nachsatz(satz: str) -> str:
    return f"{satz if satz[-1] in '.!?:' else satz + '.'} {NACHSATZ}"


def pausen_vor_nachsatz(ton, rate: int) -> list[int]:
    """Mögliche Schnittstellen (Samples), die letzte zuerst: Pausen, nach denen nur noch ein kurzes Wort kommt.
    Ob wirklich genau der Satz übrig bleibt, prüft danach die Spracherkennung."""
    p = pegel(ton, rate)
    if not p:
        return []
    grenze = max(0.002, 0.03 * sorted(p)[int(0.9 * (len(p) - 1))])  # 30 dB unter der Sprache
    laut = [i for i, v in enumerate(p) if v > grenze]
    stellen = []
    for a, b in zip(laut, laut[1:]):
        if b - a > 8 and 5 <= laut[-1] + 1 - b <= 90:  # mindestens 80 ms Pause, danach 50–900 ms Ton
            stellen.append((a + 1 + min(25, b - a - 3)) * max(1, rate // 100))  # bis zu 250 ms ausklingen lassen
    return stellen[::-1]


def tempo(ton, rate: int, text: str) -> float:
    """Silben je Sekunde, ohne die Pausen"""
    p = pegel(ton, rate)
    grenze = 0.06 * sorted(p)[int(0.95 * (len(p) - 1))] if p else 0
    sprache = sum(v > grenze for v in p) / 100
    return len(re.findall(r"[aeiouäöüy]+", text.lower())) / sprache if sprache else 0.0

def natuerlich(mitte: float, bereich: list[int]) -> bool:
    return bereich[0] <= mitte <= bereich[1]


def abstand(mitte: float, bereich: list[int]) -> float:
    """Wie weit die Tonhöhe vom gewünschten Bereich weg ist (0 = passt)"""
    return max(bereich[0] - mitte, mitte - bereich[1], 0.0)
