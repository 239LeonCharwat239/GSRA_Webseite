// Standort: reine Rechnungen ohne Seite (getestet in tests/ui/termine.test.mjs)

export interface Standort { breite?: number; laenge?: number; ungefaehr?: boolean; name?: string | null; live?: number; bis?: string }

const auf = (z: number, stellen: number) => Number(z.toFixed(stellen));
/** Genau: 5 Stellen (gut ein Meter). Ungefähr: 2 Stellen (etwa ein Kilometer) – dieselbe Regel gilt noch einmal in der Datenbank */
export const runden = (p: { breite: number; laenge: number }, ungefaehr: boolean) => ({ breite: auf(p.breite, ungefaehr ? 2 : 5), laenge: auf(p.laenge, ungefaehr ? 2 : 5) });

const gueltig = (s: Standort) => typeof s?.breite === "number" && typeof s.laenge === "number" && Math.abs(s.breite) <= 90 && Math.abs(s.laenge) <= 180;
/** Abstand in Metern, für kurze Strecken genau genug */
export const meter = (a: { breite: number; laenge: number }, b: { breite: number; laenge: number }) => Math.hypot(a.breite - b.breite, (a.laenge - b.laenge) * Math.cos((a.breite * Math.PI) / 180)) * 111_320;
/** Adresse für die Karten-App; nur aus geprüften Zahlen, nie aus fremdem Text. null = unbrauchbare Angaben */
export const kartenLink = (s: Standort, apfel: boolean): string | null => (!gueltig(s) ? null : apfel ? `https://maps.apple.com/?ll=${s.breite},${s.laenge}&q=${s.breite},${s.laenge}` : `https://www.google.com/maps/search/?api=1&query=${s.breite}%2C${s.laenge}`);

/** „50.33567° N, 6.94750° E“ – internationale Schreibweise, so lässt sie sich überall einfügen */
export function punktText(s: Standort): string {
  const n = s.ungefaehr ? 2 : 5, teil = (z: number, plus: string, minus: string) => `${Math.abs(z).toFixed(n)}° ${z < 0 ? minus : plus}`;
  return `${teil(s.breite ?? 0, "N", "S")}, ${teil(s.laenge ?? 0, "E", "W")}`;
}
