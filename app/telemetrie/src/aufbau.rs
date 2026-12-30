//! Aufbau fremder Speicherbereiche (Wunsch 29.12.: weitere Simulationen).
//!
//! Jede Simulation legt ihre Werte in einer festen Reihenfolge ab. Statt hundert Positionen von Hand zu zählen, steht hier
//! die Reihenfolge so, wie die Simulation sie beschreibt („name:typ[anzahl]“), und die Positionen werden daraus gerechnet –
//! mit derselben Ausrichtung, die auch der Übersetzer der Simulation benutzt. Gelesen wird nur mit Grenzprüfung.

use std::collections::HashMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Art {
    I8,
    U8,
    I16,
    U16,
    I32,
    U32,
    U64,
    F32,
    F64,
}

impl Art {
    fn aus(t: &str) -> Option<Art> {
        Some(match t {
            "i8" => Art::I8,
            "u8" | "b8" | "c8" => Art::U8,
            "i16" => Art::I16,
            "u16" | "w16" => Art::U16,
            "i32" => Art::I32,
            "u32" => Art::U32,
            "u64" => Art::U64,
            "f32" => Art::F32,
            "f64" => Art::F64,
            _ => return None,
        })
    }
    pub fn groesse(self) -> usize {
        match self {
            Art::I8 | Art::U8 => 1,
            Art::I16 | Art::U16 => 2,
            Art::I32 | Art::U32 | Art::F32 => 4,
            Art::U64 | Art::F64 => 8,
        }
    }
}

/// Wo ein Wert steht. `schritt` = Abstand zum nächsten Eintrag (bei eingebetteten Blöcken ihre Größe)
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Stelle {
    pub pos: usize,
    pub art: Option<Art>,
    pub schritt: usize,
    pub anzahl: usize,
}

#[derive(Debug, Clone, Default)]
pub struct Plan {
    pub groesse: usize,
    ausrichtung: usize,
    felder: HashMap<String, Stelle>,
    namen: Vec<String>,
}

impl Plan {
    /// `packung` = größte Ausrichtung (1 = lückenlos, 4 oder 8 wie beim Übersetzer der Simulation). Eingebettete Blöcke
    /// heißen `@name`; ein einzelner Block ist danach unter „feld.name“ zu finden, bei mehreren gilt [`Plan::block`].
    pub fn neu(packung: usize, text: &str, bloecke: &[(&str, &Plan)]) -> Plan {
        let mut p = Plan { ausrichtung: 1, ..Default::default() };
        let mut pos = 0usize;
        for eintrag in text.split(',').map(str::trim).filter(|e| !e.is_empty()) {
            let (name, typ) = eintrag.split_once(':').unwrap_or_else(|| panic!("Aufbau: „{eintrag}“ ohne Typ"));
            let (typ, anzahl) = match typ.split_once('[') {
                Some((t, n)) => (t, n.trim_end_matches(']').parse::<usize>().unwrap_or_else(|_| panic!("Aufbau: Anzahl in „{eintrag}“"))),
                None => (typ, 1),
            };
            let (groesse, natuerlich, art, block) = if let Some(b) = typ.strip_prefix('@') {
                let plan = bloecke.iter().find(|(n, _)| *n == b).map(|(_, p)| *p).unwrap_or_else(|| panic!("Aufbau: Block „{b}“ fehlt"));
                (plan.groesse, plan.ausrichtung, None, Some(plan))
            } else {
                let art = Art::aus(typ).unwrap_or_else(|| panic!("Aufbau: Typ „{typ}“"));
                (art.groesse(), art.groesse(), Some(art), None)
            };
            let kante = natuerlich.min(packung).max(1);
            pos = pos.div_ceil(kante) * kante;
            p.ausrichtung = p.ausrichtung.max(kante);
            if let (Some(plan), 1) = (block, anzahl) {
                for n in &plan.namen {
                    let s = plan.felder[n];
                    p.eintragen(format!("{name}.{n}"), Stelle { pos: pos + s.pos, ..s });
                }
            }
            p.eintragen(name.to_string(), Stelle { pos, art, schritt: groesse, anzahl });
            pos += groesse * anzahl;
        }
        p.groesse = pos.div_ceil(p.ausrichtung) * p.ausrichtung;
        p
    }

    fn eintragen(&mut self, name: String, s: Stelle) {
        assert!(self.felder.insert(name.clone(), s).is_none(), "Aufbau: „{name}“ doppelt");
        self.namen.push(name);
    }

    pub fn stelle(&self, name: &str) -> Option<Stelle> {
        let s = self.felder.get(name).copied();
        debug_assert!(s.is_some(), "Aufbau: „{name}“ gibt es nicht");
        s
    }

    /// Anfang und Abstand eines eingebetteten Blocks
    pub fn block(&self, name: &str, i: usize) -> Option<usize> {
        self.stelle(name).filter(|s| i < s.anzahl).map(|s| s.pos + i * s.schritt)
    }
}

/// Ein kopiertes Stück Speicher mit seinem Plan (`basis` = wo der Block darin beginnt)
#[derive(Clone, Copy)]
pub struct Bild<'a> {
    pub plan: &'a Plan,
    pub b: &'a [u8],
    pub basis: usize,
}

fn holen<const N: usize>(b: &[u8], pos: usize) -> Option<[u8; N]> {
    b.get(pos..pos.checked_add(N)?)?.try_into().ok()
}

impl<'a> Bild<'a> {
    pub fn neu(plan: &'a Plan, b: &'a [u8]) -> Bild<'a> {
        Bild { plan, b, basis: 0 }
    }
    pub fn ab(plan: &'a Plan, b: &'a [u8], basis: usize) -> Bild<'a> {
        Bild { plan, b, basis }
    }

    /// Eintrag `i` eines Feldes; `None`, wenn er außerhalb liegt oder keine Zahl ist
    pub fn an(&self, name: &str, i: usize) -> Option<f64> {
        let s = self.plan.stelle(name).filter(|s| i < s.anzahl)?;
        let pos = self.basis.checked_add(s.pos + i * s.schritt)?;
        let x = match s.art? {
            Art::I8 => *self.b.get(pos)? as i8 as f64,
            Art::U8 => *self.b.get(pos)? as f64,
            Art::I16 => i16::from_le_bytes(holen(self.b, pos)?) as f64,
            Art::U16 => u16::from_le_bytes(holen(self.b, pos)?) as f64,
            Art::I32 => i32::from_le_bytes(holen(self.b, pos)?) as f64,
            Art::U32 => u32::from_le_bytes(holen(self.b, pos)?) as f64,
            Art::U64 => u64::from_le_bytes(holen(self.b, pos)?) as f64,
            Art::F32 => f32::from_le_bytes(holen(self.b, pos)?) as f64,
            Art::F64 => f64::from_le_bytes(holen(self.b, pos)?),
        };
        x.is_finite().then_some(x)
    }
    pub fn z(&self, name: &str) -> Option<f64> {
        self.an(name, 0)
    }
    /// nur im erwarteten Bereich – alles andere gilt als „liefert die Simulation nicht“
    pub fn von_bis(&self, name: &str, von: f64, bis: f64) -> Option<f64> {
        self.z(name).filter(|x| (von..=bis).contains(x))
    }
    pub fn ganz(&self, name: &str) -> Option<i64> {
        self.z(name).map(|x| x as i64)
    }
    pub fn ja(&self, name: &str) -> bool {
        self.z(name).is_some_and(|x| x != 0.0)
    }
    pub fn drei(&self, name: &str) -> Option<[f64; 3]> {
        Some([self.an(name, 0)?, self.an(name, 1)?, self.an(name, 2)?])
    }
    /// Vier Räder in der Reihenfolge VL, VR, HL, HR
    pub fn vier(&self, name: &str, von: f64, bis: f64, faktor: f64, dazu: f64) -> Vec<Option<f64>> {
        (0..4).map(|i| self.an(name, i).map(|x| x * faktor + dazu).filter(|x| (von..=bis).contains(x))).collect()
    }

    /// Text bis zur ersten Null: UTF-8 (sonst Latin-1) oder UTF-16, ohne Steuerzeichen
    pub fn text(&self, name: &str) -> String {
        let Some(s) = self.plan.stelle(name) else { return String::new() };
        let Some(b) = self.basis.checked_add(s.pos).and_then(|p| self.b.get(p..p.checked_add(s.anzahl * s.schritt)?)) else { return String::new() };
        let roh = if s.art == Some(Art::U16) {
            let w: Vec<u16> = b.chunks_exact(2).map(|c| u16::from_le_bytes([c[0], c[1]])).take_while(|&c| c != 0).collect();
            String::from_utf16_lossy(&w)
        } else {
            let b = &b[..b.iter().position(|&c| c == 0).unwrap_or(b.len())];
            match std::str::from_utf8(b) {
                Ok(t) => t.to_string(),
                Err(_) => b.iter().map(|&c| c as char).collect(),
            }
        };
        roh.chars().filter(|c| !c.is_control()).collect::<String>().trim().to_string()
    }

    /// Alle Zahlen des Blocks mit Namen (für „Alle Werte“ in der App), höchstens `max` je Feld
    pub fn alle(&self, vorsatz: &str, max: usize) -> Vec<crate::leser::AlleWert> {
        self.plan
            .namen
            .iter()
            .filter_map(|n| {
                let s = self.plan.felder[n];
                s.art?;
                if s.anzahl >= 15 && matches!(s.art, Some(Art::U8 | Art::U16)) {
                    return None; // Texte
                }
                Some(crate::leser::AlleWert {
                    name: format!("{vorsatz}{n}"),
                    einheit: String::new(),
                    beschreibung: String::new(),
                    werte: (0..s.anzahl.min(max)).map(|i| self.an(n, i)).collect(),
                })
            })
            .collect()
    }
}

/// Zum Testen: Werte in einen Speicherbereich schreiben, so wie die Simulation es täte
#[cfg(test)]
pub fn schreiben(plan: &Plan, b: &mut [u8], basis: usize, name: &str, i: usize, x: f64) {
    let s = plan.stelle(name).unwrap();
    assert!(i < s.anzahl, "{name}[{i}]");
    let p = basis + s.pos + i * s.schritt;
    match s.art.unwrap() {
        Art::I8 => b[p] = x as i8 as u8,
        Art::U8 => b[p] = x as u8,
        Art::I16 => b[p..p + 2].copy_from_slice(&(x as i16).to_le_bytes()),
        Art::U16 => b[p..p + 2].copy_from_slice(&(x as u16).to_le_bytes()),
        Art::I32 => b[p..p + 4].copy_from_slice(&(x as i32).to_le_bytes()),
        Art::U32 => b[p..p + 4].copy_from_slice(&(x as u32).to_le_bytes()),
        Art::U64 => b[p..p + 8].copy_from_slice(&(x as u64).to_le_bytes()),
        Art::F32 => b[p..p + 4].copy_from_slice(&(x as f32).to_le_bytes()),
        Art::F64 => b[p..p + 8].copy_from_slice(&x.to_le_bytes()),
    }
}
#[cfg(test)]
pub fn text_schreiben(plan: &Plan, b: &mut [u8], basis: usize, name: &str, t: &str) {
    let s = plan.stelle(name).unwrap();
    let p = basis + s.pos;
    if s.art == Some(Art::U16) {
        for (i, w) in t.encode_utf16().chain([0]).take(s.anzahl).enumerate() {
            b[p + i * 2..p + i * 2 + 2].copy_from_slice(&w.to_le_bytes());
        }
    } else {
        for (i, c) in t.bytes().chain([0]).take(s.anzahl).enumerate() {
            b[p + i] = c;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn positionen_wie_beim_uebersetzer() {
        // struct { char c; double d; char e[3]; int i; } – mit Ausrichtung 8, 4 und lückenlos
        let t = "c:u8, d:f64, e:u8[3], i:i32";
        let p8 = Plan::neu(8, t, &[]);
        assert_eq!((p8.stelle("d").unwrap().pos, p8.stelle("i").unwrap().pos, p8.groesse), (8, 20, 24));
        let p4 = Plan::neu(4, t, &[]);
        assert_eq!((p4.stelle("d").unwrap().pos, p4.stelle("i").unwrap().pos, p4.groesse), (4, 16, 20));
        let p1 = Plan::neu(1, t, &[]);
        assert_eq!((p1.stelle("d").unwrap().pos, p1.stelle("i").unwrap().pos, p1.groesse), (1, 12, 16));
        let aussen = Plan::neu(8, "x:u8, innen:@k, viele:@k[3]", &[("k", &p8)]);
        assert_eq!(aussen.stelle("innen.d").unwrap().pos, 16);
        assert_eq!(aussen.block("viele", 2), Some(8 + 24 + 48));
        assert_eq!(aussen.block("viele", 3), None);
    }

    #[test]
    fn liest_nur_innerhalb() {
        let p = Plan::neu(4, "a:i32, t:c8[6], w:w16[4], f:f32", &[]);
        let mut b = vec![0u8; p.groesse];
        schreiben(&p, &mut b, 0, "a", 0, -7.0);
        schreiben(&p, &mut b, 0, "f", 0, f64::NAN);
        text_schreiben(&p, &mut b, 0, "t", "Spa\u{1}");
        text_schreiben(&p, &mut b, 0, "w", "Köln");
        let bild = Bild::neu(&p, &b);
        assert_eq!(bild.ganz("a"), Some(-7));
        assert_eq!(bild.z("f"), None, "keine Zahl → fehlt");
        assert_eq!((bild.text("t").as_str(), bild.text("w").as_str()), ("Spa", "Köln"));
        assert_eq!(Bild::neu(&p, &b[..3]).z("a"), None);
        assert_eq!(Bild::ab(&p, &b, usize::MAX - 1).z("a"), None);
        assert_eq!(Bild::neu(&p, &b[..5]).text("w"), "");
    }
}
