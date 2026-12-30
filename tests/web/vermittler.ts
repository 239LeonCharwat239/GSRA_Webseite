// Kleiner Vermittlungs-Server (TURN über UDP, RFC 5766) nur für die Browser-Prüfung der Anrufe: So laufen Anrufe im Test
// wirklich über einen Umweg, mit Zugangsdaten, die ablaufen. Startet erst, wenn die Prüfung danach fragt, hört nur auf den
// eigenen Adressen dieses Rechners und nimmt nur Zugangsdaten an, die er selbst gerade ausgestellt hat.
import { createHash, createHmac, randomBytes } from "node:crypto";
import dgram from "node:dgram";
import { networkInterfaces } from "node:os";

const KEKS = 0x2112a442, BEREICH = "gsra-test", EINMAL = "gsra";
interface Zuteilung { name: string; relais: dgram.Socket; erlaubt: Set<string>; kanaele: Map<number, string>; zurueck: Map<string, number>; uhr: NodeJS.Timeout }
interface Zugang { wort: string; bis: number; vonGeraet: number; zuGeraet: number; zuteilungen: number }

const zugaenge = new Map<string, Zugang>();
let adressen: { ip: string; port: number }[] | null = null;

const attribut = (art: number, wert: Buffer) => { const k = Buffer.alloc(4); k.writeUInt16BE(art); k.writeUInt16BE(wert.length, 2); return Buffer.concat([k, wert, Buffer.alloc((4 - (wert.length % 4)) % 4)]); };
const adresse = (ort: string) => { const [ip, port] = ort.split(":"), b = Buffer.alloc(8); b[1] = 1; b.writeUInt16BE(Number(port) ^ (KEKS >>> 16), 2); b.writeUInt32BE((ip.split(".").reduce((s, x) => s * 256 + Number(x), 0) ^ KEKS) >>> 0, 4); return b; };
const ortVon = (b: Buffer) => { const ip = (b.readUInt32BE(4) ^ KEKS) >>> 0; return `${[24, 16, 8, 0].map((s) => (ip >>> s) & 255).join(".")}:${b.readUInt16BE(2) ^ (KEKS >>> 16)}`; };
const zahl = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const schluessel = (name: string, wort: string) => createHash("md5").update(`${name}:${BEREICH}:${wort}`).digest();

function lesen(b: Buffer) {
  const a = new Map<number, Buffer[]>();
  let pruefung = -1;
  for (let i = 20; i + 4 <= b.length;) {
    const art = b.readUInt16BE(i), n = b.readUInt16BE(i + 2);
    if (art === 0x0008) pruefung = i;
    a.set(art, [...(a.get(art) ?? []), b.subarray(i + 4, i + 4 + n)]);
    i += 4 + n + ((4 - (n % 4)) % 4);
  }
  return { art: b.readUInt16BE(0), nummer: b.subarray(8, 20), a, pruefung };
}
function nachricht(art: number, nummer: Buffer, attribute: Buffer[], key?: Buffer): Buffer {
  const rumpf = Buffer.concat(attribute), kopf = Buffer.alloc(8);
  kopf.writeUInt16BE(art);
  kopf.writeUInt16BE(rumpf.length + (key ? 24 : 0), 2);
  kopf.writeUInt32BE(KEKS, 4);
  const ohne = Buffer.concat([kopf, nummer, rumpf]);
  return key ? Buffer.concat([ohne, attribut(0x0008, createHmac("sha1", key).update(ohne).digest())]) : ohne;
}

function horchen(ip: string): Promise<{ ip: string; port: number }> {
  const server = dgram.createSocket("udp4"), geraete = new Map<string, Zuteilung>();
  const an = (ort: string, b: Buffer) => { const [h, p] = ort.split(":"); server.send(b, Number(p), h); };
  const schluss = (wer: string) => { const z = geraete.get(wer); if (z) { clearTimeout(z.uhr); z.relais.close(); geraete.delete(wer); } };
  const weiter = (z: Zuteilung, ziel: string, daten: Buffer) => { if (!z.erlaubt.has(ziel.split(":")[0])) return; zugaenge.get(z.name)!.vonGeraet += daten.length; const [h, p] = ziel.split(":"); z.relais.send(daten, Number(p), h); };

  server.on("message", (b, r) => {
    const wer = `${r.address}:${r.port}`, da = geraete.get(wer);
    if (b.length >= 4 && b[0] >= 0x40 && b[0] <= 0x7f) { const ziel = da?.kanaele.get(b.readUInt16BE(0)); if (da && ziel) weiter(da, ziel, b.subarray(4, 4 + b.readUInt16BE(2))); return; }
    if (b.length < 20 || b.readUInt32BE(4) !== KEKS) return;
    const m = lesen(b), nein = (code: number, key?: Buffer) => an(wer, nachricht(m.art | 0x0110, m.nummer, [attribut(0x0009, Buffer.concat([Buffer.from([0, 0, Math.floor(code / 100), code % 100]), Buffer.from("Nein")])), attribut(0x0014, Buffer.from(BEREICH)), attribut(0x0015, Buffer.from(EINMAL))], key));
    if (m.art === 0x0001) return an(wer, nachricht(0x0101, m.nummer, [attribut(0x0020, adresse(wer))]));
    if (m.art === 0x0016) { const ziel = m.a.get(0x0012)?.[0], daten = m.a.get(0x0013)?.[0]; if (da && ziel && daten) weiter(da, ortVon(ziel), daten); return; }
    if (![0x0003, 0x0004, 0x0008, 0x0009].includes(m.art)) return;

    // Anmeldung prüfen: Name bekannt, nicht abgelaufen, richtig unterschrieben
    const name = m.a.get(0x0006)?.[0]?.toString() ?? "", z = zugaenge.get(name);
    if (m.pruefung < 0 || !z || Date.now() > z.bis) return nein(401);
    const key = schluessel(name, z.wort), bis = Buffer.from(b.subarray(0, m.pruefung));
    bis.writeUInt16BE(m.pruefung - 20 + 24, 2);
    if (!createHmac("sha1", key).update(bis).digest().equals(m.a.get(0x0008)![0])) return nein(401);
    const gut = (attribute: Buffer[]) => an(wer, nachricht(m.art | 0x0100, m.nummer, attribute, key));

    if (m.art === 0x0003) {
      if (da) return nein(437, key);
      const relais = dgram.createSocket("udp4");
      relais.bind(0, ip, () => {
        // Wie beim echten Anbieter endet der Umweg mit den Zugangsdaten
        const neu: Zuteilung = { name, relais, erlaubt: new Set(), kanaele: new Map(), zurueck: new Map(), uhr: setTimeout(() => schluss(wer), Math.max(0, z.bis - Date.now())) };
        geraete.set(wer, neu);
        z.zuteilungen++;
        relais.on("message", (daten, von) => {
          const ziel = `${von.address}:${von.port}`, kanal = neu.zurueck.get(ziel);
          if (!neu.erlaubt.has(von.address)) return;
          z.zuGeraet += daten.length;
          if (kanal) { const k = Buffer.alloc(4); k.writeUInt16BE(kanal); k.writeUInt16BE(daten.length, 2); an(wer, Buffer.concat([k, daten])); }
          else an(wer, nachricht(0x0017, randomBytes(12), [attribut(0x0012, adresse(ziel)), attribut(0x0013, daten)]));
        });
        gut([attribut(0x0016, adresse(`${ip}:${relais.address().port}`)), attribut(0x0020, adresse(wer)), attribut(0x000d, zahl(600))]);
      });
      return;
    }
    if (!da || da.name !== name) return nein(437, key);
    if (m.art === 0x0004) { const n = m.a.get(0x000d)?.[0]?.readUInt32BE(0) ?? 600; if (!n) schluss(wer); return gut([attribut(0x000d, zahl(n))]); }
    const ziel = m.a.get(0x0012)?.map(ortVon) ?? [];
    ziel.forEach((o) => da.erlaubt.add(o.split(":")[0]));
    if (m.art === 0x0009 && ziel[0]) { const k = m.a.get(0x000c)![0].readUInt16BE(0); da.kanaele.set(k, ziel[0]); da.zurueck.set(ziel[0], k); }
    gut([]);
  });
  server.unref();
  return new Promise((ok, fehler) => { server.once("error", fehler); server.bind(0, ip, () => ok({ ip, port: server.address().port })); });
}

/** Neue Zugangsdaten, so lange gültig wie gewünscht */
export async function zugangAusstellen(sekunden: number): Promise<{ iceServers: { urls: string[]; username: string; credential: string }[]; name: string }> {
  adressen ??= await Promise.all(Object.values(networkInterfaces()).flat().filter((x) => x && x.family === "IPv4" && !x.internal).map((x) => horchen(x!.address)));
  const name = `test-${randomBytes(6).toString("hex")}`, wort = randomBytes(12).toString("hex");
  zugaenge.set(name, { wort, bis: Date.now() + Math.min(3600, Math.max(1, sekunden)) * 1000, vonGeraet: 0, zuGeraet: 0, zuteilungen: 0 });
  return { name, iceServers: [{ urls: adressen.map((a) => `turn:${a.ip}:${a.port}?transport=udp`), username: name, credential: wort }] };
}
/** Was ist über welche Zugangsdaten gelaufen? (Bytes) */
export const vermittlerStand = () => Object.fromEntries([...zugaenge].map(([n, z]) => [n, { vonGeraet: z.vonGeraet, zuGeraet: z.zuGeraet, zuteilungen: z.zuteilungen }]));
