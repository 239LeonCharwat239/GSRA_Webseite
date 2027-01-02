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
    """Zahlwörter 0–999 und die Ordnungszahlen bis 100 („dreiundzwanzig“, „dreiundzwanzigste“) → Ziffern"""
    klein = "null eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf dreizehn vierzehn fünfzehn sechzehn siebzehn achtzehn neunzehn".split()
    zehner = ["", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"]
    wort = {i: w for i, w in enumerate(klein)}
    for n in range(20, 100):
        e, z = n % 10, zehner[n // 10]
        wort[n] = f"{'ein' if e == 1 else klein[e]}und{z}" if e else z
    wort[100] = "einhundert"
    ordnung = {1: "erste", 3: "dritte", 7: "siebte", 8: "achte"}
    aus = {"ein": "1", "eine": "1"}
    for n, w in wort.items():
        aus[w] = str(n)
        o = ordnung.get(n) or (w + "te" if n < 20 else w + "ste")
        aus[o] = aus[o + "n"] = str(n)
    for n in range(100, 1000):
        h, rest = n // 100, wort[n % 100] if n % 100 else ""
        for vorn in ("ein", "") if h == 1 else (klein[h],):
            aus[f"{vorn}hundert{rest}"] = str(n)
    return aus


ZAHLEN = _zahlwoerter()


# So schreibt die Erkennung manches ab: Einheiten kurz, Brüche mit Ziffern, „Zweikämpfen“ als „2 Kämpfen“
KURZ = [
    (r"['’]", ""),  # „geht's“ = „gehts“
    (r"\bkm\s?/?\s?h\b", " kilometer pro stunde "),
    (r"(?<=\d)\s?(m|sek|s)\b", lambda t: " meter" if t[1] == "m" else " sekunden"),
    (r"(?<=\d)/10\b|\b10tel\b", " zehntel"),
    (r"(?<=\d)/100\b|\b100stel\b", " hundertstel"),
    (r"\bzwei(?=k[aä]mpf)", "zwei "),
    # zusammengeschrieben: „zweihundertstel“, „200stel“ – gesprochen ist es „zwei Hundertstel“ (Fund 02.01.: fehlte in 6 von 7 Stimmen)
    (r"\b(ein|eine|zwei|drei|vier|fünf|sechs|sieben|acht|neun)(?=(?:hundertstel|zehntel)\b)", r"\1 "),
    (r"\b([1-9])00stel\b", r"\1 hundertstel"),
    (r"\b(ex|iks|icks)\b", "x"),
    (r"\bauf (?=platz\b)", ""),  # das kurze „auf“ lässt sie oft weg, obwohl es zu hören ist
]


def woerter(t: str) -> list[str]:
    """Wörter klein und ohne Satzzeichen. Zahlen einzeln als Ziffern und ohne „Komma“: Die Erkennung schreibt
    „eins siebenundzwanzig Komma eins“ mal als „1,27,1“, mal als „127,1“ – gemeint ist immer 1-2-7-1."""
    t = t.lower()
    for muster, ersatz in KURZ:
        t = re.sub(muster, ersatz, t)
    aus = []
    for w in re.findall(r"\w+", t):
        er = "er" if w.endswith("er") and (w[:-2].isdigit() or w[:-2] in ZAHLEN) else ""  # „Hunderter“ = „100er“
        w = w.removesuffix(er)
        w = ZAHLEN.get(w, w)
        aus += [*w, er] if er else list(w) if w.isdigit() else [] if w == "komma" else [w]
    return aus


# Gleich klingende Schreibweisen: Die Erkennung schreibt „Marko“ statt „Marco“ – gesprochen ist es dasselbe
GLEICH = [(r"ß", "ss"), (r"ph", "f"), (r"th", "t"), (r"ck|c(?!h)", "k"), (r"[ae][iy]", "ai"), (r"y", "i"), (r"ie", "i"), (r"(?<=[aeiouäöü])h(?![aeiouäöü])", ""), (r"([^\W\d])\1+", r"\1")]


def klang(t: str) -> str:
    """Text so, wie er klingt: ohne Lücken, gleiche Laute gleich geschrieben"""
    t = "".join(woerter(t))
    for muster, ersatz in GLEICH:
        t = re.sub(muster, ersatz, t)
    return t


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
    if a == b or klang(soll) == klang(ist):
        return True
    # Ein Buchstabe anders („liegt“ statt „liegst“) ist ab 14 Buchstaben erlaubt – Anfang und Ende müssen trotzdem sitzen.
    # Vorher galt das erst ab 25; deshalb fehlen in stimmen-paket-1 viele „Du liegst auf Platz …“.
    genug = 0.95 if len(a) >= 25 else 0.93
    return len(a) >= 14 and a[:3] == b[:3] and a[-3:] == b[-3:] and difflib.SequenceMatcher(None, a, b, autojunk=False).ratio() >= genug


def endet_richtig(davor: str, satz: str, ist: str) -> bool:
    """Wie „richtig“, nur hat die Erkennung die Aufnahme direkt hinter der Stimmprobe gehört (davor = deren Text): Das
    Mitgeschriebene muss mit dem letzten Wort der Probe und genau diesem Satz enden. Im Zusammenhang versteht sie kurze
    Stücke sicherer – für sich allein wurde „Du liegst auf Platz zehn“ in keiner einzigen Stimme anerkannt."""
    return klang(ist).endswith(klang(f"{davor.split()[-1]} {satz}"))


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


LAUT, SPITZE = 0.1, 0.95  # Mittel der Sprache und höchste Spitze: alle Ansagen gleich laut
VORLAUF, NACHLAUF = 10, 21  # Luft vor und nach der Sprache in 10 ms


def _inseln(p: list[float]) -> list[list]:
    """Stellen mit Ton [Anfang, Ende, lauteste Stelle] in 10 ms: bis 34 dB unter der lautesten, Lücken bis 50 ms gehören dazu"""
    grenze, aus = max(0.0015, 0.02 * max(p, default=0)), []
    for i, v in enumerate(p):
        if v <= grenze:
            continue
        if aus and i - aus[-1][1] <= 5:
            aus[-1][1:] = [i + 1, max(aus[-1][2], v)]
        else:
            aus.append([i, i + 1, v])
    return aus


def raender(ton: list[float], rate: int, satz: str = "") -> list[float]:
    """Stille und fremde Laute am Rand weg, Ende weich ausblenden, gleichmäßige Lautstärke. Gleiche Regeln wie „putzen“ in
    app/src/aufnahmen.ts (Fund 24.12.: Bei „Klar 2“ begann fast jede Aufnahme mit dem letzten Laut der Stimmprobe; hintereinander
    klang das wie ein abgehacktes „Ja“). Weg kommen nur kurze Laute, die eine deutliche Pause vom Satz trennt."""
    p, n = pegel(ton, rate), max(1, rate // 100)
    hoch = max(p, default=0)
    if hoch < 0.01:
        raise ValueError("nur Stille")
    inseln = _inseln(p)
    # vor „St“ und „Sp“ macht der Mund mitten im Laut selbst eine Pause („Sch-tark“)
    leise = 0.178 * hoch if satz and not re.match("s[tp]", satz, re.IGNORECASE) else 0

    def fremd(teil: list[list], pause: int, hinten: bool) -> bool:
        lang, laut = teil[-1][1] - teil[0][0], max(x[2] for x in teil)
        return (
            (lang <= 26 and (pause >= 20 if laut < 0.32 * hoch else hinten and pause >= 30))
            or (laut < 0.05 * hoch and pause >= 12)
            or (not hinten and lang <= 30 and laut < leise and pause >= 6)
        )

    a, b = 0, len(inseln)
    for i in range(1, b):
        if fremd(inseln[a:i], inseln[i][0] - inseln[i - 1][1], False):
            a = i
    for i in range(b - 1, a, -1):
        if fremd(inseln[i:b], inseln[i][0] - inseln[i - 1][1], True):
            b = i
    ab = max(inseln[a - 1][1] + 1 if a else 0, inseln[a][0] - VORLAUF)
    bis = min(inseln[b][0] - 1 if b < len(inseln) else len(p) + 1, inseln[b - 1][1] + NACHLAUF)
    aus = list(ton[ab * n : bis * n])
    for i in range(min(len(aus), n)):
        aus[i] *= i / n
    blende = min(len(aus), 4 * n)
    for i in range(blende):
        aus[-1 - i] *= i / blende
    # gleich laut: Mittel nur über die Sprache, Pausen zählen nicht
    sprache = [v * v for v in p[ab:bis] if v > 0.05 * hoch]
    laut = min(LAUT / math.sqrt(sum(sprache) / len(sprache)), SPITZE / max(abs(v) for v in aus))
    return [v * laut for v in aus]


def ohne_rand(ton: list[float], rate: int, hinten: bool) -> list[float] | None:
    """Ton ohne das kurze erste bzw. letzte Stück (bis 0,9 s), das eine Pause ab 150 ms abtrennt; None = da ist keins.
    Stimmt der Satz auch ohne das Stück (Spracherkennung), gehörte es nicht dazu – egal, wie laut es ist."""
    n, inseln = max(1, rate // 100), _inseln(pegel(ton, rate))
    paare = list(zip(inseln, inseln[1:]))
    for x, y in reversed(paare) if hinten else paare:
        if (inseln[-1][1] - y[0] if hinten else x[1] - inseln[0][0]) > 90:
            return None
        if y[0] - x[1] >= 15:
            return ton[: (y[0] - 1) * n] if hinten else ton[(x[1] + 1) * n :]
    return None


# Das große Modell hört oft auf, während der letzte Laut noch klingt – der Satz wirkt abgehackt (Rückmeldung 22.12.,
# gemessen: bei „Tief“ 5 von 6 Satzenden). Deshalb spricht es nach jedem Satz noch dieses Wort; geschnitten wird in der
# Pause davor, da ist der Satz natürlich ausgeklungen. „Ja“ hat selbst keine Lücke, an der man falsch schneiden könnte.
NACHSATZ = "Ja."


# Sätze, die bei der Aufnahme auffällig oft scheitern (Auswertung Paket 3, 02.01.), und wie man dasselbe anders sagt
ANDERS = [
    (r"^In der Kurvenmitte fehlen dir (.+? Kilometer pro Stunde)(?=[,:])", [r"Mitten in der Kurve bist du \1 langsamer", r"In der Mitte der Kurve fehlen \1"]),
    (r"^Bremse weich lösen, (.+ Kilometer pro Stunde) mehr mitnehmen\.$", [r"Lös die Bremse weicher und nimm \1 mehr mit."]),
    # „zwei zwanzig“ klingt wie „zweiundzwanzig“
    (r"^eins (?=\S+ Komma \S+$)", ["eine Minute "]),
    (r"^(zwei|drei) (?=\S+ Komma \S+$)", [r"\1 Minuten "]),
]


def fassungen(satz: str) -> list[str]:
    """Der Satz und gleichbedeutende Fassungen. Gesucht wird die Aufnahme in der App immer unter dem ursprünglichen Satz"""
    for muster, andere in ANDERS:
        if re.search(muster, satz):
            return [satz, *(re.sub(muster, a, satz) for a in andere)]
    return [satz]


def fassung(satz: str, versuch: int) -> str:
    """Zweimal wie geschrieben, danach abwechselnd die anderen Fassungen"""
    andere = fassungen(satz)[1:]
    return satz if versuch < 3 or not andere else andere[(versuch - 3) % len(andere)]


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


def silben(text: str) -> int:
    return len(re.findall(r"[aeiouäöüy]+", text.lower()))


def tempo(ton, rate: int, text: str) -> float:
    """Silben je Sekunde, ohne die Pausen"""
    p = pegel(ton, rate)
    grenze = 0.06 * sorted(p)[int(0.95 * (len(p) - 1))] if p else 0
    sprache = sum(v > grenze for v in p) / 100
    return silben(text) / sprache if sprache else 0.0


def tempo_passt(ton, rate: int, text: str) -> bool:
    """Zu langsam oder zu schnell = Aussetzer oder verschluckte Silben. Ein einzelnes Wort („feucht“) dauert je Silbe länger"""
    return (2 if silben(text) > 3 else 1) <= tempo(ton, rate, text) <= 11


def natuerlich(mitte: float, bereich: list[int]) -> bool:
    return bereich[0] <= mitte <= bereich[1]


def abstand(mitte: float, bereich: list[int]) -> float:
    """Wie weit die Tonhöhe vom gewünschten Bereich weg ist (0 = passt)"""
    return max(bereich[0] - mitte, mitte - bereich[1], 0.0)
