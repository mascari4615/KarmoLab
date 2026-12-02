fn main() {
    // 앱 명령 chrome_action 의 권한 allow-chrome-action 을 만든다 (원격 Dash 화면에 이것만 열기 위해)
    tauri_build::try_build(
        tauri_build::Attributes::new()
            .app_manifest(tauri_build::AppManifest::new().commands(&["chrome_action"])),
    )
    .expect("tauri build 실패");
}
