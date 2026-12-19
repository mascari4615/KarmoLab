//! KarmoVoice 입력: 마우스 휠 버튼 꾹 누르기 감지, 포커스 넘겨받기와 돌려주기, 창 띄우기 (활성화 없이)
//!
//! - 휠 버튼: 저수준 마우스 훅 (WH_MOUSE_LL). 진짜 누름은 삼키고, 짧은 톡은 손을 뗄 때 다시 보냄
//! - 훅 콜백은 가볍게: 판정은 채널로 넘기고 작업 스레드가 처리
//! - Windows 전용. 다른 OS 는 빈 함수

use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::Sender;
use std::sync::OnceLock;

/// 훅이 작업 스레드로 보내는 일
#[derive(Debug, Clone, Copy)]
pub enum MouseEvent {
    MiddleDown,
    MiddleUp,
}

/// 휠 버튼 가로채기 켜짐 (설정 `mid_wheel`)
pub static MIDDLE_ENABLED: AtomicBool = AtomicBool::new(false);
/// 진짜 휠 버튼이 눌려 있는 중
pub static MIDDLE_DOWN: AtomicBool = AtomicBool::new(false);
static SINK: OnceLock<Sender<MouseEvent>> = OnceLock::new();

#[cfg(windows)]
mod win {
    #![allow(non_snake_case)]
    #[repr(C)]
    pub struct Point {
        pub x: i32,
        pub y: i32,
    }
    #[repr(C)]
    pub struct MsllHook {
        pub pt: Point,
        pub mouse_data: u32,
        pub flags: u32,
        pub time: u32,
        pub extra: usize,
    }
    #[repr(C)]
    pub struct Msg {
        pub hwnd: isize,
        pub message: u32,
        pub wparam: usize,
        pub lparam: isize,
        pub time: u32,
        pub pt: Point,
    }
    #[repr(C)]
    pub struct MouseInput {
        pub dx: i32,
        pub dy: i32,
        pub mouse_data: u32,
        pub flags: u32,
        pub time: u32,
        pub extra: usize,
    }
    #[repr(C)]
    pub struct Input {
        pub kind: u32,
        pub mi: MouseInput,
    }
    pub type HookProc = unsafe extern "system" fn(i32, usize, isize) -> isize;
    #[link(name = "user32")]
    extern "system" {
        pub fn SetWindowsHookExW(id: i32, proc_: HookProc, module: isize, thread: u32) -> isize;
        pub fn CallNextHookEx(hook: isize, code: i32, wparam: usize, lparam: isize) -> isize;
        pub fn GetMessageW(msg: *mut Msg, hwnd: isize, min: u32, max: u32) -> i32;
        pub fn SendInput(count: u32, inputs: *const Input, size: i32) -> u32;
        pub fn GetForegroundWindow() -> isize;
        pub fn SetForegroundWindow(hwnd: isize) -> i32;
        pub fn IsWindow(hwnd: isize) -> i32;
        pub fn ShowWindow(hwnd: isize, cmd: i32) -> i32;
        pub fn GetCursorPos(point: *mut Point) -> i32;
        pub fn SetWindowPos(hwnd: isize, after: isize, x: i32, y: i32, cx: i32, cy: i32, flags: u32) -> i32;
        pub fn GetDpiForWindow(hwnd: isize) -> u32;
    }
    #[link(name = "kernel32")]
    extern "system" {
        pub fn GetModuleHandleW(name: *const u16) -> isize;
    }
    pub const WH_MOUSE_LL: i32 = 14;
    pub const WM_MBUTTONDOWN: usize = 0x0207;
    pub const WM_MBUTTONUP: usize = 0x0208;
    pub const LLMHF_INJECTED: u32 = 0x1;
    pub const INPUT_MOUSE: u32 = 0;
    pub const MOUSEEVENTF_MIDDLEDOWN: u32 = 0x0020;
    pub const MOUSEEVENTF_MIDDLEUP: u32 = 0x0040;
}

#[cfg(windows)]
static HOOK: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

#[cfg(windows)]
unsafe extern "system" fn mouse_proc(code: i32, wparam: usize, lparam: isize) -> isize {
    // 누르는 중에 꺼져도 Up 은 받아서 누름 상태를 풀어 줌
    let wanted = match wparam {
        win::WM_MBUTTONDOWN => MIDDLE_ENABLED.load(Ordering::Relaxed),
        win::WM_MBUTTONUP => MIDDLE_DOWN.load(Ordering::Relaxed),
        _ => false,
    };
    if code >= 0 && wanted {
        let info = &*(lparam as *const win::MsllHook);
        // 우리가 다시 보낸 클릭 (짧은 톡) 은 그대로 통과
        if info.flags & win::LLMHF_INJECTED == 0 {
            let event = if wparam == win::WM_MBUTTONDOWN {
                MIDDLE_DOWN.store(true, Ordering::Relaxed);
                MouseEvent::MiddleDown
            } else {
                MIDDLE_DOWN.store(false, Ordering::Relaxed);
                MouseEvent::MiddleUp
            };
            if let Some(sink) = SINK.get() {
                let _ = sink.send(event);
            }
            return 1;
        }
    }
    win::CallNextHookEx(HOOK.load(Ordering::Relaxed), code, wparam, lparam)
}

/// 훅 스레드 시작. 한 번만. 성공하면 true
pub fn start_mouse_hook(sink: Sender<MouseEvent>) -> bool {
    if SINK.set(sink).is_err() {
        return true;
    }
    #[cfg(windows)]
    {
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || unsafe {
            let module = win::GetModuleHandleW(std::ptr::null());
            let hook = win::SetWindowsHookExW(win::WH_MOUSE_LL, mouse_proc, module, 0);
            HOOK.store(hook, Ordering::Relaxed);
            let _ = tx.send(hook != 0);
            if hook == 0 {
                return;
            }
            // 저수준 훅은 메시지 루프가 도는 스레드에서만 불림
            let mut msg = std::mem::zeroed::<win::Msg>();
            while win::GetMessageW(&mut msg, 0, 0, 0) > 0 {}
        });
        rx.recv().unwrap_or(false)
    }
    #[cfg(not(windows))]
    false
}

/// 짧은 톡을 원래 휠 클릭으로 다시 보냄 (훅이 주입 표시를 보고 통과시킴)
pub fn replay_middle_click() {
    #[cfg(windows)]
    unsafe {
        let make = |flags| win::Input {
            kind: win::INPUT_MOUSE,
            mi: win::MouseInput { dx: 0, dy: 0, mouse_data: 0, flags, time: 0, extra: 0 },
        };
        let inputs = [make(win::MOUSEEVENTF_MIDDLEDOWN), make(win::MOUSEEVENTF_MIDDLEUP)];
        win::SendInput(2, inputs.as_ptr(), std::mem::size_of::<win::Input>() as i32);
    }
}

/// 지금 앞에 있는 창 (게임 등). 입력칸을 쓰고 돌려줄 자리
pub fn foreground() -> isize {
    #[cfg(windows)]
    unsafe {
        win::GetForegroundWindow()
    }
    #[cfg(not(windows))]
    0
}

/// 앞 창 돌려주기. 없어졌으면 아무것도 안 함
pub fn restore_foreground(hwnd: isize) {
    #[cfg(windows)]
    unsafe {
        if hwnd != 0 && win::IsWindow(hwnd) != 0 {
            win::SetForegroundWindow(hwnd);
        }
    }
    #[cfg(not(windows))]
    let _ = hwnd;
}

/// 커서 자리 (물리 px)
pub fn cursor() -> Option<(i32, i32)> {
    #[cfg(windows)]
    unsafe {
        let mut p = win::Point { x: 0, y: 0 };
        (win::GetCursorPos(&mut p) != 0).then_some((p.x, p.y))
    }
    #[cfg(not(windows))]
    None
}

/// 창 배율 (DPI / 96)
pub fn scale_of(hwnd: isize) -> f64 {
    #[cfg(windows)]
    unsafe {
        let dpi = win::GetDpiForWindow(hwnd);
        if dpi == 0 { 1.0 } else { dpi as f64 / 96.0 }
    }
    #[cfg(not(windows))]
    {
        let _ = hwnd;
        1.0
    }
}

/// 창을 (x, y) 가운데로 옮기고 활성화 없이 보이기. 게임 포커스를 뺏지 않음
pub fn show_centered_no_activate(hwnd: isize, cx: i32, cy: i32, w: i32, h: i32) {
    #[cfg(windows)]
    unsafe {
        const HWND_TOPMOST: isize = -1;
        const SWP_NOACTIVATE: u32 = 0x0010;
        const SWP_SHOWWINDOW: u32 = 0x0040;
        win::SetWindowPos(hwnd, HWND_TOPMOST, cx - w / 2, cy - h / 2, w, h, SWP_NOACTIVATE | SWP_SHOWWINDOW);
        win::ShowWindow(hwnd, 4); // SW_SHOWNOACTIVATE
    }
    #[cfg(not(windows))]
    let _ = (hwnd, cx, cy, w, h);
}

pub fn hide(hwnd: isize) {
    #[cfg(windows)]
    unsafe {
        win::ShowWindow(hwnd, 0); // SW_HIDE
    }
    #[cfg(not(windows))]
    let _ = hwnd;
}
