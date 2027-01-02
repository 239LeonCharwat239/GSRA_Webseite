// Themen in Gruppen (SQL 093): eine eigene Unterhaltung zu einer einzelnen Nachricht. Die Antworten stehen nur im Thema, der
// Verlauf bleibt übersichtlich. Ein Thema benutzt denselben Verlauf und dasselbe Eingabefeld wie der Chat – es ändert nur,
// was geladen und wohin geschrieben wird. src/kanaele.ts und messenger.js benutzen window.gsraThemen. Ohne SQL 093 gibt es nichts davon.

import { ohneFormat } from "./chat-text";
import { anzahl, db, el, fenster, knopf, lage, messenger, symbol, toast, w } from "./gruppen-fenster";
import { wann } from "./chat-schreiben";

interface Stand { n: number; am: string; von: string | null }
interface Nachricht { id: string; chat_id: string; channel_id?: string | null; thema?: string | null; thema_stand?: Stand | null; sender_id: string | null; text: string | null; system_art?: string | null; anruf?: unknown; created_at: string }
interface Thema { id: string; text: string | null; von: string | null; kanal: string | null; stand: Stand }

let chatId: string | null = null, offen: Thema | null = null, liste: Thema[] = [];

/** Kennt die Datenbank Themen schon? */
const bereit = (): boolean => Boolean(messenger().alle?.().some((c: any) => "themen_seit" in c));
const moeglich = (chat: string | null) => Boolean(chat && bereit() && (messenger().istGruppe?.(chat) || messenger().istForum?.(chat)));
const aktiv = (chat: string | null): string | null => (offen && chat === chatId ? offen.id : null);
const gleich = (a: unknown, b: unknown) => String(a ?? "") === String(b ?? "");

/** Im Thema: die Ausgangsnachricht und ihre Antworten. Sonst: alles, was in keinem Thema steht */
const filter = (abfrage: any, chat: string) => { const id = aktiv(chat); return !bereit() ? abfrage : id ? abfrage.or(`thema.eq.${id},id.eq.${id}`) : abfrage.is("thema", null); };
const passt = (m: Nachricht) => { const id = aktiv(m.chat_id); return id ? gleich(m.thema, id) || gleich(m.id, id) : !m.thema; };

// ---------------------------------------------------------------------------------------------------------------------
// Gesehen? Merkt sich das Gerät: je Thema, sonst gilt der Tag, an dem es hier Themen zum ersten Mal gab
// ---------------------------------------------------------------------------------------------------------------------
const SPEICHER = "gsra.themen";
const gesehen = (() => {
  let s: { seit: string; t: Record<string, string> } = { seit: new Date().toISOString(), t: {} };
  try { const roh = JSON.parse(localStorage.getItem(SPEICHER) || "null"); if (roh?.seit && roh.t) s = roh; } catch { /* neu anfangen */ }
  return s;
})();
function merken(ids: Thema[]): void {
  for (const t of ids) { delete gesehen.t[t.id]; gesehen.t[t.id] = t.stand?.am ?? new Date().toISOString(); }
  gesehen.t = Object.fromEntries(Object.entries(gesehen.t).slice(-300));
  try { localStorage.setItem(SPEICHER, JSON.stringify(gesehen)); } catch { /* Speicher voll: dann eben nur bis zum Neuladen */ }
}
const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() || 0 : 0);
const istNeu = (id: string, s: Stand | null | undefined) => Boolean(s && s.von !== lage().userId && ms(s.am) > ms(gesehen.t[id] ?? gesehen.seit));

const kurz = (t: { text: string | null }) => (t.text && t.text !== "[Medien]" ? ohneFormat(t.text.replace(/^\[Setup\] /, "")) : "Foto oder Video");
const antworten = (n: number) => anzahl(n, "Antwort", "Antworten");

// ---------------------------------------------------------------------------------------------------------------------
// Öffnen und schließen
// ---------------------------------------------------------------------------------------------------------------------
async function zeigen(neu: Thema | null): Promise<void> {
  messenger().kanalVerlassen?.();
  offen = neu;
  if (neu) merken([neu]);
  leisteZeigen();
  await messenger().kanalGezeigt?.();
}
async function oeffnen(id: string): Promise<void> {
  const { chatId: chat } = lage();
  if (!chat || gleich(aktiv(chat), id)) return;
  const m: Nachricht | undefined = messenger().nachricht?.(id), da = liste.find((t) => gleich(t.id, id));
  if (m) return zeigen({ id, text: m.text, von: m.sender_id, kanal: m.channel_id ?? null, stand: m.thema_stand ?? { n: 0, am: m.created_at, von: null } });
  if (da) return zeigen(da);
  const { data } = await db().from("messages").select("id, text, sender_id, channel_id, thema_stand, created_at").eq("id", id).maybeSingle();
  if (chat !== lage().chatId) return;
  if (!data) return toast("Dieses Thema gibt es nicht mehr.", "info");
  return zeigen({ id, text: data.text, von: data.sender_id, kanal: data.channel_id ?? null, stand: data.thema_stand ?? { n: 0, am: data.created_at, von: null } });
}
async function schliessen(): Promise<void> {
  if (!offen) return;
  const id = offen.id;
  await zeigen(null);
  const ziel = document.getElementById(`msg-${id}`); // dort weiterlesen, wo man das Thema geöffnet hat
  if (ziel) ziel.scrollIntoView({ block: "center" });
}
/** Kanal- oder Chatwechsel: Das Thema ist damit zu, der Verlauf wird ohnehin neu geladen */
function vergessen(): void { offen = null; leisteZeigen(); }

async function laden(): Promise<void> {
  const chat = chatId;
  liste = [];
  leisteZeigen();
  if (!chat || !moeglich(chat) || !messenger().chat?.(chat)?.themen_seit) return;
  const { data } = await db().rpc("themen_liste", { _chat: chat });
  if (chat !== chatId || !Array.isArray(data)) return;
  liste = data;
  leisteZeigen();
}

/** Live: eine Nachricht, die nicht in die offene Ansicht gehört – oder der neue Stand einer Ausgangsnachricht */
function stand(m: Nachricht): void {
  if (m.chat_id !== chatId || !m.thema_stand) return;
  const t: Thema = { id: m.id, text: m.text, von: m.sender_id, kanal: m.channel_id ?? null, stand: m.thema_stand };
  liste = [t, ...liste.filter((x) => !gleich(x.id, m.id))];
  if (gleich(offen?.id, m.id)) { offen = t; if (!document.hidden) merken([t]); }
  leisteZeigen();
}

// ---------------------------------------------------------------------------------------------------------------------
// Leiste über dem Verlauf: im Thema „zurück“, sonst nur, wenn es in Themen etwas Neues gibt
// ---------------------------------------------------------------------------------------------------------------------
function leisteZeigen(): void {
  let box = document.getElementById("themenLeiste");
  if (!box) {
    const anker = document.getElementById("marktLeiste");
    if (!anker) return;
    box = el("div");
    box.id = "themenLeiste";
    anker.before(box);
  }
  const neue = offen ? [] : liste.filter((t) => istNeu(t.id, t.stand));
  box.className = `kn-pins th-leiste${offen ? " offen" : ""}`;
  box.hidden = !offen && !neue.length;
  if (box.hidden) { box.replaceChildren(); return; }
  const b = el("button", "kn-pin"), text = el("span", "kn-pin-text");
  b.type = "button";
  if (offen) {
    b.setAttribute("aria-label", "Zurück zum Chat");
    b.title = "Zurück zum Chat";
    text.append(el("strong", "", "Thema"), el("span", "notranslate", kurz(offen)));
    b.append(symbol("fa-arrow-left"), text);
    b.addEventListener("click", () => void schliessen());
  } else {
    text.append(el("strong", "", neue.length === 1 ? "Neue Antwort in einem Thema" : `Neue Antworten in ${neue.length} Themen`), el("span", "notranslate", neue.map(kurz).join(" · ")));
    b.append(symbol("fa-comments"), text);
    b.addEventListener("click", () => { if (neue.length === 1) void springen(neue[0]); else uebersicht(); });
  }
  box.replaceChildren(b);
}
async function springen(t: Thema): Promise<void> {
  if ((t.kanal ?? null) !== (lage().kanal ?? null)) await w.gsraKanaele?.wechseln(t.kanal ?? null);
  await oeffnen(t.id);
}

function uebersicht(): void {
  const { box, zu } = fenster("Themen der Gruppe", "fa-comments", "gr-breit"), feld = el("div", "kn-pinliste");
  for (const t of liste) {
    const z = el("div", "gr-rolle"), b = el("button", "kn-pinzeile");
    b.type = "button";
    if (istNeu(t.id, t.stand)) b.classList.add("th-neu");
    b.append(el("strong", "notranslate", kurz(t)), el("span", "", `${antworten(t.stand.n)} · zuletzt ${wann(t.stand.am)}`));
    if (t.kanal) b.append(el("small", "notranslate", `# ${w.gsraKanaele?.name(t.kanal) ?? ""}`));
    b.addEventListener("click", () => { zu(); void springen(t); });
    z.append(b);
    feld.append(z);
  }
  if (!liste.length) feld.append(el("p", "gr-leer", "Noch keine Themen. Im Menü einer Nachricht findest du „Im Thema antworten“."));
  box.append(feld);
  if (liste.some((t) => istNeu(t.id, t.stand))) {
    const unten = el("div", "gsra-dialog-actions");
    unten.append(knopf("Alle als gelesen markieren", "secondary", () => { merken(liste); leisteZeigen(); zu(); }));
    box.append(unten);
  }
}

/** Zeile unter einer Nachricht, zu der es ein Thema gibt (messenger.js) */
function zeile(blase: HTMLElement, m: Nachricht): void {
  if (!m.thema_stand?.n || aktiv(m.chat_id)) return;
  const b = el("button", `th-zeile${istNeu(m.id, m.thema_stand) ? " neu" : ""}`);
  b.type = "button";
  b.append(symbol("fa-comments"), el("strong", "", antworten(m.thema_stand.n)), el("small", "", wann(m.thema_stand.am)), symbol("fa-chevron-right"));
  b.addEventListener("click", (e) => {
    if (document.body.classList.contains("multi-select-active")) return;
    e.stopPropagation();
    void oeffnen(m.id);
  });
  blase.append(b);
}
/** Eintrag im Menü einer Nachricht; null = hier nicht möglich */
function menue(m: Nachricht): [string, string, () => void, boolean] | null {
  if (!moeglich(m.chat_id) || aktiv(m.chat_id) || m.thema || m.system_art || m.anruf || !m.sender_id || (!m.thema_stand?.n && !lage().canPost)) return null;
  return ["fa-comments", m.thema_stand?.n ? "Thema öffnen" : "Im Thema antworten", () => void oeffnen(m.id).then(() => document.getElementById("messageInput")?.focus()), true];
}

document.addEventListener("gsra-chat-offen", (e) => {
  const neu = (e as CustomEvent).detail?.id ?? null;
  offen = null;
  chatId = neu;
  void laden();
});
document.addEventListener("visibilitychange", () => { if (!document.hidden && offen) merken([offen]); });

w.gsraThemen = { bereit, moeglich, aktiv, filter, passt, oeffnen, schliessen, vergessen, stand, zeile, menue, uebersicht, zahl: () => liste.length };
