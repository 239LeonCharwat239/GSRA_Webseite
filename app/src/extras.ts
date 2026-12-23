// „Kopfzeile und Extras“ im Dialog „Anzeige“ (Wunsch 23.12.: „dass du ausstellen kannst, dass der Name da rumfliegt, und die
// anderen Features“): vorbeifahrende Namen, Slogan, Erfolgs-Meldungen und ihr Klang, ruhige Anzeige ohne Bewegung. Alles liegt nur
// im Gerätespeicher dieser App. Ob der EIGENE Name bei anderen mitfährt, steht im Profil (wie im Dashboard der Webseite).
import { sb } from "./konto.ts";

export type Extras = { namen: boolean; slogan: "web" | "gross" | "aus"; erfolge: boolean; erfolgston: boolean; ruhig: boolean };
const STANDARD: Extras = { namen: true, slogan: "web", erfolge: true, erfolgston: true, ruhig: false };
const SCHLUESSEL = "gsra.extras";

export function extrasPruefen(roh: unknown): Extras {
  const o = (roh && typeof roh === "object" ? roh : {}) as Record<string, unknown>;
  const an = (k: "namen" | "erfolge" | "erfolgston" | "ruhig") => (typeof o[k] === "boolean" ? (o[k] as boolean) : STANDARD[k]);
  return { namen: an("namen"), slogan: o.slogan === "gross" || o.slogan === "aus" ? o.slogan : "web", erfolge: an("erfolge"), erfolgston: an("erfolgston"), ruhig: an("ruhig") };
}
const speicher = (): Storage | null => { try { return typeof localStorage !== "undefined" ? localStorage : null; } catch { return null; } };
let stand: Extras = (() => { try { return extrasPruefen(JSON.parse(speicher()?.getItem(SCHLUESSEL) ?? "null")); } catch { return { ...STANDARD }; } })();
const hoerer = new Set<() => void>();
export const extras = (): Extras => stand;
export const beiExtras = (f: () => void): void => { hoerer.add(f); };
const anwenden = () => {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.slogan = stand.slogan;
  document.documentElement.toggleAttribute("data-ruhig", stand.ruhig);
};
export function extrasSetzen(neu: Partial<Extras>): void {
  stand = extrasPruefen({ ...stand, ...neu });
  try { speicher()?.setItem(SCHLUESSEL, JSON.stringify(stand)); } catch { /* gilt dann bis zum Neustart */ }
  anwenden();
  for (const f of hoerer) f();
}
anwenden();

export function extrasEinrichten(o: { angemeldet: () => boolean; hinweis: (text: string, art?: "ok" | "fehler") => void }): { zeigen: () => void } {
  const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T | null;
  const haken: Array<[HTMLInputElement | null, "namen" | "erfolge" | "erfolgston" | "ruhig"]> = [[$("anzNamen"), "namen"], [$("anzErfolge"), "erfolge"], [$("anzErfolgston"), "erfolgston"], [$("anzRuhig"), "ruhig"]];
  const slogan = $<HTMLSelectElement>("anzSlogan"), meiner = $<HTMLInputElement>("anzMeinName"), meinerFeld = $("anzMeinNameFeld");
  const zeigen = () => {
    for (const [h, k] of haken) if (h) h.checked = stand[k];
    const ton = $<HTMLInputElement>("anzErfolgston");
    if (ton) ton.disabled = !stand.erfolge;
    if (slogan) slogan.value = stand.slogan;
    if (meinerFeld) meinerFeld.hidden = true;
    if (!meiner || !meinerFeld || !o.angemeldet()) return;
    void (async () => {
      const { data: s } = await sb().auth.getSession();
      if (!s.session) return;
      const { data, error } = await sb().from("profiles").select("show_in_header").eq("id", s.session.user.id).maybeSingle();
      const wert = (data as { show_in_header?: unknown } | null)?.show_in_header;
      if (error || typeof wert !== "boolean") return;
      meiner.checked = wert;
      meinerFeld.hidden = false;
    })().catch(() => undefined);
  };
  for (const [h, k] of haken) h?.addEventListener("change", () => { extrasSetzen({ [k]: h.checked }); zeigen(); });
  slogan?.addEventListener("change", () => extrasSetzen({ slogan: slogan.value as Extras["slogan"] }));
  meiner?.addEventListener("change", async () => {
    meiner.disabled = true;
    const { data: s } = await sb().auth.getSession();
    const { error } = s.session ? await sb().from("profiles").update({ show_in_header: meiner.checked }).eq("id", s.session.user.id) : { error: true };
    meiner.disabled = false;
    if (error) meiner.checked = !meiner.checked;
    o.hinweis(error ? "Das ließ sich gerade nicht speichern." : meiner.checked ? "Dein Name fährt jetzt bei allen mit (mit Pole oder Alliance)." : "Dein Name fährt nirgends mehr mit.", error ? "fehler" : "ok");
  });
  return { zeigen };
}
