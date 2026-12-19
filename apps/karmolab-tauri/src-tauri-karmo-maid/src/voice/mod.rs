//! KarmoVoice: KarmoMaid 안의 TTS 마이크, 사운드보드, 사운드 휠
//!
//! - 창 둘: 입력 바 `karmo-voice` (서버 `/karmo-voice`), 휠 `karmo-voice-wheel` (서버 `/karmo-voice/wheel`)
//! - 소리는 `audio::Engine` 이 가상 케이블 (디코 마이크) 과 내 귀로 냄
//! - 목록, 설정, 글을 소리로 만드는 일은 서버 (`packages/karmo-maid/src/karmo-voice`)
//! - 단축키: Ctrl+Shift+Space 입력, 1~9 사운드, 0 전부 정지, M 마이크, B 메뉴, ` 휠. 휠 버튼 꾹 누르기도 휠
//! - 정본 문서 `memo/systems/karmo-maid.md` 의 KarmoVoice 절

pub mod audio;
pub mod decode;
pub mod input;
pub mod wheel;

use std::sync::atomic::{AtomicBool, AtomicIsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{Code, Modifiers, Shortcut};

pub const BAR: &str = "karmo-voice";
pub const WHEEL: &str = "karmo-voice-wheel";
/// 휠 창 크기 (논리 px)
const WHEEL_SIZE: f64 = 340.0;
/// 휠 가운데 취소 반지름 (논리 px)
const WHEEL_DEAD: f64 = 34.0;
/// 휠 버튼을 이만큼 누르고 있으면 휠, 짧으면 원래 클릭
const HOLD: Duration = Duration::from_millis(180);
/// 휠이 떠 있을 수 있는 가장 긴 시간
const WHEEL_MAX: Duration = Duration::from_secs(10);

/// 휠 한 칸. 화면이 서버 목록에서 만들어 넘김
#[derive(Clone, Debug, serde::Deserialize, serde::Serialize)]
pub struct WheelItem {
    pub path: String,
    pub gain: f32,
    pub name: String,
    pub emoji: String,
}

/// 화면이 넘기는 설정 전체
#[derive(Clone, Debug, serde::Deserialize)]
pub struct VoiceSettings {
    pub audio: audio::AudioConfig,
    pub mid_wheel: bool,
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum WheelSource {
    Mouse,
    Key,
}

pub struct VoiceState {
    engine: audio::Engine,
    wheel_items: Mutex<Vec<WheelItem>>,
    /// 입력칸을 쓰기 전 앞에 있던 창
    previous: AtomicIsize,
    wheel_open: AtomicBool,
    wheel_key_held: AtomicBool,
}

impl VoiceState {
    pub fn new() -> Self {
        Self {
            engine: audio::Engine::new(),
            wheel_items: Mutex::new(Vec::new()),
            previous: AtomicIsize::new(0),
            wheel_open: AtomicBool::new(false),
            wheel_key_held: AtomicBool::new(false),
        }
    }
}

/// 장치 목록, 설정, 재생은 수 초 걸릴 수 있어 메인 스레드 밖에서
#[tauri::command(async)]
pub fn voice_devices() -> audio::Devices {
    audio::Engine::devices()
}

#[tauri::command(async)]
pub fn voice_configure(settings: VoiceSettings, state: tauri::State<Arc<VoiceState>>) -> Result<(), String> {
    input::MIDDLE_ENABLED.store(settings.mid_wheel, Ordering::Relaxed);
    state.engine.configure(settings.audio)
}

#[tauri::command(async)]
pub fn voice_play(request: audio::PlayRequest, state: tauri::State<Arc<VoiceState>>) -> Result<u64, String> {
    state.engine.play(request)
}

#[tauri::command]
pub fn voice_stop_all(state: tauri::State<Arc<VoiceState>>) {
    state.engine.stop_all();
}

#[tauri::command]
pub fn voice_level(state: tauri::State<Arc<VoiceState>>) -> f32 {
    state.engine.level()
}

#[tauri::command]
pub fn voice_set_wheel(items: Vec<WheelItem>, state: tauri::State<Arc<VoiceState>>) {
    if let Ok(mut guard) = state.wheel_items.lock() {
        *guard = items.into_iter().take(8).collect();
    }
}

/// 입력칸으로 포커스 가져오기. 앞 창을 기억해 두고 나중에 돌려줌
#[tauri::command]
pub fn voice_focus(app: AppHandle) {
    focus_bar(&app);
}

/// 앞 창 돌려주기 (말한 뒤, Esc)
#[tauri::command]
pub fn voice_release(state: tauri::State<Arc<VoiceState>>) {
    let previous = state.previous.swap(0, Ordering::Relaxed);
    input::restore_foreground(previous);
}

pub fn focus_bar(app: &AppHandle) {
    let Some(bar) = app.get_webview_window(BAR) else { return };
    let state = app.state::<Arc<VoiceState>>();
    let front = input::foreground();
    let own = bar.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    if front != own {
        state.previous.store(front, Ordering::Relaxed);
    }
    let _ = bar.show();
    let _ = bar.set_focus();
    let _ = bar.emit("karmo-voice://key", "focus");
}

/// KarmoVoice 단축키 목록. 메인 단축키 처리기에서 같이 등록
pub fn shortcuts() -> Vec<Shortcut> {
    let m = Some(Modifiers::CONTROL | Modifiers::SHIFT);
    let mut list = vec![
        Shortcut::new(m, Code::Space),
        Shortcut::new(m, Code::Digit0),
        Shortcut::new(m, Code::KeyM),
        Shortcut::new(m, Code::KeyB),
        Shortcut::new(m, Code::Backquote),
    ];
    for code in [
        Code::Digit1, Code::Digit2, Code::Digit3, Code::Digit4, Code::Digit5,
        Code::Digit6, Code::Digit7, Code::Digit8, Code::Digit9,
    ] {
        list.push(Shortcut::new(m, code));
    }
    list
}

/// 단축키 하나 처리. KarmoVoice 것이 아니면 false
pub fn on_shortcut(app: &AppHandle, shortcut: &Shortcut, pressed: bool) -> bool {
    if !shortcut.mods.contains(Modifiers::CONTROL | Modifiers::SHIFT) || shortcut.mods.contains(Modifiers::ALT) {
        return false;
    }
    let state = app.state::<Arc<VoiceState>>();
    let emit = |name: String| {
        if let Some(bar) = app.get_webview_window(BAR) {
            let _ = bar.emit("karmo-voice://key", name);
        }
    };
    match shortcut.key {
        Code::Backquote => {
            if pressed {
                state.wheel_key_held.store(true, Ordering::Relaxed);
                open_wheel(app, WheelSource::Key);
            } else {
                state.wheel_key_held.store(false, Ordering::Relaxed);
            }
            true
        }
        _ if !pressed => matches!(
            shortcut.key,
            Code::Space | Code::Digit0 | Code::KeyM | Code::KeyB
                | Code::Digit1 | Code::Digit2 | Code::Digit3 | Code::Digit4 | Code::Digit5
                | Code::Digit6 | Code::Digit7 | Code::Digit8 | Code::Digit9
        ),
        Code::Space => {
            focus_bar(app);
            true
        }
        Code::Digit0 => {
            state.engine.stop_all();
            emit("stop".into());
            true
        }
        Code::KeyM => {
            emit("mic".into());
            true
        }
        Code::KeyB => {
            emit("menu".into());
            true
        }
        key => {
            let digit = match key {
                Code::Digit1 => 1, Code::Digit2 => 2, Code::Digit3 => 3, Code::Digit4 => 4, Code::Digit5 => 5,
                Code::Digit6 => 6, Code::Digit7 => 7, Code::Digit8 => 8, Code::Digit9 => 9,
                _ => return false,
            };
            emit(format!("slot:{digit}"));
            true
        }
    }
}

/// 휠 열기. 커서 가운데, 활성화 없이. 손을 뗄 때까지 칸을 좇고 떼면 재생
fn open_wheel(app: &AppHandle, source: WheelSource) {
    let state = app.state::<Arc<VoiceState>>().inner().clone();
    if state.wheel_open.swap(true, Ordering::Relaxed) {
        return;
    }
    let items = state.wheel_items.lock().map(|g| g.clone()).unwrap_or_default();
    let Some(window) = app.get_webview_window(WHEEL) else {
        state.wheel_open.store(false, Ordering::Relaxed);
        return;
    };
    let Some((cx, cy)) = input::cursor() else {
        state.wheel_open.store(false, Ordering::Relaxed);
        return;
    };
    let hwnd = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
    let scale = input::scale_of(hwnd);
    let size = (WHEEL_SIZE * scale).round() as i32;
    let names: Vec<_> = items.iter().map(|i| serde_json::json!({ "name": i.name, "emoji": i.emoji })).collect();
    let _ = window.emit("karmo-voice://wheel", serde_json::json!({ "open": true, "items": names, "sel": null }));
    input::show_centered_no_activate(hwnd, cx, cy, size, size);

    let app = app.clone();
    std::thread::spawn(move || {
        let mut sel: Option<usize> = None;
        let opened_at = Instant::now();
        loop {
            std::thread::sleep(Duration::from_millis(16));
            let held = match source {
                WheelSource::Mouse => input::MIDDLE_DOWN.load(Ordering::Relaxed),
                WheelSource::Key => state.wheel_key_held.load(Ordering::Relaxed),
            };
            if let Some((x, y)) = input::cursor() {
                let next = wheel::cell((x - cx) as f64 / scale, (y - cy) as f64 / scale, items.len(), WHEEL_DEAD);
                if next != sel {
                    sel = next;
                    let _ = window.emit("karmo-voice://wheel", serde_json::json!({ "open": true, "items": names, "sel": sel }));
                }
            }
            // 훅이 떼였거나 Up 을 놓친 경우 대비 상한 10초
            if !held || opened_at.elapsed() > WHEEL_MAX {
                break;
            }
        }
        input::hide(hwnd);
        let _ = window.emit("karmo-voice://wheel", serde_json::json!({ "open": false }));
        state.wheel_open.store(false, Ordering::Relaxed);
        let played = sel.and_then(|i| items.get(i)).cloned();
        if let Some(bar) = app.get_webview_window(BAR) {
            let _ = bar.emit("karmo-voice://wheel-picked", played.as_ref().map(|i| i.name.clone()));
        }
        if let Some(item) = played {
            let _ = state.engine.play(audio::PlayRequest {
                path: item.path,
                gain: item.gain,
                preview: false,
                effect: "없음".into(),
                normalize: true,
                trim: true,
            });
        }
    });
}

/// 몸 창 주소 (`http://localhost:4620/?full=1` 처럼 쿼리가 붙음) 에서 서버 자리만 따고 KarmoVoice 경로를 붙임.
/// 문자열로 이어 붙였더니 `?full=1/karmo-voice` 가 되어 바 창이 몸 화면을 한 번 더 띄웠음 (0.3.1, 2026-12-20)
fn voice_url(base: &str, path: &str) -> Result<tauri::Url, String> {
    let mut url: tauri::Url = base.parse().map_err(|e| format!("KarmoVoice 주소를 못 읽었다: {e}"))?;
    url.set_path(path);
    url.set_query(None);
    url.set_fragment(None);
    Ok(url)
}

/// 창 둘 만들고, 휠 버튼 감지와 막대 갱신 시작
pub fn setup(app: &AppHandle, base: &str) -> Result<(), Box<dyn std::error::Error>> {
    let bar_url = voice_url(base, "/karmo-voice")?;
    let wheel_url = voice_url(base, "/karmo-voice/wheel")?;

    let bar = WebviewWindowBuilder::new(app, BAR, WebviewUrl::External(bar_url))
        .title("KarmoVoice")
        .inner_size(600.0, 92.0)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .resizable(false)
        .visible(false)
        .build()?;
    // 화면이 설정 (자리) 을 읽고 스스로 보임
    let _ = bar;

    WebviewWindowBuilder::new(app, WHEEL, WebviewUrl::External(wheel_url))
        .title("KarmoVoice 휠")
        .inner_size(WHEEL_SIZE, WHEEL_SIZE)
        .decorations(false)
        .transparent(true)
        .always_on_top(true)
        .skip_taskbar(true)
        .shadow(false)
        .resizable(false)
        .focused(false)
        .visible(false)
        .build()
        .and_then(|w| w.set_ignore_cursor_events(true).map(|_| w))?;

    // 휠 버튼: 꾹 누르면 휠, 짧은 톡은 원래 클릭으로 돌려줌
    let (tx, rx) = std::sync::mpsc::channel();
    if !input::start_mouse_hook(tx) {
        eprintln!("[KarmoVoice] 휠 버튼 감지를 못 켰다");
    }
    let handle = app.clone();
    std::thread::spawn(move || {
        let mut down_at: Option<Instant> = None;
        loop {
            let timeout = down_at.map(|t| HOLD.saturating_sub(t.elapsed())).unwrap_or(Duration::from_secs(3600));
            match rx.recv_timeout(timeout) {
                Ok(input::MouseEvent::MiddleDown) => down_at = Some(Instant::now()),
                Ok(input::MouseEvent::MiddleUp) => {
                    if down_at.take().is_some() {
                        input::replay_middle_click();
                    }
                }
                Err(std::sync::mpsc::RecvTimeoutError::Timeout) => {
                    // 아직 누르는 중일 때만 휠. 막 뗀 참이면 뒤이어 올 Up 이 원래 클릭으로 돌려줌
                    if down_at.is_some() && input::MIDDLE_DOWN.load(Ordering::Relaxed) {
                        down_at = None;
                        let h = handle.clone();
                        let _ = handle.run_on_main_thread(move || open_wheel(&h, WheelSource::Mouse));
                    }
                }
                Err(std::sync::mpsc::RecvTimeoutError::Disconnected) => break,
            }
        }
    });

    // 디코 입력 막대. 바가 보일 때만 보냄
    let handle = app.clone();
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(60));
        let Some(bar) = handle.get_webview_window(BAR) else { continue };
        if !bar.is_visible().unwrap_or(false) {
            continue;
        }
        let state = handle.state::<Arc<VoiceState>>();
        let _ = bar.emit("karmo-voice://level", state.engine.level());
    });
    Ok(())
}


/// KarmoMaid 트레이 아이콘. 왼클릭은 Maid 메뉴 판, 우클릭 메뉴는 메뉴 판, KarmoVoice, 끝내기
pub fn tray(app: &AppHandle) -> tauri::Result<()> {
    use tauri::menu::{Menu, MenuItem};
    use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
    let maid = MenuItem::with_id(app, "maid", "KarmoMaid 메뉴", true, None::<&str>)?;
    let open = MenuItem::with_id(app, "voice", "KarmoVoice", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "KarmoMaid 끝내기", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&maid, &open, &quit])?;
    let icon = tauri::image::Image::from_bytes(include_bytes!("../../icons/tray.png"))?;
    TrayIconBuilder::with_id("karmo-maid")
        .icon(icon)
        .tooltip("KarmoMaid")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "maid" => open_maid_menu(app),
            "voice" => focus_bar(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                open_maid_menu(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

/// Maid 창에 메뉴 판을 열라고 알림. 판은 몸 (아이콘 모드면 아이콘) 옆에 뜸
fn open_maid_menu(app: &AppHandle) {
    use tauri::Emitter;
    if let Err(e) = app.emit_to("karmo-maid", "karmo-maid://open-menu", ()) {
        eprintln!("[KarmoMaid] 메뉴 판 알림 실패: {e}");
    }
}
#[cfg(test)]
mod url_tests {
    use super::voice_url;

    #[test]
    fn voice_url_drops_the_body_query() {
        assert_eq!(voice_url("http://localhost:4620/?full=1", "/karmo-voice").unwrap().as_str(), "http://localhost:4620/karmo-voice");
        assert_eq!(voice_url("http://localhost:4620", "/karmo-voice/wheel").unwrap().as_str(), "http://localhost:4620/karmo-voice/wheel");
        assert_eq!(voice_url("http://127.0.0.1:4699/x?a=1&full=1#y", "/karmo-voice").unwrap().as_str(), "http://127.0.0.1:4699/karmo-voice");
    }
}
