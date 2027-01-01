// Direkte Verbindungen eines Anrufs (Ton, Kamera, Bildschirm): jedes Gerät ist mit jedem anderen verbunden.
//  * Alles ist verschlüsselt und läuft an unseren Servern vorbei; nur der Verbindungsaufbau geht über die Datenbank.
//  * Je Paar baut genau ein Gerät auf (das mit der kleineren Nummer) – so gibt es keine doppelten Angebote.
//  * Vier feste Leitungen von Anfang an: Ton, Kamera, Bildschirm, Ton des Bildschirms. An- und Ausschalten tauscht nur den
//    Inhalt der Leitung, die Verbindung bleibt dieselbe und nichts ruckelt.
//  * Dazu ein Datenkanal für Kleinigkeiten (Reaktionen, Hand heben …, src/anruf-daten.ts). Ein Gerät mit einer älteren Fassung
//    der Seite kennt ihn und den Bildschirm-Ton nicht: Dann fehlt nur das, der Anruf läuft.
//  * Jedes Bild geht nur so groß hinaus, wie die andere Seite es gerade zeigt (wunsch, src/anruf-bild.ts). Verdeckt sie es, wird
//    nichts gesendet. Sprechpausen kosten ebenfalls nichts.
//  * Lässt ein Netz keine direkte Verbindung zu, geht es über den Vermittler („Umweg“). Das kostet Geld: Dort senden wir
//    sparsamer, zählen mit (messen) und können das Bild weglassen (umwegBild), während direkte Verbindungen alles behalten.
// Oberfläche und Datenbank kennt dieses Modul nicht (src/anruf.ts).

import type { Messwert } from "./anruf-daten";
import { pausenSparen, sendung } from "./anruf-bild";

export type Leitung = "ton" | "kamera" | "schirm" | "schirmton";
export type Lage = "verbindet" | "verbunden" | "gestoert";
export interface Partner { id: string; sitzung: string }
/** Was die Geräte austauschen: Angebot/Antwort, gesammelte Wege, Bitte um neuen Aufbau */
export interface Signal { angebot?: string; antwort?: string; wege?: RTCIceCandidateInit[]; neu?: true; /** „Von mir kommt gerade kein Bild zu dir“ */ ohneBild?: boolean }
export interface Guete { ton: number; kamera: number; schirm: number; bilderKamera: number; bilderSchirm: number; /** Höchstens so viel über den Vermittler */ umweg?: { kamera: number; schirm: number } }

interface Paar {
  partner: Partner; pc: RTCPeerConnection; baue: boolean; sender: Partial<Record<Leitung, RTCRtpSender>>; stroeme: Partial<Record<Leitung, MediaStream>>;
  wege: RTCIceCandidateInit[]; wegUhr: number; frueh: RTCIceCandidateInit[]; versuche: number; stoerUhr: number; lage: Lage; kette: Promise<void>;
  umweg: boolean; gezaehlt: Map<string, number>; ohneBild: boolean; ohneGesagt: boolean;
  kanal: RTCDataChannel | null; stand: { da: number; weg: number }; will: { kamera: number; schirm: number };
}
export interface Optionen {
  ich: string;
  eis: RTCConfiguration;
  senden: (an: Partner, signal: Signal) => Promise<void>;
  aufStrom: (id: string, leitung: Leitung, strom: MediaStream) => void;
  aufLage: (id: string, lage: Lage) => void;
  /** Der Datenkanal zu dieser Person ist offen */
  aufKanal?: (id: string) => void;
  /** Rohe Daten dieser Person, noch ungeprüft */
  aufDaten?: (id: string, roh: unknown) => void;
}

const LEITUNGEN: Leitung[] = ["ton", "kamera", "schirm", "schirmton"], SCHIRMTON_BIT = 96_000;
const istBild = (l: Leitung): l is "kamera" | "schirm" => l === "kamera" || l === "schirm";
const WEGE_SAMMELN_MS = 250, GEDULD_MS = 12_000, VERSUCHE = 4, WEG_ANSEHEN_MS = 1200;

export function verbindungen(o: Optionen) {
  const paare = new Map<string, Paar>(), spuren: Partial<Record<Leitung, MediaStreamTrack | null>> = {};
  let guete: Guete = { ton: 40_000, kamera: 500_000, schirm: 1_200_000, bilderKamera: 24, bilderSchirm: 15 }, zu = false, eis = o.eis, umwegBild = true;

  let liegen = 0; // gezählt, aber noch nicht abgeholt (messen)
  const lageSetzen = (p: Paar, lage: Lage) => { if (p.lage !== lage) { p.lage = lage; o.aufLage(p.partner.id, lage); } };
  /** Schritte eines Paares nacheinander – Signale können sich überholen */
  const danach = (p: Paar, tun: () => Promise<void>) => { p.kette = p.kette.then(async () => { if (paare.get(p.partner.id) === p) await tun(); }).catch((e) => { console.warn("Anruf:", e); }); return p.kette; };

  async function spurSetzen(p: Paar, l: Leitung): Promise<void> {
    const s = p.sender[l];
    if (!s) return;
    const spur = l !== "ton" && p.umweg && !umwegBild ? null : spuren[l] ?? null;
    if (s.track !== spur) await s.replaceTrack(spur);
    const w = s.getParameters();
    if (!w.encodings?.length) return;
    // Bild kostet jedes weitere Gerät noch einmal Leitung: mit mehr Teilnehmern je Verbindung weniger
    const teiler = istBild(l) ? Math.max(1, paare.size * 0.6) : 1, viel = l === "schirmton" ? SCHIRMTON_BIT : guete[l];
    const erlaubt = Math.round((istBild(l) && p.umweg && guete.umweg ? Math.min(viel, guete.umweg[l]) : viel) / teiler);
    if (istBild(l)) {
      const s = sendung(spur?.getSettings?.().height ?? 0, p.will[l], erlaubt, l === "schirm");
      Object.assign(w.encodings[0], { active: s.aktiv, scaleResolutionDownBy: s.teilen, maxBitrate: s.bit, maxFramerate: l === "kamera" ? guete.bilderKamera : guete.bilderSchirm });
    } else w.encodings[0].maxBitrate = erlaubt;
    await s.setParameters(w).catch(() => {}); // manche Browser erlauben das erst nach dem Verbinden
  }
  const alleSpuren = async (p: Paar) => { for (const l of LEITUNGEN) await spurSetzen(p, l); };
  /** Die andere Seite soll statt eines stehenden Bildes das Gesicht zeigen, wenn von hier kein Bild kommt */
  async function bildAnsagen(p: Paar): Promise<void> {
    const ohne = p.umweg && !umwegBild;
    if (ohne === p.ohneGesagt) return;
    p.ohneGesagt = ohne;
    await o.senden(p.partner, { ohneBild: ohne });
  }

  /** Läuft dieses Paar über den Vermittler? Und wie viele Bytes haben wir seit dem letzten Mal dorthin gesendet? */
  async function wegAnsehen(p: Paar): Promise<number> {
    const berichte = new Map<string, any>();
    (await p.pc.getStats()).forEach((r: any) => berichte.set(r.id, r));
    const gewaehlt = [...berichte.values()].find((r) => r.type === "transport" && r.selectedCandidatePairId)?.selectedCandidatePairId;
    let bytes = 0, umweg = p.umweg, sicher = false;
    for (const r of berichte.values()) {
      if (r.type !== "candidate-pair") continue;
      const fremd = [r.localCandidateId, r.remoteCandidateId].some((id) => berichte.get(id)?.candidateType === "relay");
      if (gewaehlt ? r.id === gewaehlt : r.selected || (r.nominated && r.state === "succeeded" && !sicher)) { umweg = fremd; sicher = true; }
      if (!fremd) continue;
      const jetzt = Number(r.bytesSent) || 0, vorher = p.gezaehlt.get(r.id) ?? 0;
      bytes += Math.max(0, jetzt - vorher);
      p.gezaehlt.set(r.id, jetzt);
    }
    if (umweg !== p.umweg && paare.get(p.partner.id) === p) {
      p.umweg = umweg;
      void danach(p, async () => { await alleSpuren(p); await bildAnsagen(p); });
      o.aufLage(p.partner.id, p.lage);
    }
    return bytes;
  }

  function leitungenMerken(p: Paar): void {
    p.pc.getTransceivers().slice(0, LEITUNGEN.length).forEach((t, i) => {
      const l = LEITUNGEN[i];
      if (t.direction !== "sendrecv" && t.direction !== "stopped") t.direction = "sendrecv";
      p.sender[l] = t.sender;
      if (!p.stroeme[l]) { p.stroeme[l] = new MediaStream([t.receiver.track]); o.aufStrom(p.partner.id, l, p.stroeme[l]!); }
    });
  }

  async function anbieten(p: Paar, neu = false): Promise<void> {
    if (p.pc.signalingState !== "stable") return;
    const a = await p.pc.createOffer({ iceRestart: neu });
    await p.pc.setLocalDescription(a);
    await o.senden(p.partner, { angebot: pausenSparen(a.sdp ?? "") });
  }
  const wegeSenden = (p: Paar) => {
    clearTimeout(p.wegUhr);
    p.wegUhr = 0;
    const wege = p.wege.splice(0);
    if (wege.length && paare.get(p.partner.id) === p) void o.senden(p.partner, { wege }).catch(() => {});
  };

  /** Verbindung hängt: der Erbauer versucht einen neuen Weg, die andere Seite bittet darum */
  function neuVersuchen(p: Paar): void {
    clearTimeout(p.stoerUhr);
    if (paare.get(p.partner.id) !== p) return;
    if (p.versuche >= VERSUCHE) { lageSetzen(p, "gestoert"); return; }
    p.versuche++;
    if (p.baue) void danach(p, async () => { if (p.pc.signalingState === "have-local-offer") await p.pc.setLocalDescription({ type: "rollback" }); await anbieten(p, true); });
    else void o.senden(p.partner, { neu: true }).catch(() => {});
    p.stoerUhr = window.setTimeout(() => { if (p.pc.connectionState !== "connected") neuVersuchen(p); }, GEDULD_MS);
  }

  function aufnehmen(partner: Partner): Paar {
    const pc = new RTCPeerConnection(eis);
    const p: Paar = { partner, pc, baue: o.ich < partner.id, sender: {}, stroeme: {}, wege: [], wegUhr: 0, frueh: [], versuche: 0, stoerUhr: 0, lage: "verbindet", kette: Promise.resolve(), umweg: false, gezaehlt: new Map(), ohneBild: false, ohneGesagt: false, kanal: null, stand: { da: 0, weg: 0 }, will: { kamera: 720, schirm: 1080 } };
    paare.set(partner.id, p);
    try { // auf beiden Seiten gleich verabredet: braucht keine Absprache über die Datenbank
      const k = p.kanal = pc.createDataChannel("gsra", { negotiated: true, id: 1 });
      k.onopen = () => { if (paare.get(partner.id) === p) o.aufKanal?.(partner.id); };
      k.onmessage = (e) => { if (paare.get(partner.id) === p) o.aufDaten?.(partner.id, e.data); };
    } catch { /* dann ohne Reaktionen */ }
    pc.onicecandidate = (e) => {
      if (!e.candidate) { wegeSenden(p); return; }
      p.wege.push(e.candidate.toJSON());
      p.wegUhr ||= window.setTimeout(() => wegeSenden(p), WEGE_SAMMELN_MS);
    };
    pc.onconnectionstatechange = () => {
      if (paare.get(partner.id) !== p) return;
      if (pc.connectionState === "connected") { clearTimeout(p.stoerUhr); p.versuche = 0; lageSetzen(p, "verbunden"); void danach(p, () => alleSpuren(p)); window.setTimeout(() => { if (paare.get(partner.id) === p) void wegAnsehen(p).then((b) => { liegen += b; }, () => {}); }, WEG_ANSEHEN_MS); }
      else if (pc.connectionState === "failed") { lageSetzen(p, "verbindet"); neuVersuchen(p); }
      else if (pc.connectionState === "disconnected") { clearTimeout(p.stoerUhr); p.stoerUhr = window.setTimeout(() => { if (pc.connectionState !== "connected") { lageSetzen(p, "verbindet"); neuVersuchen(p); } }, 4000); }
    };
    p.stoerUhr = window.setTimeout(() => { if (pc.connectionState !== "connected") neuVersuchen(p); }, GEDULD_MS);
    o.aufLage(partner.id, "verbindet");
    if (p.baue) void danach(p, async () => {
      for (const l of LEITUNGEN) pc.addTransceiver(istBild(l) ? "video" : "audio", { direction: "sendrecv" });
      leitungenMerken(p);
      await alleSpuren(p);
      await anbieten(p);
    });
    return p;
  }

  function trennen(id: string): void {
    const p = paare.get(id);
    if (!p) return;
    paare.delete(id);
    clearTimeout(p.wegUhr);
    clearTimeout(p.stoerUhr);
    p.pc.onicecandidate = p.pc.onconnectionstatechange = null;
    if (p.kanal) p.kanal.onopen = p.kanal.onmessage = null;
    p.pc.close();
  }

  return {
    /** Wer jetzt im Anruf ist: neue verbinden, Gegangene trennen. Ein anderes Gerät derselben Person ist eine neue Verbindung */
    abgleichen(liste: Partner[]): void {
      if (zu) return;
      const soll = new Map(liste.filter((x) => x.id !== o.ich).map((x) => [x.id, x]));
      const vorher = paare.size;
      for (const [id, p] of paare) if (soll.get(id)?.sitzung !== p.partner.sitzung) trennen(id);
      for (const [id, x] of soll) if (!paare.has(id)) aufnehmen({ id, sitzung: x.sitzung });
      if (paare.size !== vorher) for (const p of paare.values()) void danach(p, () => alleSpuren(p));
    },
    async signal(von: Partner, s: Signal): Promise<void> {
      if (zu) return;
      let p = paare.get(von.id);
      if (p && p.partner.sitzung !== von.sitzung) { trennen(von.id); p = undefined; }
      p ??= aufnehmen(von); // Das Angebot war schneller als die neue Teilnehmerliste
      const paar = p;
      await danach(paar, async () => {
        const pc = paar.pc;
        if (typeof s.ohneBild === "boolean") { if (paar.ohneBild !== s.ohneBild) { paar.ohneBild = s.ohneBild; o.aufLage(von.id, paar.lage); } return; }
        if (s.neu && paar.baue) { await anbieten(paar, true); return; }
        if (s.angebot && !paar.baue) {
          await pc.setRemoteDescription({ type: "offer", sdp: s.angebot });
          leitungenMerken(paar);
          await alleSpuren(paar);
          const a = await pc.createAnswer();
          await pc.setLocalDescription(a);
          await o.senden(paar.partner, { antwort: pausenSparen(a.sdp ?? "") });
        } else if (s.antwort && paar.baue && pc.signalingState === "have-local-offer") await pc.setRemoteDescription({ type: "answer", sdp: s.antwort });
        paar.frueh.push(...(Array.isArray(s.wege) ? s.wege.slice(0, 60) : []));
        if (pc.remoteDescription) for (const w of paar.frueh.splice(0)) await pc.addIceCandidate(w).catch(() => {}); // veraltete Wege stören nicht
      });
    },
    /** Eigenen Ton, Kamera oder Bildschirm auf die Leitung legen (null = nichts) */
    async spur(l: Leitung, t: MediaStreamTrack | null): Promise<void> {
      spuren[l] = t;
      await Promise.all([...paare.values()].map((p) => danach(p, () => spurSetzen(p, l))));
    },
    /** So groß zeigt diese Person unser Bild: Mehr senden wir ihr nicht */
    wunsch(id: string, will: { kamera: number; schirm: number }): void {
      const p = paare.get(id);
      if (!p || (p.will.kamera === will.kamera && p.will.schirm === will.schirm)) return;
      p.will = will;
      void danach(p, async () => { await spurSetzen(p, "kamera"); await spurSetzen(p, "schirm"); });
    },
    gueteSetzen(neu: Guete): void { guete = neu; for (const p of paare.values()) void danach(p, () => alleSpuren(p)); },
    /** Megabyte, die seit dem letzten Aufruf über den Vermittler gesendet wurden */
    async messen(): Promise<number> {
      const werte = await Promise.all([...paare.values()].map((p) => wegAnsehen(p).catch(() => 0)));
      const mb = (werte.reduce((a, b) => a + b, 0) + liegen) / 1e6;
      liegen = 0;
      return mb;
    },
    /** Bild über den Vermittler senden? Direkte Verbindungen sind davon nie betroffen */
    umwegBild(an: boolean): void { if (an !== umwegBild) { umwegBild = an; for (const p of paare.values()) void danach(p, async () => { await alleSpuren(p); await bildAnsagen(p); }); } },
    /** Fehlt bei dieser Person gerade unser Bild (hin) oder uns ihres (her)? */
    ohneBild: (id: string): { hin: boolean; her: boolean } => { const p = paare.get(id); return { hin: Boolean(p?.umweg && !umwegBild), her: Boolean(p?.ohneBild) }; },
    /** Neue Zugangsdaten für den Vermittler, bevor die alten ablaufen: Umwege ziehen im laufenden Gespräch um */
    eisNeu(neu: RTCConfiguration): void {
      eis = neu;
      for (const p of paare.values()) {
        try { p.pc.setConfiguration(neu); } catch { continue; }
        if (!p.umweg) continue;
        if (p.baue) void danach(p, () => anbieten(p, true)); else void o.senden(p.partner, { neu: true }).catch(() => {});
      }
    },
    lage: (id: string): Lage | null => paare.get(id)?.lage ?? null,
    /** Wie laut spricht diese Person gerade? 0 bis 1 */
    pegel(id: string): number {
      return paare.get(id)?.pc.getTransceivers()[0]?.receiver.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
    },
    /** Etwas an alle (oder nur an eine Person) über den Datenkanal. Antwort: wie viele es bekommen */
    sagen(text: string, an?: string): number {
      let n = 0;
      for (const [id, p] of paare) if ((!an || an === id) && p.kanal?.readyState === "open" && p.kanal.bufferedAmount < 65_536) { try { p.kanal.send(text); n++; } catch { /* gerade geschlossen */ } }
      return n;
    },
    kanalOffen: (id: string): boolean => paare.get(id)?.kanal?.readyState === "open",
    /** Diese Person schickt nur noch Unsinn: nicht mehr zuhören (Ton und Bild laufen weiter) */
    kanalZu(id: string): void { const k = paare.get(id)?.kanal; if (k) { k.onmessage = null; k.close(); } },
    /** Wie gut kommt es an? Seit dem letzten Aufruf gemessen; null = noch nicht verbunden */
    async messwert(id: string): Promise<Messwert | null> {
      const p = paare.get(id);
      if (!p || p.pc.connectionState !== "connected") return null;
      const m: Messwert = { weg: 0, schwanken: 0, verlustHer: 0, verlustHin: 0 }, stimme = p.pc.getTransceivers()[0]?.mid;
      (await p.pc.getStats()).forEach((r: any) => {
        if (r.type === "candidate-pair" && (r.nominated || r.selected) && r.state === "succeeded") m.weg = Math.max(m.weg, 1000 * (Number(r.currentRoundTripTime) || 0));
        else if (r.type === "remote-inbound-rtp" && r.kind === "audio") m.verlustHin = Math.max(m.verlustHin, Number(r.fractionLost) || 0);
        else if (r.type === "inbound-rtp" && r.kind === "audio" && (r.mid === undefined || r.mid === stimme)) {
          const da = Number(r.packetsReceived) || 0, weg = Math.max(0, Number(r.packetsLost) || 0), neu = da - p.stand.da, fehlt = Math.max(0, weg - p.stand.weg);
          if (neu + fehlt > 20) { m.verlustHer = fehlt / (neu + fehlt); m.schwanken = 1000 * (Number(r.jitter) || 0); }
          p.stand = { da, weg };
        }
      });
      return m;
    },
    nochmal(id: string): void { const p = paare.get(id); if (p) { p.versuche = 0; lageSetzen(p, "verbindet"); neuVersuchen(p); } },
    ende(): void { zu = true; for (const id of [...paare.keys()]) trennen(id); },
    _paare: paare,
  };
}
export type Verbindungen = ReturnType<typeof verbindungen>;
