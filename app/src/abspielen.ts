// Runden zusammen abspielen (Wunsch 02.12.): Referenz und Vergleich fahren als zwei Punkte gleichzeitig über die
// Streckenkarte – zur selben Zeit seit dem Start der Runde. So sieht man, wo einer wegzieht oder aufholt. Dazu:
// Abspielen/Pause, 5 Sekunden zurück/vor, Tempo, Schieberegler; ein Klick auf eine Kurvennummer zoomt auf die Kurve
// und spielt sie ab. Gerechnet wird aus den Zeitverläufen der beiden Runden (Raster wie im Rundenvergleich).
import type { Spur } from "./analyse.ts";

/** Stelle im Raster (mit Bruchteil), an der die Runde zur Zeit t (Sekunden seit Rundenbeginn) ist */
export function stelleBeiZeit(s: Spur, t: number): number {
  const n = s.t.length - 1;
  if (n < 1 || !Number.isFinite(t) || t <= s.t[0]) return 0;
  if (t >= s.t[n]) return n;
  let lo = 0, hi = n;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (s.t[m] <= t) lo = m;
    else hi = m;
  }
  const d = s.t[hi] - s.t[lo];
  return lo + (d > 0 ? (t - s.t[lo]) / d : 0);
}

/** Zeit, zu der die Runde die Stelle i (Raster, mit Bruchteil) erreicht */
export function zeitBeiStelle(s: Spur, i: number): number {
  const n = s.t.length - 1;
  const g = Math.max(0, Math.min(n, i));
  const a = Math.floor(g), b = Math.min(n, a + 1);
  return s.t[a] + (s.t[b] - s.t[a]) * (g - a);
}

/** Abstand an der Stelle, an der die Vergleichsrunde gerade ist: positiv = Vergleich liegt zurück (Sekunden) */
export function abstandBei(ref: Spur, x: Spur, i: number): number {
  return zeitBeiStelle(x, i) - zeitBeiStelle(ref, i);
}

/** Uhr fürs Abspielen: Zeit seit Rundenbeginn, Tempo, Abspielen/Pause; meldet jedes neue Bild */
export class Abspieler {
  zeit = 0;
  tempo = 1;
  dauer = 0;
  laeuft = false;
  private bild = 0;
  private zuletzt = 0;
  private bis: number | null = null;
  private readonly melden: () => void;

  constructor(melden: () => void) {
    this.melden = melden;
  }

  /** Neue Runden: zurück auf den Start */
  neu(dauer: number) {
    this.pause();
    this.dauer = Math.max(0, dauer);
    this.zeit = 0;
    this.bis = null;
  }

  /** Abspielen (optional nur bis zur Zeit „bis“, z. B. bis zum Ende einer Kurve) */
  start(bis: number | null = null) {
    if (this.zeit >= this.dauer) this.zeit = 0;
    this.bis = bis;
    this.laeuft = true;
    this.zuletzt = performance.now();
    cancelAnimationFrame(this.bild);
    const schritt = (jetzt: number) => {
      if (!this.laeuft) return;
      this.zeit = Math.min(this.dauer, this.zeit + ((jetzt - this.zuletzt) / 1000) * this.tempo);
      this.zuletzt = jetzt;
      const ende = this.bis != null ? Math.min(this.bis, this.dauer) : this.dauer;
      if (this.zeit >= ende) {
        this.zeit = ende;
        this.laeuft = false;
      }
      this.melden();
      if (this.laeuft) this.bild = requestAnimationFrame(schritt);
    };
    this.bild = requestAnimationFrame(schritt);
    this.melden();
  }

  pause() {
    this.laeuft = false;
    cancelAnimationFrame(this.bild);
    this.melden();
  }

  umschalten() {
    if (this.laeuft) this.pause();
    else this.start();
  }

  setzen(t: number) {
    this.zeit = Math.max(0, Math.min(this.dauer, t));
    this.melden();
  }

  springen(sekunden: number) {
    this.setzen(this.zeit + sekunden);
  }
}
