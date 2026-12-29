//! Anzeigen in der VR-Brille (Wunsch 29.12.): dieselben Anzeigen in derselben Anordnung wie über dem Bildschirm, als leicht gewölbte
//! Fläche, die vor dem Fahrer im Cockpit stehen bleibt.
//!
//! * Es läuft über SteamVR. Sein Programmteil wird erst geladen, wenn SteamVR schon läuft – die App startet es nie selbst.
//! * Das Bild ist das eigene Fenster aus anzeigen.rs (Windows-Bildschirmaufnahme nur dieses einen Fensters), nichts aus iRacing.
//! * „Vor mich legen“ richtet die Fläche nach der Blickrichtung aus, waagerecht: Wer den Kopf neigt, bekommt keine schiefe Fläche.
//! * Beendet sich SteamVR, meldet sich dieser Teil ordentlich ab. Die App läuft weiter und verbindet sich beim nächsten Start neu.
//!
//! Funktionen und Reihenfolge der Tabellen: openvr_capi.h v2.5.1 (IVROverlay_027, IVRSystem_022) – ältere Fassung, damit auch ein nicht
//! ganz frisches SteamVR passt. Laden wie openvr_api_public.cpp: openvrpaths.vrpath → bin/vrclient_x64.dll → IVRClientCore_003.

use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use tauri::{AppHandle, State};

/// Lage der Fläche, wie sie die Einstellseite schickt (Meter, Wölbung 0 bis 1 = einmal ganz um den Kopf herum gebogen)
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Lage {
    pub breite: f32,
    pub abstand: f32,
    pub hoehe: f32,
    pub woelbung: f32,
}
impl Default for Lage {
    fn default() -> Self {
        Lage { breite: 2.2, abstand: 1.4, hoehe: -0.05, woelbung: 0.6 }
    }
}
impl Lage {
    /// Jede Zahl bleibt in Grenzen, in denen man die Fläche sehen und wiederfinden kann
    pub fn pruefen(self) -> Lage {
        let s = Lage::default();
        let z = |x: f32, von: f32, bis: f32, sonst: f32| if x.is_finite() { x.clamp(von, bis) } else { sonst };
        Lage { breite: z(self.breite, 0.6, 5.0, s.breite), abstand: z(self.abstand, 0.5, 4.0, s.abstand), hoehe: z(self.hoehe, -1.0, 1.0, s.hoehe), woelbung: z(self.woelbung, 0.0, 1.0, s.woelbung) }
    }
    /// SteamVR rechnet die Wölbung als Anteil eines vollen Kreises: Breite / (2 · π · Radius)
    pub fn kruemmung(&self) -> f32 {
        (self.breite / (std::f32::consts::TAU * self.abstand) * self.woelbung).clamp(0.0, 0.5)
    }
}

/// HmdMatrix34_t: Zeilen x, y, z; Spalten rechts, oben, hinten, Ort
pub type Matrix = [[f32; 4]; 3];

/// Die Fläche steht in Blickrichtung vor dem Kopf, senkrecht, und schaut den Fahrer an
pub fn vor_dich(kopf: &Matrix, l: &Lage) -> Matrix {
    let (mut hx, mut hz) = (kopf[0][2], kopf[2][2]);
    let lang = (hx * hx + hz * hz).sqrt();
    if lang > 0.05 {
        hx /= lang;
        hz /= lang;
    } else {
        // senkrecht nach oben oder unten geschaut: die Oberkante des Kopfes zeigt dann nach vorn oder hinten
        let vz = if kopf[1][2] > 0.0 { -1.0 } else { 1.0 };
        let (ox, oz) = (kopf[0][1] * vz, kopf[2][1] * vz);
        let n = (ox * ox + oz * oz).sqrt().max(1e-6);
        hx = ox / n;
        hz = oz / n;
    }
    [
        [hz, 0.0, hx, kopf[0][3] - hx * l.abstand],
        [0.0, 1.0, 0.0, kopf[1][3] + l.hoehe],
        [-hx, 0.0, hz, kopf[2][3] - hz * l.abstand],
    ]
}

/// Ordner von SteamVR aus openvrpaths.vrpath (steht dort als Liste, der erste vorhandene gilt)
pub fn laufzeit(text: &str) -> Vec<PathBuf> {
    let Ok(v) = serde_json::from_str::<serde_json::Value>(text.trim_start_matches('\u{feff}')) else { return Vec::new() };
    v.get("runtime").and_then(|r| r.as_array()).map(|r| r.iter().filter_map(|x| x.as_str()).filter(|x| !x.is_empty()).map(PathBuf::from).collect()).unwrap_or_default()
}

/// Was die Einstellseite anzeigt
pub const AUS: &str = "aus";
pub const FEHLT: &str = "fehlt";
pub const WARTET: &str = "wartet";
pub const ALT: &str = "alt";
pub const FEHLER: &str = "fehler";
pub const BEREIT: &str = "bereit";
pub const LAEUFT: &str = "laeuft";

static AUFGESETZT: AtomicBool = AtomicBool::new(false);
/// SteamVR ist verbunden und die Brille ist auf: dann bleiben die Anzeigen da, auch wenn am Bildschirm etwas anderes vorne liegt
pub fn aufgesetzt() -> bool {
    AUFGESETZT.load(Ordering::Relaxed)
}

pub struct Vr {
    an: AtomicBool,
    laeuft: AtomicBool,
    mitte: AtomicBool,
    lage: Mutex<Lage>,
    stand: Mutex<&'static str>,
}
impl Default for Vr {
    fn default() -> Self {
        Vr { an: AtomicBool::new(false), laeuft: AtomicBool::new(false), mitte: AtomicBool::new(false), lage: Mutex::new(Lage::default()), stand: Mutex::new(AUS) }
    }
}
impl Vr {
    pub fn an(&self) -> bool {
        self.an.load(Ordering::SeqCst)
    }
    pub fn stand(&self) -> &'static str {
        self.stand.lock().map(|s| *s).unwrap_or(AUS)
    }
    pub fn mitte(&self) {
        self.mitte.store(true, Ordering::SeqCst);
    }
}

/// Ein, aus und Lage der Fläche
#[tauri::command]
pub fn anzeigen_vr(app: AppHandle, s: State<'_, Vr>, an: bool, lage: Lage) {
    if let Ok(mut l) = s.lage.lock() {
        *l = lage.pruefen();
    }
    s.an.store(an, Ordering::SeqCst);
    crate::anzeigen::tasten(&app);
    #[cfg(windows)]
    if an && !s.laeuft.swap(true, Ordering::SeqCst) {
        let _ = std::thread::Builder::new().name("gsra-vr".into()).spawn(move || brille::schleife(&app));
    }
}

/// „Vor mich legen“
#[tauri::command]
pub fn anzeigen_vr_mitte(s: State<'_, Vr>) {
    s.mitte();
}

#[cfg(windows)]
mod brille {
    use super::*;
    use std::ffi::{c_char, c_void, CString};
    use std::time::{Duration, Instant};
    use tauri::Manager;
    use windows::core::{Interface, HSTRING, PCSTR};
    use windows::Graphics::Capture::{Direct3D11CaptureFramePool, GraphicsCaptureItem, GraphicsCaptureSession};
    use windows::Graphics::DirectX::Direct3D11::IDirect3DDevice;
    use windows::Graphics::DirectX::DirectXPixelFormat;
    use windows::Win32::Foundation::{FreeLibrary, HMODULE, HWND};
    use windows::Win32::Graphics::Direct3D::{D3D_DRIVER_TYPE_HARDWARE, D3D_DRIVER_TYPE_UNKNOWN};
    use windows::Win32::Graphics::Direct3D11::{
        D3D11CreateDevice, ID3D11Device, ID3D11DeviceContext, ID3D11Texture2D, D3D11_BIND_RENDER_TARGET, D3D11_BIND_SHADER_RESOURCE, D3D11_CREATE_DEVICE_BGRA_SUPPORT,
        D3D11_RESOURCE_MISC_SHARED, D3D11_SDK_VERSION, D3D11_TEXTURE2D_DESC, D3D11_USAGE_DEFAULT,
    };
    use windows::Win32::Graphics::Dxgi::Common::{DXGI_FORMAT_B8G8R8A8_UNORM, DXGI_SAMPLE_DESC};
    use windows::Win32::Graphics::Dxgi::{CreateDXGIFactory1, IDXGIAdapter, IDXGIDevice, IDXGIFactory1};
    use windows::Win32::System::LibraryLoader::{GetProcAddress, LoadLibraryExW, LOAD_WITH_ALTERED_SEARCH_PATH};
    use windows::Win32::System::WinRT::Direct3D11::{CreateDirect3D11DeviceFromDXGIDevice, IDirect3DDxgiInterfaceAccess};
    use windows::Win32::System::WinRT::Graphics::Capture::IGraphicsCaptureItemInterop;

    // Plätze in den Tabellen (openvr_capi.h v2.5.1)
    const O_FINDEN: usize = 0;
    const O_ANLEGEN: usize = 1;
    const O_WEG: usize = 2;
    const O_MERKMAL: usize = 10;
    const O_BREITE: usize = 21;
    const O_WOELBUNG: usize = 23;
    const O_ORT: usize = 32;
    const O_ZEIGEN: usize = 41;
    const O_VERBERGEN: usize = 42;
    const O_BILD: usize = 58;
    const S_GRAFIKKARTE: usize = 7;
    const S_KOPF: usize = 11;
    const S_AUFGESETZT: usize = 15;
    const S_EREIGNIS: usize = 29;
    const S_ENDE_BESTAETIGEN: usize = 43;
    const MERKMAL_VORMULTIPLIZIERT: i32 = 1 << 21;
    const EREIGNIS_ENDE: u32 = 700;
    const EREIGNIS_SITZ_NEU: u32 = 804;
    /// TrackingUniverseSeated: folgt dem „Neu zentrieren“ von SteamVR
    const SITZEND: i32 = 0;
    const ANWENDUNG_UEBERLAGERUNG: i32 = 2;

    #[repr(C)]
    struct Bildangabe {
        griff: *mut c_void,
        art: i32,
        farbraum: i32,
    }
    #[repr(C)]
    #[derive(Clone, Copy)]
    struct Pose {
        lage: Matrix,
        tempo: [f32; 3],
        drehung: [f32; 3],
        ergebnis: i32,
        gueltig: bool,
        verbunden: bool,
    }
    type Tabelle = *const *const c_void;
    /// Funktion Nr. `i` einer Tabelle. Sicherheit: `T` muss die Signatur aus openvr_capi.h an diesem Platz sein.
    unsafe fn f<T: Copy>(t: Tabelle, i: usize) -> T {
        debug_assert_eq!(std::mem::size_of::<T>(), std::mem::size_of::<*const c_void>());
        unsafe { std::mem::transmute_copy(&*t.add(i)) }
    }

    fn ordner() -> Vec<PathBuf> {
        // Nur im Entwicklungsbau: Probelauf gegen eine Attrappe statt gegen ein echtes SteamVR
        #[cfg(debug_assertions)]
        if let Some(p) = std::env::var_os("GSRA_VR_PROBE") {
            return vec![PathBuf::from(p)];
        }
        let Some(lokal) = std::env::var_os("LOCALAPPDATA") else { return Vec::new() };
        std::fs::read_to_string(PathBuf::from(lokal).join("openvr").join("openvrpaths.vrpath")).map(|t| laufzeit(&t)).unwrap_or_default()
    }
    fn programmteil() -> Option<PathBuf> {
        ordner().into_iter().map(|o| o.join("bin").join("vrclient_x64.dll")).find(|p| p.is_file())
    }

    /// Verbindung zu SteamVR mit der einen Fläche
    struct Verbindung {
        modul: HMODULE,
        kern: *mut Tabelle,
        system: Tabelle,
        flaechen: Tabelle,
        flaeche: u64,
        sichtbar: bool,
    }
    impl Verbindung {
        fn neu(pfad: &std::path::Path) -> Result<Verbindung, &'static str> {
            unsafe {
                let modul = LoadLibraryExW(&HSTRING::from(pfad), None, LOAD_WITH_ALTERED_SEARCH_PATH).map_err(|_| FEHLER)?;
                let abbruch = |g: &'static str| {
                    let _ = FreeLibrary(modul);
                    g
                };
                let Some(fabrik) = GetProcAddress(modul, PCSTR(c"VRClientCoreFactory".as_ptr().cast())) else { return Err(abbruch(ALT)) };
                let fabrik: unsafe extern "system" fn(*const c_char, *mut i32) -> *mut Tabelle = std::mem::transmute(fabrik);
                let mut code = 0i32;
                let kern = fabrik(c"IVRClientCore_003".as_ptr(), &mut code);
                if kern.is_null() {
                    return Err(abbruch(ALT));
                }
                let start: unsafe extern "system" fn(*mut Tabelle, i32, *const c_char) -> i32 = f(*kern, 0);
                if start(kern, ANWENDUNG_UEBERLAGERUNG, std::ptr::null()) != 0 {
                    return Err(abbruch(WARTET));
                }
                let mut v = Verbindung { modul, kern, system: std::ptr::null(), flaechen: std::ptr::null(), flaeche: 0, sichtbar: false };
                v.system = v.schnittstelle(c"FnTable:IVRSystem_022");
                v.flaechen = v.schnittstelle(c"FnTable:IVROverlay_027");
                if v.system.is_null() || v.flaechen.is_null() {
                    return Err(ALT); // Drop meldet ab
                }
                let (schluessel, name) = (CString::new("de.gsra.anzeigen").unwrap_or_default(), CString::new("GSRA").unwrap_or_default());
                let anlegen: unsafe extern "system" fn(*const c_char, *const c_char, *mut u64) -> i32 = f(v.flaechen, O_ANLEGEN);
                if anlegen(schluessel.as_ptr(), name.as_ptr(), &mut v.flaeche) != 0 {
                    let finden: unsafe extern "system" fn(*const c_char, *mut u64) -> i32 = f(v.flaechen, O_FINDEN);
                    if finden(schluessel.as_ptr(), &mut v.flaeche) != 0 {
                        return Err(FEHLER);
                    }
                }
                let merkmal: unsafe extern "system" fn(u64, i32, bool) -> i32 = f(v.flaechen, O_MERKMAL);
                merkmal(v.flaeche, MERKMAL_VORMULTIPLIZIERT, true);
                Ok(v)
            }
        }
        unsafe fn schnittstelle(&self, name: &std::ffi::CStr) -> Tabelle {
            unsafe {
                let holen: unsafe extern "system" fn(*mut Tabelle, *const c_char, *mut i32) -> Tabelle = f(*self.kern, 3);
                let mut code = 0i32;
                let t = holen(self.kern, name.as_ptr(), &mut code);
                if code == 0 { t } else { std::ptr::null() }
            }
        }
        /// (SteamVR beendet sich, Sitzposition neu gesetzt)
        fn ereignisse(&self) -> (bool, bool) {
            let (mut ende, mut neu) = (false, false);
            unsafe {
                let naechstes: unsafe extern "system" fn(*mut u64, u32) -> bool = f(self.system, S_EREIGNIS);
                // VREvent_t: 64 Byte, vorne die Art als u32; höchstens 64 auf einmal, damit nichts hängen kann
                for _ in 0..64 {
                    let mut e = [0u64; 16];
                    if !naechstes(e.as_mut_ptr(), 64) {
                        break;
                    }
                    match (e[0] & 0xffff_ffff) as u32 {
                        EREIGNIS_ENDE => ende = true,
                        EREIGNIS_SITZ_NEU => neu = true,
                        _ => {}
                    }
                }
                if ende {
                    let bestaetigen: unsafe extern "system" fn() = f(self.system, S_ENDE_BESTAETIGEN);
                    bestaetigen();
                }
            }
            (ende, neu)
        }
        fn kopf(&self) -> Option<Matrix> {
            unsafe {
                let holen: unsafe extern "system" fn(i32, f32, *mut Pose, u32) = f(self.system, S_KOPF);
                let mut p = Pose { lage: [[0.0; 4]; 3], tempo: [0.0; 3], drehung: [0.0; 3], ergebnis: 0, gueltig: false, verbunden: false };
                holen(SITZEND, 0.0, &mut p, 1);
                (p.gueltig && p.lage.iter().flatten().all(|x| x.is_finite())).then_some(p.lage)
            }
        }
        /// 1 = wird benutzt, 2 = gerade eben noch
        fn getragen(&self) -> bool {
            unsafe {
                let holen: unsafe extern "system" fn(u32) -> i32 = f(self.system, S_AUFGESETZT);
                matches!(holen(0), 1 | 2)
            }
        }
        fn grafikkarte(&self) -> i32 {
            unsafe {
                let holen: unsafe extern "system" fn(*mut i32) = f(self.system, S_GRAFIKKARTE);
                let mut nr = -1;
                holen(&mut nr);
                nr
            }
        }
        fn hinlegen(&self, kopf: &Matrix, l: &Lage) {
            unsafe {
                let zahl = |i| f::<unsafe extern "system" fn(u64, f32) -> i32>(self.flaechen, i);
                zahl(O_BREITE)(self.flaeche, l.breite);
                zahl(O_WOELBUNG)(self.flaeche, l.kruemmung());
                let ort: unsafe extern "system" fn(u64, i32, *const Matrix) -> i32 = f(self.flaechen, O_ORT);
                ort(self.flaeche, SITZEND, &vor_dich(kopf, l));
            }
        }
        fn bild(&self, t: &ID3D11Texture2D) -> bool {
            let b = Bildangabe { griff: t.as_raw(), art: 0, farbraum: 0 };
            unsafe {
                let setzen: unsafe extern "system" fn(u64, *const Bildangabe) -> i32 = f(self.flaechen, O_BILD);
                setzen(self.flaeche, &b) == 0
            }
        }
        fn zeigen(&mut self, an: bool) {
            if self.sichtbar == an {
                return;
            }
            unsafe {
                let ruf: unsafe extern "system" fn(u64) -> i32 = f(self.flaechen, if an { O_ZEIGEN } else { O_VERBERGEN });
                ruf(self.flaeche);
            }
            self.sichtbar = an;
        }
    }
    impl Drop for Verbindung {
        fn drop(&mut self) {
            unsafe {
                if self.flaeche != 0 {
                    let weg: unsafe extern "system" fn(u64) -> i32 = f(self.flaechen, O_WEG);
                    weg(self.flaeche);
                }
                let aufraeumen: unsafe extern "system" fn(*mut Tabelle) = f(*self.kern, 1);
                aufraeumen(self.kern);
                let _ = FreeLibrary(self.modul);
            }
        }
    }

    /// Laufende Aufnahme des eigenen Fensters, auf der Grafikkarte der Brille
    struct Aufnahme {
        fenster: isize,
        geraet: ID3D11Device,
        kontext: ID3D11DeviceContext,
        winrt: IDirect3DDevice,
        vorrat: Direct3D11CaptureFramePool,
        sitzung: GraphicsCaptureSession,
        groesse: (i32, i32),
        eigen: Option<ID3D11Texture2D>,
    }
    impl Aufnahme {
        fn neu(fenster: isize, karte: i32) -> windows::core::Result<Aufnahme> {
            unsafe {
                let adapter: Option<IDXGIAdapter> = u32::try_from(karte).ok().and_then(|n| CreateDXGIFactory1::<IDXGIFactory1>().ok()?.EnumAdapters(n).ok());
                let (mut geraet, mut kontext) = (None, None);
                let art = if adapter.is_some() { D3D_DRIVER_TYPE_UNKNOWN } else { D3D_DRIVER_TYPE_HARDWARE };
                D3D11CreateDevice(adapter.as_ref(), art, HMODULE::default(), D3D11_CREATE_DEVICE_BGRA_SUPPORT, None, D3D11_SDK_VERSION, Some(&mut geraet), None, Some(&mut kontext))?;
                let (geraet, kontext) = (geraet.ok_or_else(windows::core::Error::empty)?, kontext.ok_or_else(windows::core::Error::empty)?);
                let winrt: IDirect3DDevice = CreateDirect3D11DeviceFromDXGIDevice(&geraet.cast::<IDXGIDevice>()?)?.cast()?;
                let ding: GraphicsCaptureItem = windows::core::factory::<GraphicsCaptureItem, IGraphicsCaptureItemInterop>()?.CreateForWindow(HWND(fenster as *mut c_void))?;
                let g = ding.Size()?;
                let vorrat = Direct3D11CaptureFramePool::CreateFreeThreaded(&winrt, DirectXPixelFormat::B8G8R8A8UIntNormalized, 2, g)?;
                let sitzung = vorrat.CreateCaptureSession(&ding)?;
                // Der Mauszeiger kommt beim Verschieben groß aus dem Fenster selbst; den gelben Aufnahmerahmen gibt es nur vor Windows 11
                let _ = sitzung.SetIsCursorCaptureEnabled(false);
                let _ = sitzung.SetIsBorderRequired(false);
                sitzung.StartCapture()?;
                Ok(Aufnahme { fenster, geraet, kontext, winrt, vorrat, sitzung, groesse: (g.Width, g.Height), eigen: None })
            }
        }
        /// Das neueste Bild, falls es ein neues gibt – kopiert, denn das der Aufnahme gehört Windows
        fn neuestes(&mut self) -> Option<&ID3D11Texture2D> {
            let mut bild = None;
            while let Ok(b) = self.vorrat.TryGetNextFrame() {
                bild = Some(b);
            }
            let bild = bild?;
            let g = bild.ContentSize().ok()?;
            if (g.Width, g.Height) != self.groesse && g.Width > 0 && g.Height > 0 {
                self.groesse = (g.Width, g.Height);
                self.eigen = None;
                self.vorrat.Recreate(&self.winrt, DirectXPixelFormat::B8G8R8A8UIntNormalized, 2, g).ok()?;
                return None; // das nächste Bild hat die neue Größe
            }
            unsafe {
                let quelle: ID3D11Texture2D = bild.Surface().ok()?.cast::<IDirect3DDxgiInterfaceAccess>().ok()?.GetInterface().ok()?;
                let mut d = D3D11_TEXTURE2D_DESC::default();
                quelle.GetDesc(&mut d);
                if self.eigen.is_none() {
                    let neu = D3D11_TEXTURE2D_DESC {
                        Width: d.Width, Height: d.Height, MipLevels: 1, ArraySize: 1, Format: DXGI_FORMAT_B8G8R8A8_UNORM, SampleDesc: DXGI_SAMPLE_DESC { Count: 1, Quality: 0 }, Usage: D3D11_USAGE_DEFAULT,
                        BindFlags: (D3D11_BIND_SHADER_RESOURCE.0 | D3D11_BIND_RENDER_TARGET.0) as u32, CPUAccessFlags: 0, MiscFlags: D3D11_RESOURCE_MISC_SHARED.0 as u32,
                    };
                    self.geraet.CreateTexture2D(&neu, None, Some(&mut self.eigen)).ok()?;
                }
                let ziel = self.eigen.as_ref()?;
                self.kontext.CopyResource(ziel, &quelle);
                self.kontext.Flush();
            }
            self.eigen.as_ref()
        }
    }
    impl Drop for Aufnahme {
        fn drop(&mut self) {
            let _ = self.sitzung.Close();
            let _ = self.vorrat.Close();
        }
    }

    pub fn schleife(app: &AppHandle) {
        let s = app.state::<Vr>();
        let melden = |x: &'static str| {
            if let Ok(mut a) = s.stand.lock() {
                *a = x;
            }
        };
        let mut nachsehen: Option<Instant> = None;
        let mut verbindung: Option<Verbindung> = None;
        let mut aufnahme: Option<Aufnahme> = None;
        let (mut kopf, mut gelegt): (Option<Matrix>, Option<(Matrix, Lage)>) = (None, None);
        let mut aufnahme_ab = Instant::now();
        while s.an() && app.get_window("main").is_some() {
            let Some(v) = verbindung.as_mut() else {
                if nachsehen.is_none_or(|t| t.elapsed() >= Duration::from_secs(3)) {
                    nachsehen = Some(Instant::now());
                    match programmteil() {
                        None => melden(FEHLT),
                        Some(_) if crate::simulation::pids(&["vrserver.exe"]).is_empty() => melden(WARTET),
                        Some(p) => match Verbindung::neu(&p) {
                            Ok(v) => {
                                verbindung = Some(v);
                                (kopf, gelegt) = (None, None);
                                melden(BEREIT);
                                continue;
                            }
                            Err(grund) => melden(grund),
                        },
                    }
                }
                std::thread::sleep(Duration::from_millis(300));
                continue;
            };
            let (ende, sitz_neu) = v.ereignisse();
            if ende {
                aufnahme = None;
                verbindung = None;
                AUFGESETZT.store(false, Ordering::Relaxed);
                melden(WARTET);
                // SteamVR braucht einen Moment, bis es wirklich weg ist – sonst verbände sich die App mit dem sterbenden Programm
                nachsehen = Some(Instant::now() + Duration::from_secs(10));
                continue;
            }
            let getragen = v.getragen();
            AUFGESETZT.store(getragen, Ordering::Relaxed);
            if s.mitte.swap(false, Ordering::SeqCst) || sitz_neu {
                kopf = None;
            }
            if kopf.is_none() && getragen {
                kopf = v.kopf();
            }
            let lage = s.lage.lock().map(|l| *l).unwrap_or_default();
            if let Some(k) = kopf {
                if gelegt != Some((k, lage)) {
                    v.hinlegen(&k, &lage);
                    gelegt = Some((k, lage));
                }
            }
            let fenster = if crate::anzeigen::offen() { crate::anzeigen::griff() } else { 0 };
            if aufnahme.as_ref().is_some_and(|a| a.fenster != fenster) {
                aufnahme = None;
                v.zeigen(false);
                melden(BEREIT);
            }
            if fenster != 0 && aufnahme.is_none() && Instant::now() >= aufnahme_ab {
                match Aufnahme::neu(fenster, v.grafikkarte()) {
                    Ok(a) => aufnahme = Some(a),
                    Err(_) => {
                        melden(FEHLER);
                        aufnahme_ab = Instant::now() + Duration::from_secs(5);
                    }
                }
            }
            if let Some(a) = aufnahme.as_mut() {
                if let Some(t) = a.neuestes() {
                    if v.bild(t) && kopf.is_some() {
                        v.zeigen(true);
                        melden(LAEUFT);
                    }
                }
            }
            std::thread::sleep(Duration::from_millis(if aufnahme.is_some() { 11 } else { 200 }));
        }
        drop(aufnahme);
        drop(verbindung);
        AUFGESETZT.store(false, Ordering::Relaxed);
        melden(AUS);
        s.laeuft.store(false, Ordering::SeqCst);
    }

    #[cfg(test)]
    mod tests {
        use super::*;
        #[test]
        fn groessen_wie_in_der_kopfdatei() {
            assert_eq!(std::mem::size_of::<Pose>(), 80);
            assert_eq!(std::mem::size_of::<Bildangabe>(), 16);
            assert_eq!(std::mem::size_of::<Matrix>(), 48);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    fn nah(a: f32, b: f32) -> bool {
        (a - b).abs() < 1e-4
    }
    /// Kopf an einem Ort, um `grad` nach links gedreht und um `neigung` nach vorn geneigt
    fn kopf(grad: f32, neigung: f32) -> Matrix {
        let (s, c) = grad.to_radians().sin_cos();
        let (n, m) = (-neigung.to_radians()).sin_cos();
        [[c, s * n, s * m, 0.1], [0.0, m, -n, 1.2], [-s, c * n, c * m, 0.3]]
    }

    #[test]
    fn flaeche_steht_senkrecht_in_blickrichtung() {
        let l = Lage { breite: 2.0, abstand: 1.5, hoehe: 0.2, woelbung: 0.5 };
        let g = vor_dich(&kopf(0.0, 0.0), &l);
        assert!(nah(g[0][3], 0.1) && nah(g[1][3], 1.4) && nah(g[2][3], 0.3 - 1.5));
        // nach links geschaut (90 Grad): die Fläche liegt links (−x), ihre Vorderseite schaut zurück zum Kopf
        let g = vor_dich(&kopf(90.0, 0.0), &l);
        assert!(nah(g[0][3], 0.1 - 1.5) && nah(g[2][3], 0.3) && nah(g[0][2], 1.0));
        // geneigter Kopf: gleiche Richtung, gleiche Höhe, nichts schief
        for n in [-60.0, -20.0, 35.0, 80.0] {
            let g = vor_dich(&kopf(30.0, n), &l);
            let gerade = vor_dich(&kopf(30.0, 0.0), &l);
            for z in 0..3 {
                for s in 0..4 {
                    assert!(nah(g[z][s], gerade[z][s]), "Neigung {n}: {g:?} {gerade:?}");
                }
            }
            assert_eq!(g[1][..3], [0.0, 1.0, 0.0]);
        }
        // senkrecht nach unten geschaut: weiter eine brauchbare Richtung
        let g = vor_dich(&kopf(0.0, 90.0), &l);
        assert!(nah(g[2][3], 0.3 - 1.5) && g.iter().flatten().all(|x| x.is_finite()), "{g:?}");
    }

    #[test]
    fn lage_bleibt_in_grenzen() {
        assert_eq!(Lage { breite: f32::NAN, abstand: 0.0, hoehe: 9.0, woelbung: -1.0 }.pruefen(), Lage { breite: 2.2, abstand: 0.5, hoehe: 1.0, woelbung: 0.0 });
        let l = Lage { breite: 3.0, abstand: 1.0, hoehe: 0.0, woelbung: 1.0 };
        assert!(nah(l.kruemmung(), 3.0 / std::f32::consts::TAU));
        assert_eq!(Lage { woelbung: 0.0, ..l }.kruemmung(), 0.0);
        let von_der_seite: Lage = serde_json::from_str(r#"{"breite":2,"abstand":1.5,"hoehe":-0.1,"woelbung":0.6}"#).unwrap();
        assert_eq!(von_der_seite.breite, 2.0);
    }

    #[test]
    fn ordner_von_steamvr() {
        assert_eq!(laufzeit("{\"config\":[\"C:\\\\x\"],\"runtime\":[\"C:\\\\Steam\\\\SteamVR\",\"\"],\"version\":1}"), vec![PathBuf::from("C:\\Steam\\SteamVR")]);
        assert_eq!(laufzeit("\u{feff}{\"runtime\":[\"D:/SteamVR\"]}").len(), 1);
        for kaputt in ["", "[]", "{}", "{\"runtime\":\"x\"}", "{\"runtime\":[1,null]}"] {
            assert!(laufzeit(kaputt).is_empty(), "{kaputt}");
        }
    }
}
