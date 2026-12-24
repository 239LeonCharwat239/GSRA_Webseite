// Browser-Prüfung der ehrlichen Verkäufer-Bewertungen (SQL 075) auf dem Mock-Server. In der Konsole auf marktplatz.html?markt=kauf&inserat=…:
//   const T = await import("/markt-pruefung.js"); await T.bewerten(); await T.alleStaende()
// Spielt jeden Stand durch (?markt=…) und meldet nur Abweichungen. Schadcode in Titel und Namen darf nirgends laufen.
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const text = (e) => (e?.innerText ?? "").replace(/\s+/g, " ").trim();
const bis = async (f, ms = 2500) => { for (let t = 0; t < ms; t += 40) { const e = f(); if (e) return e; await warte(40); } return null; };
const dialog = () => [...document.querySelectorAll(".gsra-dialog-overlay")].pop() ?? null;

export async function detail(name, erwartet) {
  const fehler = [];
  sessionStorage.setItem("attrappe-markt", name);
  const seite = await new Promise((r) => { const f = document.createElement("iframe"); f.style.cssText = "position:fixed;left:-3000px;width:1200px;height:900px"; f.src = `/marktplatz.html?markt=${name}&inserat=00000000-0000-4000-8000-000000000403`; f.onload = () => r(f); document.body.append(f); });
  const d = seite.contentDocument, da = await bis(() => { const e = d.getElementById("modalMarkt"); return e && (!e.hidden || d.getElementById("modalRateBtn").style.display === "") ? e : null; }, erwartet === "" ? 900 : 4000);
  await warte(150);
  const ist = da ? text(d.getElementById("modalMarkt")) : "", alt = d.getElementById("modalRateBtn").style.display !== "none";
  if (name === "alt" ? !alt : alt) fehler.push(`${name}: alter Knopf ${alt ? "sichtbar" : "fehlt"}`);
  if (name !== "alt" && (erwartet === "" ? ist !== "" : !ist.includes(erwartet))) fehler.push(`${name}: „${ist}“ statt „${erwartet}“`);
  if (seite.contentWindow.__boese) fehler.push(`${name}: Schadcode lief`);
  seite.remove();
  return fehler;
}

export async function alleStaende() {
  const soll = { kauf: "Kauf bewerten", kontakt: "Zuverlässigkeit bewerten", still: "Zuverlässigkeit bewerten", keine: "Antwortet nicht", warten: "Bewerten kannst du ab", antwort: "hat noch Zeit zu antworten", gekauft: "muss den Kauf noch bestätigen", kein: "", ab: "", alt: "" };
  const vorher = sessionStorage.getItem("attrappe-markt"), fehler = [];
  for (const [n, t] of Object.entries(soll)) fehler.push(...(await detail(n, t)));
  if (vorher) sessionStorage.setItem("attrappe-markt", vorher); else sessionStorage.removeItem("attrappe-markt");
  return fehler.length ? fehler : "alle Stände richtig";
}

/** Dialog auf dieser Seite: schlechte Note nur mit Grund, Kommentar nur beim Kauf, Speichern kommt richtig an */
export async function bewerten() {
  const fehler = [], A = window.__attrappe, kauf = sessionStorage.getItem("attrappe-markt") === "kauf", merke = A.rpc.rate_seller;
  let gesendet = null;
  A.rpc.rate_seller = (w) => { gesendet = w; return merke(w); };
  document.querySelector("#modalMarkt button")?.click();
  const d = await bis(dialog);
  if (!d) return ["Dialog öffnet nicht"];
  const senden = d.querySelector(".gsra-dialog-btn.primary"), stufe = (k) => d.querySelector(`.rate-level.${k}`), tags = () => [...d.querySelectorAll(".rate-tag-btn")].map(text);
  if (!senden.disabled) fehler.push("Senden ohne Note möglich");
  if (Boolean(d.querySelector(".rate-comment")) !== kauf) fehler.push("Kommentarfeld falsch");
  stufe("schlecht").click();
  if (!senden.disabled) fehler.push("schlechte Note ohne Grund möglich");
  if (tags().includes("Nicht geliefert") !== kauf) fehler.push(`Gründe falsch: ${tags().join(", ")}`);
  stufe("ideal").click();
  if (senden.disabled) fehler.push("gute Note gesperrt");
  if (tags().includes("Wie beschrieben") !== kauf) fehler.push(`Merkmale falsch: ${tags().join(", ")}`);
  stufe("mangelhaft").click();
  d.querySelector(".rate-tag-btn").click();
  if (senden.disabled) fehler.push("Grund reicht nicht");
  if (kauf) d.querySelector(".rate-comment").value = `Test ${A.BOESE}`;
  senden.click();
  await warte(400);
  if (dialog()) fehler.push("Dialog bleibt offen");
  if (gesendet?._rating !== -1 || gesendet?._tags?.length !== 1 || Boolean(gesendet?._comment) !== kauf) fehler.push(`gesendet: ${JSON.stringify(gesendet)}`);
  if (!text(document.getElementById("modalMarkt")).includes("Bewertung ändern")) fehler.push("Knopf danach nicht „Bewertung ändern“");
  if (window.__boese) fehler.push("Schadcode lief");
  A.rpc.rate_seller = merke;
  return fehler.length ? fehler : "Dialog richtig";
}
