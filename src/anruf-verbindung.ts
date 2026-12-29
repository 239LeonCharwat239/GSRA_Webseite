// Direkte Verbindungen eines Anrufs (Ton, Kamera, Bildschirm): jedes Gerät ist mit jedem anderen verbunden.
//  * Alles ist verschlüsselt und läuft an unseren Servern vorbei; nur der Verbindungsaufbau geht über die Datenbank.
//  * Je Paar baut genau ein Gerät auf (das mit der kleineren Nummer) – so gibt es keine doppelten Angebote.
//  * Drei feste Leitungen von Anfang an: Ton, Kamera, Bildschirm. An- und Ausschalten tauscht nur den Inhalt der Leitung,
//    die Verbindung bleibt dieselbe und nichts ruckelt.
// Oberfläche und Datenbank kennt dieses Modul nicht (src/anruf.ts).

export type Leitung = "ton" | "kamera" | "schirm";
export type Lage = "verbindet" | "verbunden" | "gestoert";
export interface Partner { id: string; sitzung: string }
/** Was die Geräte austauschen: Angebot/Antwort, gesammelte Wege, Bitte um neuen Aufbau */
export interface Signal { angebot?: string; antwort?: string; wege?: RTCIceCandidateInit[]; neu?: true }
export interface Guete { ton: number; kamera: number; schirm: number; bilderKamera: number; bilderSchirm: number }

interface Paar {
  partner: Partner; pc: RTCPeerConnection; baue: boolean; sender: Partial<Record<Leitung, RTCRtpSender>>; stroeme: Partial<Record<Leitung, MediaStream>>;
  wege: RTCIceCandidateInit[]; wegUhr: number; frueh: RTCIceCandidateInit[]; versuche: number; stoerUhr: number; lage: Lage; kette: Promise<void>;
}
export interface Optionen {
  ich: string;
  eis: RTCConfiguration;
  senden: (an: Partner, signal: Signal) => Promise<void>;
  aufStrom: (id: string, leitung: Leitung, strom: MediaStream) => void;
  aufLage: (id: string, lage: Lage) => void;
}

const LEITUNGEN: Leitung[] = ["ton", "kamera", "schirm"];
const WEGE_SAMMELN_MS = 250, GEDULD_MS = 12_000, VERSUCHE = 4;

export function verbindungen(o: Optionen) {
  const paare = new Map<string, Paar>(), spuren: Partial<Record<Leitung, MediaStreamTrack | null>> = {};
  let guete: Guete = { ton: 40_000, kamera: 500_000, schirm: 1_200_000, bilderKamera: 24, bilderSchirm: 15 }, zu = false;

  const lageSetzen = (p: Paar, lage: Lage) => { if (p.lage !== lage) { p.lage = lage; o.aufLage(p.partner.id, lage); } };
  /** Schritte eines Paares nacheinander – Signale können sich überholen */
  const danach = (p: Paar, tun: () => Promise<void>) => { p.kette = p.kette.then(async () => { if (paare.get(p.partner.id) === p) await tun(); }).catch((e) => { console.warn("Anruf:", e); }); return p.kette; };

  async function spurSetzen(p: Paar, l: Leitung): Promise<void> {
    const s = p.sender[l];
    if (!s) return;
    if (s.track !== (spuren[l] ?? null)) await s.replaceTrack(spuren[l] ?? null);
    const w = s.getParameters();
    if (!w.encodings?.length) return;
    // Bild kostet jedes weitere Gerät noch einmal Leitung: mit mehr Teilnehmern je Verbindung weniger
    const teiler = l === "ton" ? 1 : Math.max(1, paare.size * 0.6);
    w.encodings[0].maxBitrate = Math.round(guete[l] / teiler);
    if (l !== "ton") w.encodings[0].maxFramerate = l === "kamera" ? guete.bilderKamera : guete.bilderSchirm;
    await s.setParameters(w).catch(() => {}); // manche Browser erlauben das erst nach dem Verbinden
  }
  const alleSpuren = async (p: Paar) => { for (const l of LEITUNGEN) await spurSetzen(p, l); };

  function leitungenMerken(p: Paar): void {
    p.pc.getTransceivers().slice(0, 3).forEach((t, i) => {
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
    await o.senden(p.partner, { angebot: a.sdp });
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
    const pc = new RTCPeerConnection(o.eis);
    const p: Paar = { partner, pc, baue: o.ich < partner.id, sender: {}, stroeme: {}, wege: [], wegUhr: 0, frueh: [], versuche: 0, stoerUhr: 0, lage: "verbindet", kette: Promise.resolve() };
    paare.set(partner.id, p);
    pc.onicecandidate = (e) => {
      if (!e.candidate) { wegeSenden(p); return; }
      p.wege.push(e.candidate.toJSON());
      p.wegUhr ||= window.setTimeout(() => wegeSenden(p), WEGE_SAMMELN_MS);
    };
    pc.onconnectionstatechange = () => {
      if (paare.get(partner.id) !== p) return;
      if (pc.connectionState === "connected") { clearTimeout(p.stoerUhr); p.versuche = 0; lageSetzen(p, "verbunden"); void danach(p, () => alleSpuren(p)); }
      else if (pc.connectionState === "failed") { lageSetzen(p, "verbindet"); neuVersuchen(p); }
      else if (pc.connectionState === "disconnected") { clearTimeout(p.stoerUhr); p.stoerUhr = window.setTimeout(() => { if (pc.connectionState !== "connected") { lageSetzen(p, "verbindet"); neuVersuchen(p); } }, 4000); }
    };
    p.stoerUhr = window.setTimeout(() => { if (pc.connectionState !== "connected") neuVersuchen(p); }, GEDULD_MS);
    o.aufLage(partner.id, "verbindet");
    if (p.baue) void danach(p, async () => {
      for (const l of LEITUNGEN) pc.addTransceiver(l === "ton" ? "audio" : "video", { direction: "sendrecv" });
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
        if (s.neu && paar.baue) { await anbieten(paar, true); return; }
        if (s.angebot && !paar.baue) {
          await pc.setRemoteDescription({ type: "offer", sdp: s.angebot });
          leitungenMerken(paar);
          await alleSpuren(paar);
          const a = await pc.createAnswer();
          await pc.setLocalDescription(a);
          await o.senden(paar.partner, { antwort: a.sdp });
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
    gueteSetzen(neu: Guete): void { guete = neu; for (const p of paare.values()) void danach(p, () => alleSpuren(p)); },
    lage: (id: string): Lage | null => paare.get(id)?.lage ?? null,
    /** Wie laut spricht diese Person gerade? 0 bis 1 */
    pegel(id: string): number {
      return paare.get(id)?.pc.getTransceivers()[0]?.receiver.getSynchronizationSources?.()[0]?.audioLevel ?? 0;
    },
    nochmal(id: string): void { const p = paare.get(id); if (p) { p.versuche = 0; lageSetzen(p, "verbindet"); neuVersuchen(p); } },
    ende(): void { zu = true; for (const id of [...paare.keys()]) trennen(id); },
    _paare: paare,
  };
}
export type Verbindungen = ReturnType<typeof verbindungen>;
