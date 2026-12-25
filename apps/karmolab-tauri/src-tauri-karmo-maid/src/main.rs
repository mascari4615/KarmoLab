// 동반자 창 — 배경이 뚫려 있고, 창틀이 없고, 늘 위에 떠 있는 창 하나.
//
// 하는 일은 그것뿐이다. 인격·기억·목소리는 전부 `packages/karmo-maid` 이 갖고 있고,
// 이 창은 그 화면을 불러다 화면 위에 얹기만 한다.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod voice;

use std::sync::Arc;
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

/// 창에서 「눌러야 하는 자리」. 화면이 알려준 값을 여기 담아 둔다.
struct HitArea(std::sync::Mutex<Vec<(f64, f64, f64, f64)>>);

/// 몸을 끄는 중인지. 끄는 중 커서가 다른 모니터로 넘어가면 창을 그 모니터로 옮김
struct Dragging(std::sync::atomic::AtomicBool);

/// 커서 자리를 화면에 알릴지. 커서를 따라다니는 마법이 걸려 있는 동안만 켜짐
struct WatchCursor(std::sync::atomic::AtomicBool);

/**
 * 화면이 「여기는 눌러야 한다」고 알려주는 자리.
 *
 * 배경이 뚫린 창은 보이지 않아도 창이라, 그 위를 지나는 클릭을 전부 삼킨다 — 뒤에 있는
 * 프로그램을 못 누른다. 그렇다고 통째로 통과시키면 얘한테도 말을 못 건다.
 * 그래서 눌러야 하는 자리만 화면이 알려주고, 커서가 거기 있을 때만 창이 클릭을 받는다.
 */
#[tauri::command]
fn set_hit_areas(areas: Vec<(f64, f64, f64, f64)>, state: tauri::State<HitArea>) {
    if let Ok(mut guard) = state.0.lock() {
        // 있다가 없어지거나 처음 생길 때만 알린다. 「알려주고 있나」를 밖에서 확인할 수 있어야 한다.
        // 개수가 바뀔 때마다 적으면 마법이 걸려 있는 동안 기록 파일이 하루 백 MB 씩 불어난다
        if guard.is_empty() != areas.is_empty() {
            eprintln!("[창] 누를 자리 {}개: {:?}", areas.len(), areas);
        }
        *guard = areas;
    }
}

/**
 * 그냥 끈다.
 *
 * 창을 닫는 정식 길이 막히면(권한·시점 문제) 닫기 단추가 아무 일도 안 한 것처럼 보인다.
 * 실제로 그랬다. 눌렀는데 안 꺼지는 것보다 나쁜 건 없으므로 확실한 길을 하나 더 둔다.
 */
#[tauri::command]
fn set_dragging(on: bool, state: tauri::State<Dragging>) {
    state.0.store(on, std::sync::atomic::Ordering::Relaxed);
}

/// 클릭을 통과시키는 동안 화면은 마우스 움직임을 못 받음. 켜 두면 아래 고리가 커서 자리를 알려 줌
#[tauri::command]
fn watch_cursor(on: bool, state: tauri::State<WatchCursor>) {
    state.0.store(on, std::sync::atomic::Ordering::Relaxed);
}

/**
 * 창이 어느 모니터 작업 영역과도 정확히 맞지 않으면 다시 맞춤.
 *
 * 창 가운데가 든 모니터, 없으면 (그 모니터를 뺐음) 주 모니터. 이미 맞으면 아무것도 안 함
 */
fn refit_if_layout_changed(window: &tauri::WebviewWindow) {
    let (Ok(origin), Ok(size), Ok(monitors)) =
        (window.outer_position(), window.outer_size(), window.available_monitors())
    else {
        return;
    };
    let current = (origin.x, origin.y, size.width as i32, size.height as i32);
    let areas: Vec<Rect> = monitors.iter().map(work_rect).collect();
    if areas.contains(&current) {
        return;
    }
    let target = containing(current, &areas)
        .and_then(|i| monitors.get(i).cloned())
        .or_else(|| window.primary_monitor().ok().flatten());
    if let Some(target) = target {
        eprintln!("[창] 모니터 구성 바뀜, 다시 맞춤: {:?} -> {:?}", current, work_rect(&target));
        let _ = fit_to(window, &target);
    }
}

fn work_rect(m: &tauri::Monitor) -> Rect {
    let a = m.work_area();
    (a.position.x, a.position.y, a.size.width as i32, a.size.height as i32)
}

/// 창 가운데가 든 영역의 번호
fn containing(current: Rect, areas: &[Rect]) -> Option<usize> {
    let (cx, cy) = (current.0 + current.2 / 2, current.1 + current.3 / 2);
    areas.iter().position(|&(l, t, w, h)| cx >= l && cx < l + w && cy >= t && cy < t + h)
}

/// 커서 (물리 px), 창 원점 (물리 px), 배율
#[cfg(windows)]
fn pointer_and_window(
    hwnd: isize,
    _window: &tauri::WebviewWindow,
) -> Option<(tauri::PhysicalPosition<f64>, tauri::PhysicalPosition<i32>, f64)> {
    #[repr(C)]
    struct Point {
        x: i32,
        y: i32,
    }
    #[repr(C)]
    struct WinRect {
        left: i32,
        top: i32,
        right: i32,
        bottom: i32,
    }
    #[link(name = "user32")]
    extern "system" {
        fn GetCursorPos(point: *mut Point) -> i32;
        fn GetWindowRect(hwnd: isize, rect: *mut WinRect) -> i32;
        fn GetDpiForWindow(hwnd: isize) -> u32;
    }
    let mut point = Point { x: 0, y: 0 };
    let mut rect = WinRect { left: 0, top: 0, right: 0, bottom: 0 };
    unsafe {
        if GetCursorPos(&mut point) == 0 || GetWindowRect(hwnd, &mut rect) == 0 {
            return None;
        }
        let dpi = GetDpiForWindow(hwnd);
        let scale = if dpi == 0 { 1.0 } else { dpi as f64 / 96.0 };
        Some((
            tauri::PhysicalPosition::new(point.x as f64, point.y as f64),
            tauri::PhysicalPosition::new(rect.left, rect.top),
            scale,
        ))
    }
}

#[cfg(not(windows))]
fn pointer_and_window(
    _hwnd: isize,
    window: &tauri::WebviewWindow,
) -> Option<(tauri::PhysicalPosition<f64>, tauri::PhysicalPosition<i32>, f64)> {
    Some((window.cursor_position().ok()?, window.outer_position().ok()?, window.scale_factor().unwrap_or(1.0)))
}

/// (x, y, 너비, 높이), 물리 px
type Rect = (i32, i32, i32, i32);

/// dir 방향 (음수 왼쪽, 양수 오른쪽) 으로 가로로 맞닿고 세로로 겹치는 영역의 번호. 경계 오차 8px 허용
fn neighbor(dir: i32, current: Rect, areas: &[Rect]) -> Option<usize> {
    let (left, top, width, height) = current;
    let (right, bottom) = (left + width, top + height);
    areas.iter().position(|&(l, t, w, h)| {
        let touches = if dir < 0 { (l + w - left).abs() <= 8 } else { (l - right).abs() <= 8 };
        touches && t < bottom && t + h > top
    })
}

/**
 * 걷다가 화면 끝에 닿았을 때 그 방향의 옆 모니터로 창을 옮김. 옮겼으면 원점 이동량 (논리 px).
 *
 * 옆 모니터는 지금 모니터와 가로로 맞닿고 세로로 겹치는 것. 없으면 None, 화면은 거기서 멈춤
 */
#[tauri::command]
fn hop_monitor(dir: i32, window: tauri::WebviewWindow) -> Option<(f64, f64)> {
    let origin = window.outer_position().ok()?;
    let size = window.outer_size().ok()?;
    let monitors = window.available_monitors().ok()?;
    let areas: Vec<Rect> = monitors.iter().map(work_rect).collect();
    let current = (origin.x, origin.y, size.width as i32, size.height as i32);
    let target = monitors.get(neighbor(dir, current, &areas)?)?;
    fit_to(&window, &target).ok()?;
    let area = target.work_area();
    let scale = target.scale_factor();
    eprintln!("[창] 걸어서 모니터 옮김: {:?} -> {:?}", origin, area.position);
    Some((
        (origin.x - area.position.x) as f64 / scale,
        (origin.y - area.position.y) as f64 / scale,
    ))
}

#[tauri::command]
fn quit(app: tauri::AppHandle) {
    app.exit(0);
}

/// 창 식별자 변경 (2026-12-20, `com.karmolab.companion` -> `com.mascari4615.karmo-maid`) 의 일회성 옮기기
/// 창 저장소 (방 자리, 고른 목소리, 마이크 같은 localStorage) 가 식별자 폴더 안이라 새 폴더가 없을 때만 옛 폴더 이동
/// 삭제 시점: MOIS, MOIS2, MOIS3 에 옛 폴더가 하나도 없을 때
fn move_legacy_webview_data() {
    let Some(base) = std::env::var_os("LOCALAPPDATA").map(std::path::PathBuf::from) else { return };
    let from = base.join("com.karmolab.companion");
    let to = base.join("com.mascari4615.karmo-maid");
    if from.is_dir() && !to.exists() {
        let _ = std::fs::rename(&from, &to);
    }
}

fn main() {
    move_legacy_webview_data();
    // 어디에 붙을지는 실행할 때 정한다 — 동반자가 다른 포트로 떠 있을 수 있다.
    let url = std::env::var("KARMO_MAID_URL").unwrap_or_else(|_| "http://localhost:4620".to_string());
    let width: f64 = env_number("KARMO_MAID_WIDTH", 380.0);
    let height: f64 = env_number("KARMO_MAID_HEIGHT", 560.0);
    let margin: f64 = env_number("KARMO_MAID_MARGIN", 24.0);
    // 한 모니터의 작업 영역을 채우는 모드. 시작은 커서 모니터, 끌어서 넘기면 그 모니터
    let fit_monitor = std::env::var("KARMO_MAID_FIT").is_ok_and(|v| v == "work");

    // 어디서든 말 걸 수 있게 하는 단축키. 창을 찾아 앞으로 꺼내는 게 아니라,
    // 하던 일 위에서 그냥 말하면 되게 하는 게 목적이다.
    let talk_key = Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::Space);
    // KarmoVoice (TTS 마이크, 사운드보드, 휠). KARMO_VOICE=0 이면 끔
    let voice_on = std::env::var("KARMO_VOICE").map_or(true, |v| v != "0");

    tauri::Builder::default()
        .manage(HitArea(std::sync::Mutex::new(Vec::new())))
        .manage(Dragging(std::sync::atomic::AtomicBool::new(false)))
        .manage(WatchCursor(std::sync::atomic::AtomicBool::new(false)))
        .manage(Arc::new(voice::VoiceState::new()))
        .invoke_handler(tauri::generate_handler![
            set_hit_areas,
            set_dragging,
            watch_cursor,
            hop_monitor,
            quit,
            voice::voice_devices,
            voice::voice_configure,
            voice::voice_play,
            voice::voice_stop_all,
            voice::voice_level,
            voice::voice_set_wheel,
            voice::voice_focus,
            voice::voice_release
        ])
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(move |app, shortcut, event| {
                    if shortcut != &talk_key {
                        voice::on_shortcut(app, shortcut, event.state() == ShortcutState::Pressed);
                        return;
                    }
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    if let Some(window) = app.get_webview_window("karmo-maid") {
                        // 받아쓰기는 창 안에서 도는 것이라, 창이 살아 있어야 듣는다.
                        let _ = window.show();
                        let _ = window.set_focus();
                        let _ = window.emit("karmo-maid://talk", ());
                    }
                })
                .build(),
        )
        .setup(move |app| {
            if let Err(e) = app.global_shortcut().register(talk_key) {
                // 다른 프로그램이 이미 쓰고 있을 수 있다. 그래도 창은 떠야 한다.
                eprintln!("말하기 단축키를 못 잡았다 (Ctrl+Alt+Space): {e}");
            }

            if voice_on {
                // 창을 못 띄우면 단축키도 안 잡음 (다른 앱 키를 헛되이 가로채지 않게)
                if let Err(e) = voice::tray(app.handle()) {
                    eprintln!("[KarmoVoice] 트레이를 못 만들었다: {e}");
                }
                let ready = match voice::setup(app.handle(), &url) {
                    Ok(()) => true,
                    Err(e) => {
                        eprintln!("[KarmoVoice] 못 띄웠다: {e}");
                        false
                    }
                };
                for key in voice::shortcuts().into_iter().filter(|_| ready) {
                    // 옛 Python TTS 마이크가 떠 있으면 같은 단축키를 쥐고 있음. 창은 그대로 뜸
                    if let Err(e) = app.global_shortcut().register(key) {
                        eprintln!("[KarmoVoice] 단축키를 못 잡았다 ({key:?}): {e}");
                    }
                }
            }

            let parsed = url
                .parse()
                .map_err(|e| format!("동반자 주소를 못 읽었다 ({url}): {e}"))?;

            let window = WebviewWindowBuilder::new(app, "karmo-maid", WebviewUrl::External(parsed))
                .title("동반자")
                .inner_size(width, height)
                .decorations(false) // 창틀·최소화·닫기 단추 없음
                .transparent(true) // 배경이 그대로 뚫린다
                .always_on_top(true)
                .skip_taskbar(true) // 작업표시줄에도 안 뜬다 — 창이 아니라 존재처럼
                .shadow(false)
                .resizable(true)
                .build()?;

            if fit_monitor {
                let monitor = window
                    .cursor_position()
                    .ok()
                    .and_then(|c| window.monitor_from_point(c.x, c.y).ok().flatten())
                    .or(window.primary_monitor()?);
                if let Some(monitor) = monitor {
                    fit_to(&window, &monitor)?;
                }
            } else if let Some(monitor) = window.primary_monitor()? {
                // 화면 오른쪽 아래에 앉힌다. 작업표시줄을 덮지 않게 작업 영역 기준으로.
                let screen = monitor.size().to_logical::<f64>(monitor.scale_factor());
                // 작업표시줄 높이를 정확히 알 수 없으므로 여백을 넉넉히 둔다.
                let x = screen.width - width - margin;
                let y = screen.height - height - margin - 48.0;
                window.set_position(tauri::LogicalPosition::new(x.max(0.0), y.max(0.0)))?;
            }

            mark_tool_window(&window);

            // 커서가 「눌러야 하는 자리」에 있을 때만 창이 클릭을 받는다.
            //
            // 화면 쪽에서 커서를 좇을 수는 없다 — 클릭을 통과시키는 동안에는 창이 마우스
            // 움직임 자체를 못 받기 때문이다. 그래서 여기서 커서 위치를 직접 들여다본다.
            let handle = app.handle().clone();
            // 창 핸들은 한 번만 물음. 이것도 메인 스레드를 거침
            #[cfg(windows)]
            let hwnd = window.hwnd().map(|h| h.0 as isize).unwrap_or(0);
            #[cfg(not(windows))]
            let hwnd = 0isize;
            std::thread::spawn(move || {
                let mut passing_through = false;
                let mut tick: u32 = 0;
                let mut told = (i32::MIN, i32::MIN);
                loop {
                    let watching = handle.state::<WatchCursor>().0.load(std::sync::atomic::Ordering::Relaxed);
                    std::thread::sleep(std::time::Duration::from_millis(if watching { 33 } else { 70 }));
                    tick = tick.wrapping_add(1);
                    let Some(window) = handle.get_webview_window("karmo-maid") else { continue };
                    // 2초마다 모니터 구성 확인. 모니터를 빼거나 해상도, 작업 표시줄이 바뀌면 다시 맞춤
                    if fit_monitor && tick % 30 == 0 {
                        refit_if_layout_changed(&window);
                    }
                    // 커서, 창 자리, 배율은 Win32 로 바로 읽음. Tauri 창 함수는 매번 메인 스레드를
                    // 거쳐 70ms 마다 세 번 오갔음 (아이콘 모드에서 20초당 141ms)
                    let Some((cursor, mut origin, scale)) = pointer_and_window(hwnd, &window) else { continue };

                    if fit_monitor && handle.state::<Dragging>().0.load(std::sync::atomic::Ordering::Relaxed) {
                        if let Some(moved) = follow_cursor_monitor(&window, cursor.x, cursor.y, origin) {
                            origin = moved;
                        }
                    }

                    let local_x = (cursor.x - origin.x as f64) / scale;
                    let local_y = (cursor.y - origin.y as f64) / scale;

                    let at = (local_x.round() as i32, local_y.round() as i32);
                    if watching && at != told {
                        told = at;
                        let _ = window.emit("karmo-maid://cursor", at);
                    }

                    let inside = handle
                        .state::<HitArea>()
                        .0
                        .lock()
                        .map(|areas| {
                            areas.iter().any(|(x, y, w, h)| {
                                local_x >= *x && local_x <= x + w && local_y >= *y && local_y <= y + h
                            })
                        })
                        .unwrap_or(false);

                    if std::env::var("KARMO_MAID_DEBUG_HIT").is_ok() {
                        eprintln!("[창] 커서 {:.0},{:.0} · 창 {:?} · 배율 {} · 안쪽 {}", cursor.x, cursor.y, origin, scale, inside);
                    }

                    // 바뀔 때만 알린다 — 매 번 부르면 창이 깜빡인다.
                    if inside == passing_through {
                        passing_through = !inside;
                        let _ = window.set_ignore_cursor_events(!inside);
                        // tao 가 확장 스타일을 통째로 다시 써서 매번 다시 붙임
                        mark_tool_window(&window);
                    }
                }
            });

            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("동반자 창을 띄우지 못했다");
}

/**
 * 창에 WS_EX_TOOLWINDOW 를 붙임.
 *
 * 크로뮴 계열 브라우저(Edge, Chrome, 웨일)는 자기 창이 다른 창에 다 가려지면 그리기를
 * 멈춤. 이 창은 화면 전체 크기라, 클릭을 받는 동안 (WS_EX_TRANSPARENT 해제) 아래 브라우저가
 * 가려졌다고 판정해 영상이 검게 변했음 (사용자 2026-11-02, 몸에 커서를 올리면 유튜브와
 * 치지직이 검정). 크로뮴의 가림 판정 `gfx::IsWindowVisibleAndFullyOpaque` 는 도구 창을 제외함
 */
fn mark_tool_window(window: &tauri::WebviewWindow) {
    #[cfg(windows)]
    {
        #[link(name = "user32")]
        extern "system" {
            fn GetWindowLongPtrW(hwnd: isize, index: i32) -> isize;
            fn SetWindowLongPtrW(hwnd: isize, index: i32, value: isize) -> isize;
        }
        const GWL_EXSTYLE: i32 = -20;
        const WS_EX_TOOLWINDOW: isize = 0x80;
        if let Ok(hwnd) = window.hwnd() {
            let hwnd = hwnd.0 as isize;
            unsafe {
                let style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
                if style & WS_EX_TOOLWINDOW == 0 {
                    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, style | WS_EX_TOOLWINDOW);
                }
            }
        }
    }
    #[cfg(not(windows))]
    let _ = window;
}

/// 창을 그 모니터의 작업 영역 (작업표시줄 뺀 자리) 에 맞춤
fn fit_to(window: &tauri::WebviewWindow, monitor: &tauri::Monitor) -> tauri::Result<()> {
    let area = monitor.work_area();
    window.set_position(area.position)?;
    window.set_size(area.size)?;
    Ok(())
}

/**
 * 커서가 창 밖 다른 모니터에 있으면 창을 그 모니터로 옮김. 옮겼으면 새 원점.
 *
 * 화면에 창 원점 이동량을 알림. 화면은 그만큼 몸 자리를 되돌려 몸을 커서 아래에 유지
 */
fn follow_cursor_monitor(
    window: &tauri::WebviewWindow,
    x: f64,
    y: f64,
    origin: tauri::PhysicalPosition<i32>,
) -> Option<tauri::PhysicalPosition<i32>> {
    let target = window.monitor_from_point(x, y).ok().flatten()?;
    let area = target.work_area();
    let size = window.outer_size().ok()?;
    let already = area.position == origin && area.size == size;
    if already {
        return None;
    }
    // 커서가 아직 창 안이면 그대로 (모니터 경계 근처에서 창이 겹친 경우)
    let inside = x >= origin.x as f64
        && x < origin.x as f64 + size.width as f64
        && y >= origin.y as f64
        && y < origin.y as f64 + size.height as f64;
    if inside {
        return None;
    }
    fit_to(window, &target).ok()?;
    let scale = target.scale_factor();
    let _ = window.emit(
        "karmo-maid://moved",
        serde_json::json!({
            "dx": (origin.x - area.position.x) as f64 / scale,
            "dy": (origin.y - area.position.y) as f64 / scale,
        }),
    );
    eprintln!("[창] 모니터 옮김: {:?} -> {:?}", origin, area.position);
    Some(area.position)
}

fn env_number(key: &str, fallback: f64) -> f64 {
    std::env::var(key)
        .ok()
        .and_then(|v| v.trim().parse::<f64>().ok())
        .filter(|v| *v > 0.0)
        .unwrap_or(fallback)
}

#[cfg(test)]
mod tests {
    use super::{containing, neighbor};

    // 이 PC 실측 배치: 주 모니터 2560x1392 (작업 영역), 왼쪽 1920x1032 가 y 156 에서 시작
    const PRIMARY: (i32, i32, i32, i32) = (0, 0, 2560, 1392);
    const LEFT: (i32, i32, i32, i32) = (-1920, 156, 1920, 1032);

    #[test]
    fn finds_left_and_right_neighbors() {
        let areas = [PRIMARY, LEFT];
        assert_eq!(neighbor(-1, PRIMARY, &areas), Some(1));
        assert_eq!(neighbor(1, LEFT, &areas), Some(0));
    }

    #[test]
    fn none_when_no_monitor_that_way() {
        let areas = [PRIMARY, LEFT];
        assert_eq!(neighbor(1, PRIMARY, &areas), None);
        assert_eq!(neighbor(-1, LEFT, &areas), None);
        assert_eq!(neighbor(-1, PRIMARY, &[PRIMARY]), None);
    }

    #[test]
    fn not_neighbor_without_vertical_overlap() {
        let below = (-1920, 1400, 1920, 1032);
        assert_eq!(neighbor(-1, PRIMARY, &[PRIMARY, below]), None);
    }

    #[test]
    fn containing_picks_monitor_under_window_center() {
        let areas = [PRIMARY, LEFT];
        assert_eq!(containing(PRIMARY, &areas), Some(0));
        assert_eq!(containing(LEFT, &areas), Some(1));
        // 해상도가 줄어 창이 옛 크기로 남은 경우도 가운데로 찾음
        assert_eq!(containing((0, 0, 3840, 2112), &[(0, 0, 2560, 1392)]), Some(0));
        assert_eq!(containing((0, 0, 2560, 1440), &[(0, 0, 2560, 1392)]), Some(0));
        // 그 모니터를 뺐으면 없음, 호출부가 주 모니터로
        assert_eq!(containing(LEFT, &[PRIMARY]), None);
    }

    #[test]
    fn tolerates_small_edge_gap() {
        let gap = (-1925, 0, 1920, 1080);
        assert_eq!(neighbor(-1, PRIMARY, &[PRIMARY, gap]), Some(1));
    }
}
