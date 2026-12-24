// Messreihen verlustfrei klein bekommen (24.12., Auftrag „Kosten senken“): Benachbarte Messwerte sind sich ähnlich, die
// Bytes einer Kommazahl untereinander nicht. Darum steht vor dem Packen von jeder Zahl nur der Unterschied zur Zeile davor
// (gerechnet mit ihren Bits, also ohne jeden Verlust), und gleiche Bytes liegen nebeneinander: erst alle ersten, dann alle
// zweiten … Danach packt gzip etwa doppelt so gut: gemessen an einer echten Fahrt 128 → 60 KB je Runde im Konto und
// 39 → 19 Byte je Messpunkt einer Aufzeichnung. Kommazahlen mit 64 Bit zählen als zwei Zahlen.

/** Ordnen vor dem Packen; zeile = so viele 32-Bit-Zahlen gehören zu einem Messpunkt */
export function ordnen(b: Uint8Array, zeile: number): Uint8Array {
  const x = new Uint32Array(b.slice().buffer), n = x.length / zeile, aus = new Uint8Array(b.length);
  if (!Number.isInteger(n)) throw new Error("Messreihe passt nicht zur Zeilenlänge.");
  for (let i = 0; i < x.length; i++) {
    const d = i < zeile ? x[i] : x[i] - x[i - zeile], r = Math.floor(i / zeile), s = (i - r * zeile) * 4;
    for (let k = 0; k < 4; k++) aus[(s + k) * n + r] = d >>> (8 * k);
  }
  return aus;
}

/** Umkehrung von ordnen(); das Ergebnis hat eigenen, ausgerichteten Speicher */
export function zurueckordnen(b: Uint8Array, zeile: number): Uint8Array<ArrayBuffer> {
  const x = new Uint32Array(b.length / 4), n = x.length / zeile;
  if (!Number.isInteger(n)) throw new Error("Messreihe passt nicht zur Zeilenlänge.");
  for (let i = 0; i < x.length; i++) {
    const r = Math.floor(i / zeile), s = (i - r * zeile) * 4;
    let d = 0;
    for (let k = 0; k < 4; k++) d |= b[(s + k) * n + r] << (8 * k);
    x[i] = i < zeile ? d : d + x[i - zeile];
  }
  return new Uint8Array(x.buffer);
}
