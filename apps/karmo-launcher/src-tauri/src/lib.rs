//! 런처 백엔드. 목록 (manifest) 받기, 설치 상태와 최신 버전 재기, 받기와 설치, 실행, 삭제.
//!
//! 화면이 GitHub 에 직접 fetch 하면 CORS 로 막혀서 받기는 전부 여기서.
//! 설치 형식 셋 (`install.format`):
//! - `nsis`: 설치 프로그램. 상태는 NSIS 가 남기는 HKCU Uninstall 레지스트리. 런처 밖에서 깐 것도 보임
//! - `zip`: 압축을 런처 데이터 폴더 `apps/<id>` 에 풂. 상태는 그 폴더의 `.karmo-version`
//! - `local`: 받지 않음. 작업 폴더 (설정) 아래에 파일이 있으면 그것을 실행
//!
//! 목록은 둘. 공개 목록 (KarmoLab 저장소) 과 비공개 목록 (memo 저장소, GitHub 토큰이 있어야 읽힘).
//! 토큰은 Windows 자격 증명 관리자에 런처 이름으로 보관.
//! 정본: memo/changes/launcher.md
use serde::Serialize;
use serde_json::Value;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::Command;
use tauri::{AppHandle, Emitter, Manager};

/// 공개 목록 정본. 공개 저장소의 파일 하나 (API 가 아니라 raw 라 시간당 60회 제한 없음)
const MANIFEST_URL: &str =
    "https://raw.githubusercontent.com/mascari4615/KarmoLab/main/apps/karmo-launcher/manifest.json";

/// 비공개 목록. memo (private) 라 토큰이 없으면 404. 공개 목록에 비공개 항목 이름을 남기지 않으려고 따로 둠
const PRIVATE_MANIFEST_API: &str =
    "https://api.github.com/repos/mascari4615/memo/contents/data/launcher/apps.json";

/// 토큰을 붙여 보내는 곳. 내 저장소 API 만 (다른 주소로 토큰이 새지 않게)
const OWNER_API: &str = "https://api.github.com/repos/mascari4615/";

/// 자격 증명 관리자 항목 이름
const TOKEN_TARGET: &str = "karmo-launcher:github";

/// 노트북 빌드 목록 (laptop-ops, memo `laptop-ops/README.md` 의 `/dash/builds`). GitHub 로그인 본인만 통과
const LAPTOP_BUILDS_URL: &str = "https://laptop.mascari4615.com/dash/builds";
/// 노트북 빌드 받기. 서명 만료 링크 + 다운로드 비밀번호 (HTTP Basic). ops 토큰은 런처에 없음
const LAPTOP_DL: &str = "https://laptop.mascari4615.com/dl/";
const LAPTOP_DL_WRONG: &str = "노트북 빌드 받기 비밀번호가 맞지 않음 (설정)";
/// 다운로드 비밀번호 자리
const LAPTOP_DL_TARGET: &str = "karmo-launcher:laptop-dl";

/// 이 PC 의 git 로그인 (Git Credential Manager 가 남기는 항목). 사용자가 버튼을 눌렀을 때만 읽음
const GIT_LOGIN_TARGET: &str = "git:https://github.com";

/// 앱마다 최신 판 (버전, 날짜, 주소, 서명). 릴리스 CI 가 판을 낼 때마다 그 앱 줄을 고쳐 씀 (memo changes/launcher.md 구조 결정)
const CATALOG_URL: &str =
    "https://github.com/mascari4615/KarmoLab/releases/download/launcher-catalog/catalog.json";

/// 릴리스 서명 공개 키 (minisign, Tauri 업데이터와 같은 키. tauri.conf.json plugins.updater.pubkey)
const RELEASE_PUBKEY_B64: &str = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDdCNERFQUE2MzRGNTVEQ0IKUldUTFhmVTBwdXBOZXdJMk1RODMyVEw0YjdvYjJZK3ovTzZRWUNlaUM2N2EvNlJxRzZmbkhuSmMK";

/// Tauri 서명 (minisign 서명 파일을 base64 로 한 번 더 싼 것) 으로 받은 파일을 확인
fn verify_signature(data: &[u8], signature_b64: &str) -> Result<(), String> {
    use base64::Engine;
    let b64 = base64::engine::general_purpose::STANDARD;
    let key_text = String::from_utf8(b64.decode(RELEASE_PUBKEY_B64).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    let sig_text = String::from_utf8(b64.decode(signature_b64.trim()).map_err(|e| format!("서명 풀기 실패: {}", e))?).map_err(|e| e.to_string())?;
    let key = minisign_verify::PublicKey::decode(&key_text).map_err(|e| format!("공개 키 {:?}", e))?;
    let sig = minisign_verify::Signature::decode(&sig_text).map_err(|e| format!("서명 {:?}", e))?;
    key.verify(data, &sig, false).map_err(|_| "서명이 맞지 않음. 받은 파일을 실행하지 않음".to_string())
}

/// 받은 파일의 sha256 이 GitHub 가 적어 둔 값 (`digest`) 과 같은지. zip 처럼 minisign 서명이 없는 판에 씀
#[cfg(test)]
fn verify_sha256(data: &[u8], want_hex: &str) -> Result<(), String> {
    use sha2::Digest;
    same_sha256(sha2::Sha256::digest(data).as_slice(), want_hex)
}

fn same_sha256(got: &[u8], want_hex: &str) -> Result<(), String> {
    let got: String = got.iter().map(|b| format!("{:02x}", b)).collect();
    if got.eq_ignore_ascii_case(want_hex.trim()) {
        Ok(())
    } else {
        Err("sha256 이 맞지 않음. 받은 파일을 풀지 않음".into())
    }
}

/* ---------- GitHub 토큰 (자격 증명 관리자) ---------- */

#[cfg(windows)]
fn wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

#[cfg(windows)]
fn cred_read(target: &str) -> Option<Vec<u8>> {
    use windows_sys::Win32::Security::Credentials::{CredFree, CredReadW, CREDENTIALW, CRED_TYPE_GENERIC};
    let t = wide(target);
    unsafe {
        let mut p: *mut CREDENTIALW = std::ptr::null_mut();
        if CredReadW(t.as_ptr(), CRED_TYPE_GENERIC, 0, &mut p) == 0 || p.is_null() {
            return None;
        }
        let c = &*p;
        let blob = if c.CredentialBlob.is_null() {
            Vec::new()
        } else {
            std::slice::from_raw_parts(c.CredentialBlob, c.CredentialBlobSize as usize).to_vec()
        };
        CredFree(p as *const _);
        Some(blob)
    }
}

#[cfg(windows)]
fn cred_write(target: &str, user: &str, secret: &str) -> Result<(), String> {
    use windows_sys::Win32::Security::Credentials::{CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC};
    let mut t = wide(target);
    let mut u = wide(user);
    let blob = secret.as_bytes();
    unsafe {
        let mut c: CREDENTIALW = std::mem::zeroed();
        c.Type = CRED_TYPE_GENERIC;
        c.TargetName = t.as_mut_ptr();
        c.UserName = u.as_mut_ptr();
        c.CredentialBlobSize = blob.len() as u32;
        c.CredentialBlob = blob.as_ptr() as *mut u8;
        c.Persist = CRED_PERSIST_LOCAL_MACHINE;
        if CredWriteW(&c, 0) == 0 {
            return Err("자격 증명 저장 실패".into());
        }
    }
    Ok(())
}

#[cfg(windows)]
fn cred_delete(target: &str) {
    use windows_sys::Win32::Security::Credentials::{CredDeleteW, CRED_TYPE_GENERIC};
    let t = wide(target);
    unsafe {
        CredDeleteW(t.as_ptr(), CRED_TYPE_GENERIC, 0);
    }
}

#[cfg(not(windows))]
fn cred_read(_target: &str) -> Option<Vec<u8>> {
    None
}
#[cfg(not(windows))]
fn cred_write(_t: &str, _u: &str, _s: &str) -> Result<(), String> {
    Err("Windows 전용".into())
}
#[cfg(not(windows))]
fn cred_delete(_target: &str) {}

/// 자격 증명 값. 런처가 쓴 것은 UTF-8, cmdkey 같은 도구가 쓴 것은 UTF-16
fn decode_secret(blob: &[u8]) -> String {
    let utf16 = blob.len() >= 2 && blob.len() % 2 == 0 && blob.iter().skip(1).step_by(2).all(|&b| b == 0);
    let s = if utf16 {
        let w: Vec<u16> = blob.chunks(2).map(|c| u16::from_le_bytes([c[0], c[1]])).collect();
        String::from_utf16_lossy(&w)
    } else {
        String::from_utf8_lossy(blob).to_string()
    };
    s.trim().to_string()
}

fn token() -> Option<String> {
    cred_read(TOKEN_TARGET).map(|b| decode_secret(&b)).filter(|t| !t.is_empty())
}

/// 토큰으로 GitHub 사용자 이름. 틀린 토큰이면 Err
fn github_login_of(token: &str) -> Result<String, String> {
    let res = client()?
        .get("https://api.github.com/user")
        .bearer_auth(token)
        .send()
        .map_err(|e| e.to_string())?;
    if !res.status().is_success() {
        return Err(format!("GitHub 가 토큰을 거절 ({})", res.status().as_u16()));
    }
    let v: Value = serde_json::from_str(&res.text().map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    str_at(&v, &["login"]).map(String::from).ok_or_else(|| "사용자 이름 없음".into())
}

fn save_token(token: &str) -> Result<String, String> {
    let t = token.trim();
    if t.is_empty() {
        return Err("토큰이 비어 있음".into());
    }
    let login = github_login_of(t)?;
    cred_write(TOKEN_TARGET, &login, t)?;
    Ok(login)
}

/// 로그인한 GitHub 이름. 토큰이 없으면 None
#[tauri::command]
async fn github_status() -> Result<Option<String>, String> {
    tauri::async_runtime::spawn_blocking(|| match token() {
        None => Ok(None),
        Some(t) => github_login_of(&t).map(Some),
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn github_set_token(token: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || save_token(&token))
        .await
        .map_err(|e| e.to_string())?
}

/// 이 PC 의 git 로그인을 런처 토큰으로 복사 (사용자가 누를 때만)
#[tauri::command]
async fn github_use_git_login() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let blob = cred_read(GIT_LOGIN_TARGET).ok_or("이 PC 에 git 로그인 기록이 없음")?;
        save_token(&decode_secret(&blob))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn github_clear() {
    cred_delete(TOKEN_TARGET);
}

fn laptop_dl_password() -> Option<String> {
    cred_read(LAPTOP_DL_TARGET).map(|b| decode_secret(&b)).filter(|t| !t.is_empty())
}

/// 다운로드 비밀번호가 들어 있나
#[tauri::command]
fn laptop_dl_status() -> bool {
    laptop_dl_password().is_some()
}

/// 다운로드 비밀번호 저장. 빈 글자면 지움. 맞는지는 화면이 `laptop_dl_check` 로 바로 확인
#[tauri::command]
fn laptop_dl_set(password: String) -> Result<(), String> {
    let p = password.trim();
    if p.is_empty() {
        cred_delete(LAPTOP_DL_TARGET);
        return Ok(());
    }
    cred_write(LAPTOP_DL_TARGET, "launcher", p)
}

/// 저장된 다운로드 비밀번호를 노트북에 확인. 목록의 받기 링크 하나에 첫 바이트만 요청.
/// Ok(true) 맞음, Ok(false) 틀림 (401), Err 는 확인 못 함 (목록 없음, 연결 실패)
#[tauri::command]
async fn laptop_dl_check() -> Result<bool, String> {
    tauri::async_runtime::spawn_blocking(|| {
        if laptop_dl_password().is_none() {
            return Ok(false);
        }
        if token().is_none() {
            return Err("GitHub 로그인이 있어야 확인 가능".to_string());
        }
        let list: Value = serde_json::from_str(&get_text(LAPTOP_BUILDS_URL)?).map_err(|e| e.to_string())?;
        let url = laptop_rows(&list)
            .iter()
            .find_map(|r| str_at(r, &["download"]).map(String::from))
            .ok_or("노트북에 받을 빌드가 없어 확인 못 함")?;
        /* 첫 바이트만. 범위 없이 보내면 수백 MB 묶음이 흐르기 시작함 */
        match request_range(&url, None, Some("bytes=0-0".into())).map(|_| ()) {
            Ok(()) => Ok(true),
            Err(e) if e == LAPTOP_DL_WRONG => Ok(false),
            Err(e) => Err(e),
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 노트북 빌드 목록에서 런처가 받을 수 있는 줄 (PC zip, 받기 링크 있음)
fn laptop_rows(list: &Value) -> Vec<Value> {
    list.get("rows")
        .and_then(|r| r.as_array())
        .into_iter()
        .flatten()
        .filter(|r| str_at(r, &["platform"]) == Some("windows"))
        .filter(|r| str_at(r, &["artifact", "file"]).map(|f| f.to_ascii_lowercase().ends_with(".zip")).unwrap_or(false))
        .filter(|r| str_at(r, &["download"]).map(|d| d.starts_with(LAPTOP_DL)).unwrap_or(false))
        .cloned()
        .collect()
}

/// 노트북에 남은 빌드 (Steam 베타 목록 자리). GitHub 로그인이 있어야 함
#[tauri::command]
async fn laptop_builds() -> Result<Vec<Value>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        if token().is_none() {
            return Err("GitHub 로그인이 필요함".to_string());
        }
        let list: Value = serde_json::from_str(&get_text(LAPTOP_BUILDS_URL)?).map_err(|e| e.to_string())?;
        Ok(laptop_rows(&list))
    })
    .await
    .map_err(|e| e.to_string())?
}

/* ---------- 설정 (작업 폴더) ---------- */

fn settings_path(handle: &AppHandle) -> Result<PathBuf, String> {
    Ok(handle.path().app_config_dir().map_err(|e| e.to_string())?.join("settings.json"))
}

fn default_workspace() -> String {
    let home = std::env::var("USERPROFILE").unwrap_or_default();
    Path::new(&home).join("repos").join("karmoddrine").to_string_lossy().to_string()
}

fn read_settings(handle: &AppHandle) -> Value {
    settings_path(handle)
        .ok()
        .and_then(|p| std::fs::read_to_string(p).ok())
        .and_then(|t| serde_json::from_str::<Value>(&t).ok())
        .filter(|v| v.is_object())
        .unwrap_or_else(|| serde_json::json!({}))
}

/// 설정 한 칸만 바꿈. 임시 파일 뒤 이름 바꾸기라 도중에 꺼져도 옛 파일이 남음
fn write_setting(handle: &AppHandle, key: &str, value: Value) -> Result<(), String> {
    let p = settings_path(handle)?;
    if let Some(dir) = p.parent() {
        std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    let mut all = read_settings(handle);
    all[key] = value;
    let tmp = p.with_extension("tmp");
    std::fs::write(&tmp, all.to_string()).map_err(|e| e.to_string())?;
    std::fs::rename(&tmp, &p).map_err(|e| e.to_string())
}

/// 로컬 항목을 찾는 뿌리. 기본은 `%USERPROFILE%\repos\karmoddrine`
fn workspace(handle: &AppHandle) -> String {
    str_at(&read_settings(handle), &["workspace"])
        .map(String::from)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(default_workspace)
}

#[tauri::command]
fn get_settings(handle: AppHandle) -> Value {
    let all = read_settings(&handle);
    serde_json::json!({
        "workspace": workspace(&handle),
        "prefs": all.get("prefs").cloned().unwrap_or_else(|| serde_json::json!({})),
        "autostart": autostart_enabled(),
    })
}

#[tauri::command]
fn set_workspace(handle: AppHandle, path: String) -> Result<(), String> {
    write_setting(&handle, "workspace", Value::from(path.trim()))
}

/// 화면 쪽 설정 (자동 업데이트, 앱별 값, 실행 기록). 뜻은 ui/updates.js 와 app.js 가 앎
#[tauri::command]
fn save_prefs(handle: AppHandle, prefs: Value) -> Result<(), String> {
    write_setting(&handle, "prefs", prefs)
}

/* ---------- Windows 시작 시 켜기 ---------- */

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const RUN_VALUE: &str = "Karmo Launcher";
/// 이 인자로 켜지면 창 없이 트레이로
const TRAY_ARG: &str = "--tray";

#[cfg(windows)]
fn autostart_enabled() -> bool {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey(RUN_KEY)
        .and_then(|k| k.get_value::<String, _>(RUN_VALUE))
        .is_ok()
}

#[cfg(not(windows))]
fn autostart_enabled() -> bool {
    false
}

/// 사용자가 켤 때만 등록 (기본 꺼짐). 시작 프로그램 등록은 백신이 눈여겨보는 행동이라 기본값으로 두지 않음
#[cfg(windows)]
#[tauri::command]
fn set_autostart(enabled: bool) -> Result<(), String> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let (key, _) = RegKey::predef(HKEY_CURRENT_USER).create_subkey(RUN_KEY).map_err(|e| e.to_string())?;
    if enabled {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        key.set_value(RUN_VALUE, &format!("\"{}\" {}", exe.display(), TRAY_ARG)).map_err(|e| e.to_string())
    } else {
        match key.delete_value(RUN_VALUE) {
            Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        }
    }
}

#[cfg(not(windows))]
#[tauri::command]
fn set_autostart(_enabled: bool) -> Result<(), String> {
    Err("Windows 전용".into())
}

/* ---------- 받기 ---------- */

fn client() -> Result<reqwest::blocking::Client, String> {
    reqwest::blocking::Client::builder()
        .user_agent("karmo-launcher")
        .build()
        .map_err(|e| e.to_string())
}

/// 보내기 실패 글. 주소 대신 호스트만 남김. 노트북 받기 링크는 서명이 열쇠라 화면과 로그에 남기면 안 됨
/// (2026-11-16 연결 실패 글에 서명 링크가 그대로 나왔음)
fn net_err(e: reqwest::Error) -> String {
    let host = e.url().and_then(|u| u.host_str()).unwrap_or("?").to_string();
    if e.is_timeout() {
        format!("{} 응답 없음 (시간 초과). 잠시 뒤 다시", host)
    } else if e.is_connect() || e.is_request() {
        format!("{} 에 연결 못 함. 인터넷 연결을 확인하고 잠시 뒤 다시", host)
    } else {
        format!("{} 받기 끊김: {}", host, e.without_url())
    }
}

/// 오류 글에서 `for url (...)` 를 뺌. 받는 도중 끊긴 오류도 주소를 달고 옴
fn strip_url(s: &str) -> String {
    match s.find(" for url (") {
        Some(i) => {
            let rest = &s[i..];
            let end = rest.find(')').map(|j| i + j + 1).unwrap_or(s.len());
            format!("{}{}", &s[..i], &s[end..])
        }
        None => s.to_string(),
    }
}

/// GET. 내 저장소 API 주소면 토큰을 붙임 (비공개 저장소, 시간당 제한 완화)
fn request(url: &str, accept: Option<&str>) -> Result<reqwest::blocking::Response, String> {
    request_from(url, accept, 0)
}

/// GET, `from` 바이트부터. 서버가 Range 를 무시하면 200 으로 처음부터 옴
fn request_from(url: &str, accept: Option<&str>, from: u64) -> Result<reqwest::blocking::Response, String> {
    request_range(url, accept, if from > 0 { Some(format!("bytes={}-", from)) } else { None })
}

fn request_range(url: &str, accept: Option<&str>, range: Option<String>) -> Result<reqwest::blocking::Response, String> {
    let mut rq = client()?.get(url);
    if let Some(a) = accept {
        rq = rq.header("Accept", a);
    }
    if let Some(r) = range {
        rq = rq.header("Range", r);
    }
    if url.starts_with(OWNER_API) || url == LAPTOP_BUILDS_URL {
        if let Some(t) = token() {
            rq = rq.bearer_auth(t);
        }
    }
    let laptop_dl = url.starts_with(LAPTOP_DL);
    if laptop_dl {
        let pw = laptop_dl_password().ok_or("노트북 빌드 받기 비밀번호가 없음. 설정에서 넣어 주세요")?;
        rq = rq.basic_auth("launcher", Some(pw));
    }
    let res = rq.send().map_err(net_err)?;
    if !res.status().is_success() {
        let code = res.status().as_u16();
        if laptop_dl {
            /* 서명 링크를 화면과 로그에 남기지 않음 */
            return Err(match code {
                401 => LAPTOP_DL_WRONG.into(),
                403 | 410 => "받기 링크가 만료됨. 목록을 다시 열어 주세요".into(),
                _ => format!("{} 노트북 빌드 받기 실패", code),
            });
        }
        if code == 404 && url.starts_with(OWNER_API) && token().is_none() {
            return Err("비공개 저장소. GitHub 로그인이 필요함".into());
        }
        return Err(format!("{} {}", code, url));
    }
    Ok(res)
}

fn get_text(url: &str) -> Result<String, String> {
    request(url, None)?.text().map_err(|e| e.to_string())
}

/// 목록 둘을 합침. 비공개 목록의 항목에는 `access: "private"` 를 붙임.
/// 개발 중에는 `KARMO_LAUNCHER_MANIFEST` 로 공개 목록 자리에 로컬 파일이나 다른 주소
#[tauri::command]
async fn fetch_manifest() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let src = std::env::var("KARMO_LAUNCHER_MANIFEST").unwrap_or_else(|_| MANIFEST_URL.to_string());
        let text = if src.starts_with("http") {
            get_text(&src)?
        } else {
            std::fs::read_to_string(&src).map_err(|e| format!("{}: {}", src, e))?
        };
        let mut m: Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
        let private = if token().is_none() {
            serde_json::json!({ "state": "no-token" })
        } else {
            match request(PRIVATE_MANIFEST_API, Some("application/vnd.github.raw"))
                .and_then(|r| r.text().map_err(|e| e.to_string()))
                .and_then(|t| serde_json::from_str::<Value>(&t).map_err(|e| e.to_string()))
            {
                Ok(p) => {
                    let mut n = 0;
                    if let (Some(dst), Some(src)) = (m.get_mut("apps").and_then(|a| a.as_array_mut()), p.get("apps").and_then(|a| a.as_array())) {
                        for a in src {
                            let mut a = a.clone();
                            a["access"] = Value::from("private");
                            dst.push(a);
                            n += 1;
                        }
                    }
                    serde_json::json!({ "state": "ok", "count": n })
                }
                Err(e) => serde_json::json!({ "state": "error", "error": e }),
            }
        };
        m["private"] = private;
        Ok(m)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 한 앱의 최신 판
#[derive(Default)]
struct Latest {
    version: Option<String>,
    pub_date: Option<String>,
    url: Option<String>,
    signature: Option<String>,
    sha256: Option<String>,
    notes: Option<String>,
    page: Option<String>,
}

/// 릴리스 글. WM 은 커밋 목록이라 10만 자가 넘어 앞만 보임
const NOTES_MAX_CHARS: usize = 1500;
fn short_notes(text: Option<&str>) -> Option<String> {
    let t = text?.trim();
    if t.is_empty() {
        return None;
    }
    let cut: String = t.chars().take(NOTES_MAX_CHARS).collect();
    Some(if cut.len() < t.len() { cut + "..." } else { cut })
}

/// `source.type`: `tauri-latest` (목록 catalog 먼저, 없으면 앱 latest.json) 또는 `gh-release` (저장소 릴리스의 자산 하나)
fn latest_of(app: &Value) -> Result<Latest, String> {
    if str_at(app, &["source", "type"]) == Some("gh-release") {
        return latest_gh_release(app);
    }
    let id = str_at(app, &["id"]).unwrap_or_default();
    if let Ok(text) = get_text(CATALOG_URL) {
        if let Ok(cat) = serde_json::from_str::<Value>(&text) {
            if let Some(e) = cat.get("apps").and_then(|a| a.get(id)) {
                return Ok(Latest {
                    version: str_at(e, &["version"]).map(String::from),
                    pub_date: str_at(e, &["pub_date"]).map(String::from),
                    url: str_at(e, &["url"]).map(String::from),
                    signature: str_at(e, &["signature"]).map(String::from),
                    notes: short_notes(str_at(e, &["notes"])),
                    ..Default::default()
                });
            }
        }
    }
    let url = str_at(app, &["source", "url"]).ok_or("최신 판을 물을 곳이 없음")?;
    let platform = str_at(app, &["source", "platform"]).unwrap_or("windows-x86_64");
    let latest: Value = serde_json::from_str(&get_text(url)?).map_err(|e| e.to_string())?;
    Ok(Latest {
        version: str_at(&latest, &["version"]).map(String::from),
        pub_date: str_at(&latest, &["pub_date"]).map(String::from),
        url: str_at(&latest, &["platforms", platform, "url"]).map(String::from),
        signature: str_at(&latest, &["platforms", platform, "signature"]).map(String::from),
        notes: short_notes(str_at(&latest, &["notes"])),
        ..Default::default()
    })
}

/// 저장소 릴리스를 새것부터 보며 태그 머리 (`tag_prefix`) 와 자산 이름 (`asset_prefix`, `asset_suffix`) 이 맞는 첫 자산.
/// 판 번호는 태그에서 머리와 `v` 를 뗀 것. 주소는 자산 API 주소 (비공개 저장소도 토큰으로 받음)
fn latest_gh_release(app: &Value) -> Result<Latest, String> {
    let repo = str_at(app, &["source", "repo"]).ok_or("source.repo 없음")?;
    if !repo.starts_with("mascari4615/") {
        return Err(format!("허용 안 된 저장소: {}", repo));
    }
    let tag_prefix = str_at(app, &["source", "tag_prefix"]).unwrap_or("");
    let asset_prefix = str_at(app, &["source", "asset_prefix"]).unwrap_or("");
    let asset_suffix = str_at(app, &["source", "asset_suffix"]).unwrap_or("");
    let list: Value = serde_json::from_str(&get_text(&format!("https://api.github.com/repos/{}/releases?per_page=30", repo))?)
        .map_err(|e| e.to_string())?;
    for r in list.as_array().into_iter().flatten() {
        if r.get("draft").and_then(|d| d.as_bool()).unwrap_or(false) {
            continue;
        }
        let tag = str_at(r, &["tag_name"]).unwrap_or("");
        if !tag.starts_with(tag_prefix) {
            continue;
        }
        for a in r.get("assets").and_then(|a| a.as_array()).into_iter().flatten() {
            let name = str_at(a, &["name"]).unwrap_or("");
            if name.starts_with(asset_prefix) && name.ends_with(asset_suffix) {
                return Ok(Latest {
                    version: Some(tag[tag_prefix.len()..].trim_start_matches('v').to_string()),
                    pub_date: str_at(r, &["published_at"]).map(String::from),
                    url: str_at(a, &["url"]).map(String::from),
                    signature: None,
                    sha256: str_at(a, &["digest"]).and_then(|d| d.strip_prefix("sha256:")).map(String::from),
                    notes: short_notes(str_at(r, &["body"])),
                    page: str_at(r, &["html_url"]).map(String::from),
                });
            }
        }
    }
    Err("받을 수 있는 판이 아직 없음".into())
}

/* ---------- 설치 상태 ---------- */

#[derive(Serialize, Default)]
struct Status {
    installed: bool,
    version: Option<String>,
    prev: Option<String>,
    latest: Option<String>,
    pub_date: Option<String>,
    running: bool,
    download: Option<String>,
    signature: Option<String>,
    sha256: Option<String>,
    location: Option<String>,
    notes: Option<String>,
    page: Option<String>,
    error: Option<String>,
    /// 개발판 (작업 폴더의 소스) 이 이 PC 에 있나. 있으면 그 자리, git 가지와 커밋, 켜져 있나
    dev_available: bool,
    dev_location: Option<String>,
    dev_version: Option<String>,
    dev_running: bool,
}

fn format_of(app: &Value) -> &str {
    str_at(app, &["install", "format"]).unwrap_or("nsis")
}

/// 앱 id 는 폴더 이름이 되므로 소문자, 숫자, 하이픈만
fn safe_id(app: &Value) -> Result<String, String> {
    let id = str_at(app, &["id"]).ok_or("id 없음")?;
    if id.is_empty() || !id.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-') {
        return Err(format!("쓸 수 없는 id: {}", id));
    }
    Ok(id.to_string())
}

/// 상대 경로만 (뿌리 밖으로 나가는 `..`, 드라이브, 절대 경로 거절)
fn safe_rel(rel: &str) -> Result<String, String> {
    let r = rel.replace('\\', "/");
    if r.is_empty() || r.starts_with('/') || r.contains(':') || r.split('/').any(|p| p == "..") {
        return Err(format!("쓸 수 없는 경로: {}", rel));
    }
    Ok(r)
}

fn zip_dir(handle: &AppHandle, app: &Value) -> Result<PathBuf, String> {
    let apps = handle.path().app_local_data_dir().map_err(|e| e.to_string())?.join("apps");
    let dir = apps.join(safe_id(app)?);
    adopt_previous_dir(&apps, &dir, app);
    if let Ok(downloads) = downloads_dir(handle) {
        let id = safe_id(app)?;
        for old in previous_ids(app) {
            adopt_previous_path(&downloads.join(format!("{old}.run")), &downloads.join(format!("{id}.run")));
        }
    }
    Ok(dir)
}

/// 목록의 `previous_ids` 중 안전한 id 만 (소문자, 숫자, 하이픈)
fn previous_ids(app: &Value) -> Vec<&str> {
    app.get("previous_ids")
        .and_then(|v| v.as_array())
        .into_iter()
        .flatten()
        .filter_map(|v| v.as_str())
        .filter(|old| !old.is_empty() && old.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-'))
        .collect()
}

/// 옛 자리가 있고 새 자리가 없을 때만 이동. 실패 (실행 중인 옛 판이 쥔 폴더 등) 는 다음 확인 때 다시 시도
fn adopt_previous_path(from: &Path, to: &Path) -> bool {
    !to.exists() && from.exists() && std::fs::rename(from, to).is_ok()
}

/// 앱 id 변경 시 옛 설치 폴더와 되돌리기용 전 판 (`<id>.prev`) 을 새 이름으로 옮김
/// (`previous_ids`, 예: companion -> karmo-maid, 2026-12-20). 새 자리가 있으면 그대로
/// 삭제 시점: 목록에 `previous_ids` 쓰는 앱이 없어질 때
fn adopt_previous_dir(apps: &Path, dir: &Path, app: &Value) {
    for old in previous_ids(app) {
        adopt_previous_path(&apps.join(old), dir);
        adopt_previous_path(&prev_dir(&apps.join(old)), &prev_dir(dir));
    }
}

fn local_path(handle: &AppHandle, app: &Value) -> Result<PathBuf, String> {
    let rel = safe_rel(str_at(app, &["local", "path"]).ok_or("local.path 없음")?)?;
    Ok(Path::new(&workspace(handle)).join(rel))
}

const VERSION_FILE: &str = ".karmo-version";

/// 로컬 열기와 상태 판정에서 공유하는 루프백 주소
fn local_open_url(app: &Value) -> Option<reqwest::Url> {
    let url = reqwest::Url::parse(str_at(app, &["local", "open"])?).ok()?;
    (url.scheme() == "http"
        && matches!(url.host_str(), Some("127.0.0.1" | "localhost"))
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

/// URL이 없는 이전 항목은 목록의 별도 포트 사용
fn local_port(app: &Value) -> Option<u16> {
    if let Some(url) = local_open_url(app) {
        return url.port_or_known_default();
    }
    app.get("local")?.get("port")?.as_u64().and_then(|p| u16::try_from(p).ok())
}

fn port_open(port: u16) -> bool {
    let addr = std::net::SocketAddr::from(([127, 0, 0, 1], port));
    std::net::TcpStream::connect_timeout(&addr, std::time::Duration::from_millis(150)).is_ok()
}

#[cfg(test)]
#[test]
fn local_endpoint_uses_one_url_for_open_and_port() {
    let mut app = serde_json::json!({"local": {"open": "http://127.0.0.1:18273/studio.html"}});
    assert_eq!(local_port(&app), Some(18273));
    assert_eq!(local_open_url(&app).unwrap().path(), "/studio.html");
    app["local"]["open"] = serde_json::json!("http://localhost:18274/studio.html");
    assert_eq!(local_port(&app), Some(18274));
    app["local"] = serde_json::json!({"port": 18275});
    assert_eq!(local_port(&app), Some(18275));
    app["local"]["open"] = serde_json::json!("http://localhost.example:18274/");
    assert!(local_open_url(&app).is_none());
}

/// `local.open` 주소를 포트가 열리면 엶 (최대 30초). 이 PC 주소만
fn open_when_ready(app: &Value) {
    let Some(url) = local_open_url(app) else {
        return;
    };
    let Some(port) = url.port_or_known_default() else {
        return;
    };
    std::thread::spawn(move || {
        for _ in 0..150 {
            if port_open(port) {
                let _ = open::that(url.as_str());
                return;
            }
            std::thread::sleep(std::time::Duration::from_millis(200));
        }
    });
}

/// zip 묶음 안의 실행 설정 파일. 묶음을 굽는 쪽이 넣음 (KarmoMaid 는 packages/karmo-maid/karmo-launch.json)
const LAUNCH_FILE: &str = "karmo-launch.json";

/// zip 앱을 띄우는 법: 시작 파일, 실행 중을 볼 프로세스 이름, 터미널 숨김, 환경 변수
#[derive(Debug, Default, PartialEq)]
struct LaunchConf {
    entry: Option<String>,
    exe: Option<String>,
    hidden: bool,
    env: Vec<(String, String)>,
    /// 묶음 안 파일에서 읽었나. false 면 목록 (manifest) 값으로 물러선 것
    bundled: bool,
}

fn env_pairs(v: Option<&Value>) -> Vec<(String, String)> {
    v.and_then(|e| e.as_object())
        .map(|m| m.iter().filter_map(|(k, v)| v.as_str().map(|s| (k.clone(), s.to_string()))).collect())
        .unwrap_or_default()
}

/// 설치된 묶음의 karmo-launch.json 이 정본. 실행 설정은 그 설정을 아는 묶음과 같이 다님.
/// 파일이 없는 옛 묶음은 목록의 install.entry, install.exe, install.env 로 물러서되 터미널은 숨기지 않음.
/// 목록은 main 에서 바로 읽혀 옛 묶음에도 적용됨. 숨김을 모르는 옛 start.cmd 가 안 보이는 창에서 멈춰
/// 설치 폴더를 쥐었고 업데이트가 os error 32 로 막혔음 (2026-11-21 KarmoMaid 0.1.147 -> 0.1.148)
fn launch_conf(dir: Option<&Path>, app: &Value) -> LaunchConf {
    let bundled = dir
        .and_then(|d| std::fs::read_to_string(d.join(LAUNCH_FILE)).ok())
        .and_then(|text| serde_json::from_str::<Value>(text.trim_start_matches('\u{feff}')).ok())
        .filter(|v| v.get("schema").and_then(|s| s.as_u64()) == Some(1) && str_at(v, &["entry"]).is_some());
    match bundled {
        Some(v) => LaunchConf {
            entry: str_at(&v, &["entry"]).map(String::from),
            exe: str_at(&v, &["exe"]).map(String::from),
            hidden: str_at(&v, &["console"]) == Some("hidden"),
            env: env_pairs(v.get("env")),
            bundled: true,
        },
        None => LaunchConf {
            entry: str_at(app, &["install", "entry"]).map(String::from),
            exe: str_at(app, &["install", "exe"]).map(String::from),
            hidden: false,
            env: env_pairs(app.get("install").and_then(|i| i.get("env"))),
            bundled: false,
        },
    }
}

/// 실행 중을 볼 프로세스 이름. nsis 는 레지스트리의 MainBinaryName, zip 은 설치된 묶음의 실행 설정 (launch_conf)
fn exe_of(handle: &AppHandle, app: &Value) -> Option<String> {
    exe_in(zip_dir(handle, app).ok().as_deref(), app)
}

fn exe_in(dir: Option<&Path>, app: &Value) -> Option<String> {
    match format_of(app) {
        "nsis" => registry(str_at(app, &["install", "registry"])?)?.get("MainBinaryName").cloned(),
        "zip" => launch_conf(dir, app).exe,
        _ => None,
    }
}

/* ---------- 개발판 (2026-12-20) ----------
   한 앱에 설치판 (릴리스 zip, nsis) 과 개발판 (작업 폴더의 소스) 두 길. 목록은 `dev.path` (작업 폴더 기준 자리) 만 적고,
   띄우는 법은 그 자리의 karmo-launch.json `dev` 칸이 정본 (코드와 같이 다님, 묶음의 실행 설정과 같은 파일).
   두 판은 포트, 기억 폴더, 단축키가 같아 동시에 못 돎. 하나를 켜면 다른 하나를 먼저 끔.
   실행 중과 끄기는 프로세스 이름만으로 가르지 않고 실행 파일 자리로 가름. 이름이 같아 개발판이 켜져 있으면
   설치판도 켜진 것으로 보이고 끄기가 둘 다 껐음 */

/// 개발판 소스 자리. 목록에 `dev.path` 가 없으면 None
fn dev_dir(handle: &AppHandle, app: &Value) -> Option<PathBuf> {
    let rel = safe_rel(str_at(app, &["dev", "path"])?).ok()?;
    Some(Path::new(&workspace(handle)).join(rel))
}

/// 개발판 실행 설정. 자리의 karmo-launch.json `dev` 칸. 실행 파일 이름은 `dev.exe`, 없으면 바깥 `exe`
fn dev_conf(dir: &Path) -> Option<LaunchConf> {
    let text = std::fs::read_to_string(dir.join(LAUNCH_FILE)).ok()?;
    let v: Value = serde_json::from_str(text.trim_start_matches('\u{feff}')).ok()?;
    let d = v.get("dev")?;
    Some(LaunchConf {
        entry: Some(str_at(d, &["entry"])?.to_string()),
        exe: str_at(d, &["exe"]).or_else(|| str_at(&v, &["exe"])).map(String::from),
        hidden: str_at(d, &["console"]) == Some("hidden"),
        env: env_pairs(d.get("env")),
        bundled: true,
    })
}

/// 작업 폴더의 git 가지와 짧은 커밋 ("main 1a2b3c4"). git 을 띄우지 않고 .git 을 직접 읽음 (worktree 의 .git 파일 포함)
fn dev_version(dir: &Path) -> Option<String> {
    let mut cur = Some(dir);
    let mut git = None;
    while let Some(d) = cur {
        let g = d.join(".git");
        if g.is_dir() {
            git = Some(g);
            break;
        }
        if let Ok(text) = std::fs::read_to_string(&g) {
            let rel = text.trim().strip_prefix("gitdir:")?.trim().to_string();
            let p = Path::new(&rel);
            git = Some(if p.is_absolute() { p.to_path_buf() } else { d.join(p) });
            break;
        }
        cur = d.parent();
    }
    let git = git?;
    let common = std::fs::read_to_string(git.join("commondir"))
        .ok()
        .map(|c| {
            let p = PathBuf::from(c.trim());
            if p.is_absolute() { p } else { git.join(p) }
        })
        .unwrap_or_else(|| git.clone());
    let head = std::fs::read_to_string(git.join("HEAD")).ok()?;
    let head = head.trim();
    let Some(r) = head.strip_prefix("ref:").map(str::trim) else {
        return Some(head.chars().take(7).collect());
    };
    let branch = r.strip_prefix("refs/heads/").unwrap_or(r);
    let hash = [&git, &common]
        .iter()
        .find_map(|g| std::fs::read_to_string(g.join(r)).ok())
        .or_else(|| {
            std::fs::read_to_string(common.join("packed-refs"))
                .ok()?
                .lines()
                .find_map(|l| l.strip_suffix(r).map(|h| h.trim().to_string()))
        })?;
    Some(format!("{} {}", branch, hash.trim().chars().take(7).collect::<String>()))
}

/// 프로세스의 실행 파일 자리. 못 읽으면 None
#[cfg(windows)]
fn image_of(pid: u32) -> Option<PathBuf> {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, QueryFullProcessImageNameW, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h.is_null() {
            return None;
        }
        let mut buf = vec![0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, 0, buf.as_mut_ptr(), &mut len) != 0;
        CloseHandle(h);
        ok.then(|| PathBuf::from(String::from_utf16_lossy(&buf[..len as usize])))
    }
}

#[cfg(not(windows))]
fn image_of(_pid: u32) -> Option<PathBuf> {
    None
}

/// 자리 비교는 대소문자와 빗금 무시
fn under(path: &Path, root: &Path) -> bool {
    let norm = |p: &Path| p.to_string_lossy().replace('/', "\\").trim_end_matches('\\').to_lowercase();
    let (p, r) = (norm(path), norm(root));
    !r.is_empty() && (p == r || p.starts_with(&(r + "\\")))
}

/// 개발판 소유로 볼 자리: 개발판 소스가 든 저장소 (git 최상위). 창 프로그램은 그 저장소의 target 에서 뜸.
/// 작업 폴더 전체로 보면 다른 세션의 lane 에서 시험 중인 같은 이름 창까지 개발판으로 알고 껐음 (리뷰 2026-12-20).
/// 개발판이 없는 앱은 빈 자리 (아무것도 개발판 아님)
fn dev_root(handle: &AppHandle, app: &Value) -> PathBuf {
    dev_dir(handle, app).map(|d| git_top(&d).unwrap_or(d)).unwrap_or_default()
}

/// .git (폴더나 worktree 의 파일) 이 있는 가장 가까운 위 폴더
fn git_top(dir: &Path) -> Option<PathBuf> {
    let mut cur = Some(dir);
    while let Some(d) = cur {
        if d.join(".git").exists() {
            return Some(d.to_path_buf());
        }
        cur = d.parent();
    }
    None
}

/// 설치판의 실행 중 프로세스. 개발판이 있는 앱은 작업 폴더 안에서 뜬 같은 이름을 뺌. 자리를 못 읽으면 설치판으로 봄
fn release_pids(handle: &AppHandle, app: &Value, exe: &str) -> Vec<u32> {
    release_pids_at(app, exe, &dev_root(handle, app))
}

fn release_pids_at(app: &Value, exe: &str, dev_root: &Path) -> Vec<u32> {
    let pids = pids_of(exe);
    if app.get("dev").is_none() {
        return pids;
    }
    pids.into_iter().filter(|pid| !image_of(*pid).map(|i| under(&i, dev_root)).unwrap_or(false)).collect()
}

/// 개발판의 실행 중 창 프로세스 (개발판 저장소 안에서 뜬 것)
fn dev_pids(handle: &AppHandle, app: &Value, exe: &str) -> Vec<u32> {
    let root = dev_root(handle, app);
    if root.as_os_str().is_empty() {
        return Vec::new();
    }
    pids_of(exe).into_iter().filter(|pid| image_of(*pid).map(|i| under(&i, &root)).unwrap_or(false)).collect()
}

fn release_alive(handle: &AppHandle, app: &Value) -> bool {
    exe_of(handle, app).map(|exe| !release_pids(handle, app, &exe).is_empty()).unwrap_or(false)
}

fn dev_exe(handle: &AppHandle, app: &Value) -> Option<String> {
    dev_dir(handle, app).and_then(|d| dev_conf(&d)).and_then(|c| c.exe).or_else(|| exe_of(handle, app))
}

fn dev_alive(handle: &AppHandle, app: &Value) -> bool {
    remembered_run(handle, app, true).is_some() || dev_exe(handle, app).map(|exe| !dev_pids(handle, app, &exe).is_empty()).unwrap_or(false)
}

/// 개발판 끄기: 런처가 띄운 실행기 나무, 그다음 개발판 저장소에서 뜬 창 (터미널에서 켠 개발판).
/// 창 위의 실행기 (node, cmd) 는 런처 나무에 없으면 건드리지 않음. 사용자 터미널 셸이나 pid 를 물려받은 남의 node 일 수 있음.
/// 서버는 제 창이 닫히면 스스로 끝남 (web.ts openOwnWindow 의 onClosed)
fn stop_dev(handle: &AppHandle, app: &Value) -> Result<(), String> {
    let tree_ok = stop_remembered(handle, app, true);
    if let Some(exe) = dev_exe(handle, app) {
        for pid in dev_pids(handle, app, &exe) {
            kill_pid(pid);
        }
        for _ in 0..20 {
            if dev_pids(handle, app, &exe).is_empty() {
                break;
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
        if !dev_pids(handle, app, &exe).is_empty() {
            return Err("개발판 창을 못 끔".into());
        }
    }
    if !tree_ok {
        return Err("개발판 실행 프로세스를 못 끔".into());
    }
    log_line(handle, &format!("dev stop {}", safe_id(app).unwrap_or_default()));
    Ok(())
}

/// 설치판 끄기 (stop_app 의 설치판 갈래)
fn stop_release(handle: &AppHandle, app: &Value) -> Result<(), String> {
    if format_of(app) == "local" {
        return stop_local(handle, app);
    }
    let stopped = stop_blocking(app, exe_of(handle, app), &dev_root(handle, app));
    // 창이 이미 없어 위가 실패해도 남은 실행기는 정리
    if format_of(app) == "zip" {
        if !stop_remembered(handle, app, false) {
            return Err("남은 실행 프로세스를 못 끔".into());
        }
        if !release_alive(handle, app) {
            return Ok(());
        }
    }
    stopped
}

/// 개발판 띄우기. 설치판이 켜져 있으면 먼저 끔
fn launch_dev(handle: &AppHandle, app: &Value) -> Result<(), String> {
    let dir = dev_dir(handle, app).ok_or("이 앱은 개발판이 목록에 없음")?;
    let conf = dev_conf(&dir).ok_or_else(|| format!("개발판 실행 설정이 없음: {}", dir.join(LAUNCH_FILE).display()))?;
    if release_alive(handle, app) || remembered_run(handle, app, false).is_some() {
        stop_release(handle, app)?;
    }
    if dev_alive(handle, app) {
        // 방금 띄워 켜지는 중이면 또 띄우지 않음. 창이 떠 있으면 그대로
        if remembered_is_starting(handle, app, true) || dev_exe(handle, app).map(|e| !dev_pids(handle, app, &e).is_empty()).unwrap_or(false) {
            return Ok(());
        }
        stop_dev(handle, app)?;
    }
    let entry = safe_rel(conf.entry.as_deref().ok_or("개발판 시작 파일을 모름")?)?;
    // node 스크립트 (.mjs, .js) 는 node 로. 저장소의 .cmd 는 LF 로 받아져 한글과 겹치면 cmd 가 줄을 잘못 끊음
    let mut c = if entry.ends_with(".mjs") || entry.ends_with(".js") {
        let mut n = Command::new("node");
        n.arg(dir.join(&entry));
        n
    } else {
        Command::new(dir.join(&entry))
    };
    c.current_dir(&dir);
    let ws = workspace(handle);
    let d = dir.to_string_lossy().to_string();
    for (k, v) in &conf.env {
        c.env(k, v.replace("{workspace}", &ws).replace("{dir}", &d));
    }
    if conf.hidden {
        hide_console(&mut c);
    }
    let child = c.spawn().map_err(|e| e.to_string())?;
    remember_run(handle, app, true, child.id());
    log_line(handle, &format!("dev launch {} at {}", safe_id(app).unwrap_or_default(), d));
    Ok(())
}

fn fill_dev_status(handle: &AppHandle, app: &Value, st: &mut Status) {
    let Some(dir) = dev_dir(handle, app) else { return };
    if dev_conf(&dir).is_none() {
        return;
    }
    st.dev_available = true;
    st.dev_location = Some(dir.to_string_lossy().to_string());
    st.dev_version = dev_version(&dir);
    st.dev_running = dev_alive(handle, app);
}

fn status_blocking(handle: &AppHandle, app: &Value) -> Status {
    let mut st = Status::default();
    match format_of(app) {
        "zip" => match zip_dir(handle, app) {
            Ok(dir) => {
                if let Ok(v) = std::fs::read_to_string(dir.join(VERSION_FILE)) {
                    st.installed = true;
                    st.version = Some(v.trim().to_string());
                    st.location = Some(dir.to_string_lossy().to_string());
                    st.prev = std::fs::read_to_string(prev_dir(&dir).join(VERSION_FILE)).ok().map(|p| p.trim().to_string());
                }
            }
            Err(e) => st.error = Some(e),
        },
        "local" => match local_path(handle, app) {
            Ok(p) => {
                st.installed = p.exists();
                st.location = Some(p.to_string_lossy().to_string());
                st.running = local_port(app).map(port_open).unwrap_or(false);
            }
            Err(e) => st.error = Some(e),
        },
        _ => {
            if let Some(key) = str_at(app, &["install", "registry"]) {
                if let Some(reg) = registry(key) {
                    st.installed = true;
                    st.version = reg.get("DisplayVersion").cloned();
                    st.location = reg.get("InstallLocation").cloned();
                }
            }
        }
    }
    if st.installed && format_of(app) != "local" {
        st.running = release_alive(handle, app) || (format_of(app) == "zip" && remembered_run(handle, app, false).is_some());
    }
    fill_dev_status(handle, app, &mut st);
    if app.get("source").is_some() {
        match latest_of(app) {
            Ok(l) => {
                st.latest = l.version;
                st.pub_date = l.pub_date;
                st.download = l.url;
                st.signature = l.signature;
                st.sha256 = l.sha256;
                st.notes = l.notes;
                st.page = l.page;
            }
            Err(e) => st.error = Some(e),
        }
    }
    st
}

#[tauri::command]
async fn app_status(handle: AppHandle, app: Value) -> Result<Status, String> {
    tauri::async_runtime::spawn_blocking(move || status_blocking(&handle, &app))
        .await
        .map_err(|e| e.to_string())
}

/* 레지스트리와 프로세스는 Windows API 로 직접. 예전엔 reg, tasklist, taskkill 을 창 없이 띄웠는데
   "숨김 시스템 도구 실행 + exe 받아 실행" 조합이 다운로더 모양이라 Defender 가 런처를
   Trojan:Win32/Bearfoos.A!ml 로 지웠다 (2026-11-02, memo changes/launcher.md) */

/// HKCU Uninstall 키 하나의 값들 (문자열과 DWORD). 없으면 None
#[cfg(windows)]
fn registry(key: &str) -> Option<std::collections::HashMap<String, String>> {
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};
    let path = format!(r"Software\Microsoft\Windows\CurrentVersion\Uninstall\{}", key);
    let k = RegKey::predef(HKEY_CURRENT_USER).open_subkey(path).ok()?;
    let mut map = std::collections::HashMap::new();
    for (name, _) in k.enum_values().flatten() {
        let v = match k.get_value::<String, _>(&name) {
            Ok(s) => s,
            Err(_) => match k.get_value::<u32, _>(&name) {
                Ok(n) => n.to_string(),
                Err(_) => continue,
            },
        };
        map.insert(name, v.trim().trim_matches('"').to_string());
    }
    Some(map)
}

#[cfg(not(windows))]
fn registry(_key: &str) -> Option<std::collections::HashMap<String, String>> {
    None
}

/// 전체 프로세스 (id, 부모 id, 소문자 이름). ToolHelp 스냅샷 한 번
#[cfg(windows)]
fn procs() -> Vec<(u32, u32, String)> {
    use windows_sys::Win32::Foundation::{CloseHandle, INVALID_HANDLE_VALUE};
    use windows_sys::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };
    let mut out = Vec::new();
    unsafe {
        let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
        if snap == INVALID_HANDLE_VALUE {
            return out;
        }
        let mut e: PROCESSENTRY32W = std::mem::zeroed();
        e.dwSize = std::mem::size_of::<PROCESSENTRY32W>() as u32;
        let mut ok = Process32FirstW(snap, &mut e) != 0;
        while ok {
            let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
            let name = String::from_utf16_lossy(&e.szExeFile[..len]).to_lowercase();
            out.push((e.th32ProcessID, e.th32ParentProcessID, name));
            ok = Process32NextW(snap, &mut e) != 0;
        }
        CloseHandle(snap);
    }
    out
}

#[cfg(not(windows))]
fn procs() -> Vec<(u32, u32, String)> {
    Vec::new()
}

/// 이름이 exe 인 프로세스 id 들 (대소문자 무시)
fn pids_of(exe: &str) -> Vec<u32> {
    let want = exe.to_lowercase();
    procs().into_iter().filter(|p| p.2 == want).map(|p| p.0).collect()
}

/// exe 를 띄운 실행기 (start.cmd 의 cmd, 서버 node). 부모 쪽으로 최대 3단, 이 두 이름만
/// 창만 끄면 컴패니언 node 서버가 포트를 쥔 채 남던 문제 (2026-11-03)
#[cfg(test)]
fn launcher_chain(exe: &str) -> Vec<u32> {
    launcher_chain_of(&pids_of(exe))
}

/// 주어진 창 프로세스들 위의 실행기 (cmd, node). 설치판만 가려 끌 때.
/// 부모는 자식보다 먼저 태어난 것만. 부모가 죽고 그 pid 를 물려받은 남의 프로세스를 끄지 않게
fn launcher_chain_of(pids: &[u32]) -> Vec<u32> {
    let all = procs();
    let mut out = Vec::new();
    for child in all.iter().filter(|p| pids.contains(&p.0)) {
        let mut ppid = child.1;
        let mut younger = proc_born(child.0);
        for _ in 0..3 {
            match all.iter().find(|p| p.0 == ppid && p.0 != 0) {
                Some(p) if p.2 == "node.exe" || p.2 == "cmd.exe" => {
                    let born = proc_born(p.0);
                    match (born, younger) {
                        (Some(b), Some(y)) if b <= y => {}
                        _ => break,
                    }
                    if !out.contains(&p.0) {
                        out.push(p.0);
                    }
                    younger = born;
                    ppid = p.1;
                }
                _ => break,
            }
        }
    }
    out
}

/// 강제 종료. 못 끄면 false
#[cfg(windows)]
fn kill_pid(pid: u32) -> bool {
    use windows_sys::Win32::Foundation::CloseHandle;
    use windows_sys::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_TERMINATE};
    unsafe {
        let h = OpenProcess(PROCESS_TERMINATE, 0, pid);
        if h.is_null() {
            return false;
        }
        let ok = TerminateProcess(h, 1) != 0;
        CloseHandle(h);
        ok
    }
}

#[cfg(not(windows))]
fn kill_pid(_pid: u32) -> bool {
    false
}

/// 이름이 exe 인 것 전부 강제 종료. 하나라도 못 끄면 false
#[cfg(test)]
fn kill_all(exe: &str) -> bool {
    pids_of(exe).into_iter().fold(true, |all, pid| kill_pid(pid) && all)
}

#[cfg(test)]
fn is_running(exe: &str) -> bool {
    !pids_of(exe).is_empty()
}

/// 프로세스가 만들어진 시각 (FILETIME 100ns). 못 읽으면 None. pid 재사용 판별용
#[cfg(windows)]
fn proc_born(pid: u32) -> Option<u64> {
    use windows_sys::Win32::Foundation::{CloseHandle, FILETIME};
    use windows_sys::Win32::System::Threading::{GetExitCodeProcess, GetProcessTimes, OpenProcess, PROCESS_QUERY_LIMITED_INFORMATION};
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
        if h.is_null() {
            return None;
        }
        let zero = FILETIME { dwLowDateTime: 0, dwHighDateTime: 0 };
        let (mut born, mut exit, mut kernel, mut user) = (zero, zero, zero, zero);
        let mut code = 0u32;
        // 끝난 프로세스도 누가 손잡이를 쥐고 있으면 열림. 종료 코드가 STILL_ACTIVE (259) 일 때만 산 것
        let ok = GetProcessTimes(h, &mut born, &mut exit, &mut kernel, &mut user) != 0 && GetExitCodeProcess(h, &mut code) != 0 && code == 259;
        CloseHandle(h);
        ok.then(|| ((born.dwHighDateTime as u64) << 32) | born.dwLowDateTime as u64)
    }
}

#[cfg(not(windows))]
fn proc_born(_pid: u32) -> Option<u64> {
    None
}

/// 런처가 띄운 실행기 (zip 앱의 start.cmd) 를 적어 두는 파일. downloads/<id>.run, 내용은 pid 와 만든 시각
/// 창 프로그램 이름만 보면 창 없이 남은 cmd 와 node 를 못 봄. 그것들이 설치 폴더를 쥐어 업데이트가
/// os error 32 로 막혔음 (2026-11-21 KarmoMaid 0.1.147 -> 0.1.148)
/// 개발판은 `<id>.dev.run` 으로 따로 적음
fn run_file(handle: &AppHandle, app: &Value, dev: bool) -> Option<PathBuf> {
    Some(downloads_dir(handle).ok()?.join(format!("{}{}.run", safe_id(app).ok()?, if dev { ".dev" } else { "" })))
}

fn remember_run(handle: &AppHandle, app: &Value, dev: bool, pid: u32) {
    if let (Some(file), Some(born)) = (run_file(handle, app, dev), proc_born(pid)) {
        if let Some(dir) = file.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(file, format!("{} {}", pid, born));
    }
}

/// 적어 둔 실행기가 아직 그 프로세스면 pid. 끝났거나 pid 가 다른 프로세스로 재사용됐으면 None 이고 기록을 지움
fn remembered_run(handle: &AppHandle, app: &Value, dev: bool) -> Option<u32> {
    let file = run_file(handle, app, dev)?;
    let text = std::fs::read_to_string(&file).ok()?;
    let alive = parse_run(&text).filter(|(pid, born)| proc_born(*pid) == Some(*born)).map(|(pid, _)| pid);
    // 읽은 사이에 새 실행이 기록을 바꿨으면 지우지 않음. 1초마다 도는 확인이 막 띄운 개발판 기록을 지워 두 번 띄웠음 (리뷰 2026-12-20)
    if alive.is_none() && std::fs::read_to_string(&file).ok().as_deref() == Some(text.as_str()) {
        let _ = std::fs::remove_file(&file);
    }
    alive
}

fn parse_run(text: &str) -> Option<(u32, u64)> {
    let mut parts = text.split_whitespace();
    let pid = parts.next()?.parse().ok()?;
    let born = parts.next()?.parse().ok()?;
    parts.next().is_none().then_some((pid, born))
}

/// root 와 그 자손 전부. root 가 맨 앞
/// 실행기 (cmd) 부터 꺼야 함. 서버가 먼저 죽으면 cmd 가 오류 코드를 보고 알림 창을 띄움
fn tree_of(all: &[(u32, u32, String)], root: u32) -> Vec<u32> {
    let mut out = vec![root];
    let mut i = 0;
    while i < out.len() {
        let parent = out[i];
        for p in all.iter().filter(|p| p.1 == parent && p.0 != 0) {
            if !out.contains(&p.0) {
                out.push(p.0);
            }
        }
        i += 1;
    }
    out
}

/// 런처가 띄운 실행기와 그 자손을 끔. 남은 것이 없으면 true
fn stop_remembered(handle: &AppHandle, app: &Value, dev: bool) -> bool {
    let Some(root) = remembered_run(handle, app, dev) else { return true };
    let Some(root_born) = proc_born(root) else { return true };
    // 자손은 뿌리보다 늦게 만들어진 것만. 죽은 프로세스의 pid 를 물려받은 남의 프로세스를 끄지 않게
    let tree: Vec<(u32, u64)> = tree_of(&procs(), root)
        .into_iter()
        .filter_map(|pid| proc_born(pid).map(|born| (pid, born)))
        .filter(|(pid, born)| *pid == root || *born >= root_born)
        .collect();
    for (pid, _) in &tree {
        kill_pid(*pid);
    }
    let alive = |list: &[(u32, u64)]| -> Vec<(u32, u64)> { list.iter().copied().filter(|(pid, born)| proc_born(*pid) == Some(*born)).collect() };
    for _ in 0..20 {
        if alive(&tree).is_empty() {
            let _ = remembered_run(handle, app, dev);
            return true;
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    // 못 끈 것이 남으면 그것을 다시 적어 둠. 뿌리만 죽고 서버가 남아도 다음에 다시 정리
    if let (Some((pid, born)), Some(file)) = (alive(&tree).first().copied(), run_file(handle, app, dev)) {
        let _ = std::fs::write(file, format!("{} {}", pid, born));
    }
    false
}

/// 방금 (60초 안) 띄운 실행기인가. 창 프로그램이 뜨기 전 몇 초는 남은 것이 아니라 켜지는 중
fn remembered_is_starting(handle: &AppHandle, app: &Value, dev: bool) -> bool {
    let Some(born) = remembered_run(handle, app, dev).and_then(proc_born) else { return false };
    let unix = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_nanos() / 100).unwrap_or(0) as u64;
    // FILETIME 은 1601년 기준 100ns
    let now = unix + 116_444_736_000_000_000;
    now.saturating_sub(born) < 60 * 10_000_000
}

/// 폴더 옮기기. 방금 끈 프로세스가 손잡이를 놓는 데 잠깐 걸려 2초까지 다시 시도
fn rename_patient(from: &Path, to: &Path) -> std::io::Result<()> {
    let mut last = Ok(());
    for _ in 0..10 {
        last = std::fs::rename(from, to);
        if last.is_ok() {
            break;
        }
        std::thread::sleep(std::time::Duration::from_millis(200));
    }
    last
}

/// 실행 중인 것만 가볍게. 화면이 1초마다 부름 (최신 판은 다시 안 받음)
#[tauri::command]
async fn running_status(handle: AppHandle, app: Value) -> Result<Value, String> {
    // 창 프로그램이 없어도 런처가 띄운 실행기가 살아 있으면 실행 중. 끄기 버튼이 보여야 정리할 수 있음
    tauri::async_runtime::spawn_blocking(move || {
        let release = running_blocking(&handle, &app) || (format_of(&app) == "zip" && remembered_run(&handle, &app, false).is_some());
        let dev = app.get("dev").is_some() && dev_alive(&handle, &app);
        serde_json::json!({ "release": release, "dev": dev })
    })
    .await
    .map_err(|e| e.to_string())
}

fn running_blocking(handle: &AppHandle, app: &Value) -> bool {
    if format_of(app) == "local" {
        return local_port(app).map(port_open).unwrap_or(false);
    }
    release_alive(handle, app)
}

/// 끄기. 창 닫기만으로는 트레이로 숨는 앱이 실행 중으로 남음 (2026-09-25 KarmoLab)
/// nsis 앱은 먼저 `<exe> --quit` 로 트레이 끝내기와 같은 길, 그 인자를 모르는 옛 판은 3초 뒤 강제 종료.
/// zip 앱은 바로 강제 종료, 띄운 cmd 와 node 도 같이
#[tauri::command]
async fn stop_app(handle: AppHandle, app: Value, channel: Option<String>) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if channel.as_deref() == Some("dev") {
            stop_dev(&handle, &app)
        } else {
            stop_release(&handle, &app)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 로컬 항목의 명령 (`local.run`, `local.stop`). `{path}` 자리에 찾은 파일. 없으면 None
fn local_command(app: &Value, key: &str, path: &Path) -> Option<Vec<String>> {
    let p = path.to_string_lossy();
    let list = app.get("local")?.get(key)?.as_array()?;
    let out: Vec<String> = list.iter().filter_map(|x| x.as_str()).map(|s| s.replace("{path}", &p)).collect();
    (!out.is_empty()).then_some(out)
}

/// 로컬 서버 끄기. 목록의 `local.stop` 명령을 돌리고 포트가 닫히길 기다림 (최대 15초)
fn stop_local(handle: &AppHandle, app: &Value) -> Result<(), String> {
    let path = local_path(handle, app)?;
    let run = local_command(app, "stop", &path).ok_or("이 항목은 끄는 명령이 목록에 없음")?;
    let port = local_port(app).ok_or("이 항목은 포트가 목록에 없음")?;
    let (cmd, args) = run.split_first().ok_or("local.stop 이 비어 있음")?;
    let mut c = Command::new(cmd);
    c.args(args);
    if let Some(d) = path.parent() {
        c.current_dir(d);
    }
    let status = c.status().map_err(|e| e.to_string())?;
    if !status.success() {
        log_line(handle, &format!("local stop failed: {:?}", status.code()));
        return Err(format!("끄기 명령이 {:?} 로 끝남", status.code()));
    }
    for _ in 0..150 {
        if !port_open(port) {
            log_line(handle, &format!("local stop done, port {}", port));
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    log_line(handle, &format!("local stop timeout, port {}", port));
    Err(format!("끄기 명령은 끝났지만 {} 포트가 아직 열려 있음", port))
}

/// 설치판만 끔. 같은 이름의 개발판 창은 건드리지 않음 (release_pids)
fn stop_blocking(app: &Value, exe: Option<String>, dev_root: &Path) -> Result<(), String> {
    let exe = exe.ok_or("끌 프로세스 이름 모름")?;
    let alive = || !release_pids_at(app, &exe, dev_root).is_empty();
    if format_of(app) == "nsis" {
        let reg = registry(str_at(app, &["install", "registry"]).unwrap_or_default()).ok_or("설치 안 됨")?;
        if let Some(dir) = reg.get("InstallLocation") {
            let _ = Command::new(Path::new(dir).join(&exe)).arg("--quit").spawn();
        }
        for _ in 0..30 {
            if !alive() {
                return Ok(());
            }
            std::thread::sleep(std::time::Duration::from_millis(100));
        }
    }
    let pids = release_pids_at(app, &exe, dev_root);
    if format_of(app) == "zip" {
        // 바깥 (cmd) 부터. 서버가 먼저 죽으면 cmd 가 오류 코드를 보고 알림 창을 띄움
        for pid in launcher_chain_of(&pids).into_iter().rev() {
            kill_pid(pid);
        }
    }
    for pid in &pids {
        kill_pid(*pid);
    }
    for _ in 0..20 {
        if !alive() {
            return Ok(());
        }
        std::thread::sleep(std::time::Duration::from_millis(100));
    }
    Err("끄기 실패".into())
}

fn str_at<'a>(v: &'a Value, path: &[&str]) -> Option<&'a str> {
    let mut cur = v;
    for p in path {
        cur = cur.get(*p)?;
    }
    cur.as_str()
}

/* ---------- 설치, 실행, 제거 ---------- */

/// 설치 프로그램과 제거 프로그램은 한 번에 하나. 받기와 zip 풀기는 앱마다 동시에 돎
fn native_setup_turn() -> std::sync::MutexGuard<'static, ()> {
    static TURN: std::sync::Mutex<()> = std::sync::Mutex::new(());
    TURN.lock().unwrap_or_else(|e| e.into_inner())
}

#[derive(Serialize, Clone)]
struct Progress {
    id: String,
    got: u64,
    total: u64,
    phase: String,
}

/// zip 안 이름. UTF-8 이 아니면 CP949 (Windows PowerShell 5.1 의 Compress-Archive 가 한글 이름을 그렇게 씀)
fn zip_name(raw: &[u8]) -> String {
    match std::str::from_utf8(raw) {
        Ok(s) => s.to_string(),
        Err(_) => encoding_rs::EUC_KR.decode(raw).0.to_string(),
    }
}

/// 옆 폴더에 다 풀고 나서 바꿔 끼움. 중간에 실패하면 깔린 판은 그대로
/// 새 폴더에 다 풀고 판 번호까지 적은 뒤 바꿔 끼움. 도중에 꺼져도 옛 판이 멀쩡하거나, 새 판이 완전함
fn extract_zip(file: &Path, dest: &Path, version: &str) -> Result<(), String> {
    let tmp = dest.with_extension("new");
    let _ = std::fs::remove_dir_all(&tmp);
    std::fs::create_dir_all(&tmp).map_err(|e| e.to_string())?;
    let mut z = zip::ZipArchive::new(std::fs::File::open(file).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
    for i in 0..z.len() {
        let mut e = z.by_index(i).map_err(|e| e.to_string())?;
        let name = zip_name(e.name_raw());
        let dir_entry = name.ends_with('/') || name.ends_with('\\');
        let rel = safe_rel(name.trim_end_matches(['/', '\\']))?;
        let out = tmp.join(&rel);
        if dir_entry {
            std::fs::create_dir_all(&out).map_err(|e| e.to_string())?;
            continue;
        }
        if let Some(p) = out.parent() {
            std::fs::create_dir_all(p).map_err(|e| e.to_string())?;
        }
        let mut f = std::fs::File::create(&out).map_err(|e| e.to_string())?;
        std::io::copy(&mut e, &mut f).map_err(|e| e.to_string())?;
    }
    std::fs::write(tmp.join(VERSION_FILE), version).map_err(|e| e.to_string())?;
    if dest.exists() {
        /* 판이 바뀔 때만 옛 판 보관. 같은 판 다시 설치로 더 옛 판을 잃지 않게 */
        let same = std::fs::read_to_string(dest.join(VERSION_FILE)).map(|v| v.trim() == version).unwrap_or(false);
        if same {
            std::fs::remove_dir_all(dest).map_err(|e| format!("옛 판을 못 지움 (실행 중인지 확인): {}", e))?;
        } else {
            let prev = prev_dir(dest);
            let _ = std::fs::remove_dir_all(&prev);
            rename_patient(dest, &prev).map_err(|e| format!("옛 판을 못 옮김. 이 앱의 폴더를 쓰는 프로그램 (터미널, 탐색기, 남은 서버) 을 닫고 다시: {}", e))?;
        }
    }
    std::fs::rename(&tmp, dest).map_err(|e| e.to_string())
}

/// 바로 전 판을 보관하는 폴더. `apps/<id>.prev`
fn prev_dir(dest: &Path) -> PathBuf {
    dest.with_extension("prev")
}

/// 지금 판과 보관한 판을 맞바꿈. 중간에 실패하면 원래대로 되돌림
fn swap_with_prev(dest: &Path) -> Result<(), String> {
    let prev = prev_dir(dest);
    if !prev.join(VERSION_FILE).is_file() {
        return Err("되돌릴 판이 없음".into());
    }
    let hold = dest.with_extension("swap");
    let _ = std::fs::remove_dir_all(&hold);
    rename_patient(dest, &hold).map_err(|e| format!("지금 판을 못 옮김. 이 앱의 폴더를 쓰는 프로그램 (터미널, 탐색기, 남은 서버) 을 닫고 다시: {}", e))?;
    if let Err(e) = std::fs::rename(&prev, dest) {
        let _ = std::fs::rename(&hold, dest);
        return Err(e.to_string());
    }
    std::fs::rename(&hold, &prev).map_err(|e| e.to_string())
}

/// 바로 전 판으로 되돌리기. zip 앱만, 꺼져 있을 때만
#[tauri::command]
async fn rollback_app(handle: AppHandle, app: Value) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        if format_of(&app) != "zip" {
            return Err("zip 앱만 되돌릴 수 있음".into());
        }
        if release_alive(&handle, &app) {
            return Err("실행 중. 끈 뒤에 다시".into());
        }
        if !stop_remembered(&handle, &app, false) {
            return Err("남은 실행 프로세스를 못 끔. 런처를 다시 켠 뒤에 다시".into());
        }
        let dest = zip_dir(&handle, &app)?;
        let result = swap_with_prev(&dest);
        log_line(&handle, &format!("rollback {}: {:?}", safe_id(&app).unwrap_or_default(), result));
        result
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 받는 중인 것을 멈춤. 설치 단계에 들어간 뒤에는 안 멈춤
static CANCEL_INSTALL: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());

fn cancel_list() -> std::sync::MutexGuard<'static, Vec<String>> {
    CANCEL_INSTALL.lock().unwrap_or_else(|e| e.into_inner())
}

/// 앱마다 따로 받으므로 취소도 앱별
#[tauri::command]
fn cancel_install(id: String) {
    cancel_list().push(id);
}

/// 일시정지 요청. 받은 조각을 남기고 멈춤
static PAUSE_INSTALL: std::sync::Mutex<Vec<String>> = std::sync::Mutex::new(Vec::new());
/// 화면이 이 글자로 일시정지와 실패를 가름
const PAUSED_TEXT: &str = "일시정지함";

fn pause_list() -> std::sync::MutexGuard<'static, Vec<String>> {
    PAUSE_INSTALL.lock().unwrap_or_else(|e| e.into_inner())
}

#[tauri::command]
fn pause_install(id: String) {
    pause_list().push(id);
}

fn downloads_dir(handle: &AppHandle) -> Result<PathBuf, String> {
    /* %TEMP% 에 exe 를 받아 실행하는 것도 다운로더 모양이라 런처 자기 캐시 폴더에 받음 */
    Ok(handle.path().app_cache_dir().map_err(|e| e.to_string())?.join("downloads"))
}

/// 파일 이름용 판 번호. 숫자, 글자, 점, 하이픈만
fn safe_version(version: &str) -> String {
    version.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '.' || *c == '-').collect()
}

/// 앱의 받다 만 조각 삭제. `keep` 은 남길 파일 이름
fn remove_parts(dir: &Path, id: &str, keep: Option<&str>) {
    let prefix = format!("{}-", id);
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        if name.starts_with(&prefix) && name.ends_with(".part") && Some(name.as_str()) != keep {
            let _ = std::fs::remove_file(entry.path());
        }
    }
}

/// 일시정지한 앱의 조각 버리기
#[tauri::command]
fn discard_partial(handle: AppHandle, app: Value) -> Result<(), String> {
    remove_parts(&downloads_dir(&handle)?, &safe_id(&app)?, None);
    Ok(())
}

/// 드라이브 남은 공간. 못 재면 None
#[cfg(windows)]
fn free_space(dir: &Path) -> Option<u64> {
    use windows_sys::Win32::Storage::FileSystem::GetDiskFreeSpaceExW;
    let path = wide(&dir.to_string_lossy());
    let mut free: u64 = 0;
    let ok = unsafe { GetDiskFreeSpaceExW(path.as_ptr(), &mut free, std::ptr::null_mut(), std::ptr::null_mut()) };
    (ok != 0).then_some(free)
}

#[cfg(not(windows))]
fn free_space(_dir: &Path) -> Option<u64> {
    None
}

/// zip 을 풀면 커지는 만큼의 여유. 실제 압축률은 받기 전에 모름
const ZIP_EXTRACT_FACTOR: u64 = 3;

/// 받기와 설치에 필요한 공간. nsis 는 받을 나머지와 전체 크기만큼 (설치 프로그램이 풀 자리), zip 은 풀 자리까지
fn space_needed(format: &str, total: u64, have: u64) -> u64 {
    let left = total.saturating_sub(have);
    if format == "zip" {
        left + total.saturating_mul(ZIP_EXTRACT_FACTOR)
    } else {
        left + total
    }
}

fn fmt_size(bytes: u64) -> String {
    const GB: f64 = 1024.0 * 1024.0 * 1024.0;
    const MB: f64 = 1024.0 * 1024.0;
    let b = bytes as f64;
    if b >= GB { format!("{:.1}GB", b / GB) } else { format!("{:.0}MB", b / MB) }
}

/// 런처 로그. 토큰과 비밀값은 넘기지 않음
const LOG_MAX_BYTES: u64 = 1024 * 1024;

/// 유닉스 초를 UTC 시각 글자로
fn utc_stamp(secs: u64) -> String {
    let days = (secs / 86400) as i64;
    let rest = secs % 86400;
    let z = days + 719468;
    let era = z.div_euclid(146097);
    let doe = z.rem_euclid(146097);
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    format!("{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z", year, month, day, rest / 3600, rest % 3600 / 60, rest % 60)
}

fn log_line(handle: &AppHandle, text: &str) {
    let Ok(dir) = handle.path().app_log_dir() else { return };
    if std::fs::create_dir_all(&dir).is_err() {
        return;
    }
    let file = dir.join("launcher.log");
    if std::fs::metadata(&file).map(|m| m.len() > LOG_MAX_BYTES).unwrap_or(false) {
        let _ = std::fs::rename(&file, dir.join("launcher.old.log"));
    }
    let secs = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0);
    let clean: String = text.chars().map(|c| if c.is_control() { ' ' } else { c }).take(2000).collect();
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(&file) {
        let _ = writeln!(f, "{} {}", utc_stamp(secs), clean);
    }
}

#[tauri::command]
fn log_event(handle: AppHandle, text: String) {
    log_line(&handle, &text);
}

#[tauri::command]
fn open_logs(handle: AppHandle) -> Result<(), String> {
    let dir = handle.path().app_log_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    open::that(dir).map_err(|e| e.to_string())
}

#[tauri::command]
fn notify_user(handle: AppHandle, title: String, body: String) -> Result<(), String> {
    use tauri_plugin_notification::NotificationExt;
    handle.notification().builder().title(title).body(body).show().map_err(|e| e.to_string())
}

/// 받기 (진행을 `install-progress` 로), 확인, 설치.
/// nsis 는 릴리스 서명 (minisign) 이 맞을 때만 설치 프로그램을 인자와 함께 실행, zip 은 sha256 이 맞을 때만 풂.
/// GitHub 자산 API 주소는 `Accept: application/octet-stream` 이라야 파일이 옴
#[tauri::command]
async fn install_app(handle: AppHandle, app: Value, url: String, version: String, signature: String, sha256: String) -> Result<(), String> {
    let format = format_of(&app).to_string();
    if format == "nsis" && signature.trim().is_empty() {
        return Err("서명이 없는 판은 설치하지 않음".into());
    }
    if format == "zip" && sha256.trim().is_empty() {
        return Err("sha256 이 없는 판은 풀지 않음".into());
    }
    if format != "nsis" && format != "zip" {
        return Err(format!("받아서 까는 형식이 아님: {}", format));
    }
    const ALLOWED: [&str; 3] = [
        "https://github.com/mascari4615/",
        "https://api.github.com/repos/mascari4615/",
        LAPTOP_DL,
    ];
    if !ALLOWED.iter().any(|p| url.starts_with(p)) {
        return Err(format!("허용 안 된 주소: {}", url));
    }
    let id = safe_id(&app)?;
    cancel_list().retain(|x| x != &id);
    pause_list().retain(|x| x != &id);
    let log_handle = handle.clone();
    let log_id = id.clone();
    let version_for_log = version.clone();
    log_line(&log_handle, &format!("install start {} {}", log_id, version));
    let done = tauri::async_runtime::spawn_blocking(move || {
        let say = |got: u64, total: u64, phase: &str| {
            let _ = handle.emit("install-progress", Progress { id: id.clone(), got, total, phase: phase.to_string() });
        };
        let dir = downloads_dir(&handle)?;
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let file: PathBuf = dir.join(if format == "zip" { format!("{}.zip", id) } else { format!("{}-setup.exe", id) });
        /* 판마다 조각 하나. 다른 판 조각은 이어 쓰면 안 됨 */
        let part_name = format!("{}-{}.part", id, safe_version(&version));
        let part = dir.join(&part_name);
        remove_parts(&dir, &id, Some(&part_name));
        let mut have = std::fs::metadata(&part).map(|m| m.len()).unwrap_or(0);
        let mut res = match request_from(&url, Some("application/octet-stream"), have) {
            Ok(r) => r,
            Err(e) if have > 0 && e.starts_with("416") => {
                /* 조각이 이미 전체거나 어긋남. 처음부터 */
                let _ = std::fs::remove_file(&part);
                have = 0;
                request_from(&url, Some("application/octet-stream"), 0)?
            }
            Err(e) => return Err(e),
        };
        if res.status().as_u16() != 206 {
            have = 0;
        }
        log_line(&handle, &format!("download {} from {} status {}", id, have, res.status().as_u16()));
        let total = res.content_length().map(|n| n + have).unwrap_or(0);
        if let Some(free) = free_space(&dir) {
            let need = space_needed(&format, total, have);
            if total > 0 && free < need {
                return Err(format!("디스크 공간 부족. 필요 약 {}, 남음 {}", fmt_size(need), fmt_size(free)));
            }
        }
        /* sha256 은 받으면서 잼. WM zip 은 2GB 가까이라 통째로 메모리에 올리지 않음 */
        use sha2::Digest;
        let mut hasher = sha2::Sha256::new();
        if have > 0 && format == "zip" {
            let mut old = std::fs::File::open(&part).map_err(|e| e.to_string())?;
            std::io::copy(&mut old, &mut hasher).map_err(|e| e.to_string())?;
        }
        let mut out = std::fs::OpenOptions::new()
            .create(true)
            .write(true)
            .append(have > 0)
            .truncate(have == 0)
            .open(&part)
            .map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; 256 * 1024];
        let mut got: u64 = have;
        let mut last: u64 = have;
        say(got, total, "download");
        loop {
            if cancel_list().contains(&id) {
                drop(out);
                let _ = std::fs::remove_file(&part);
                return Err("취소함".into());
            }
            if pause_list().contains(&id) {
                return Err(PAUSED_TEXT.into());
            }
            let n = res.read(&mut buf).map_err(|e| format!("받기 끊김: {}", strip_url(&e.to_string())))?;
            if n == 0 {
                break;
            }
            out.write_all(&buf[..n]).map_err(|e| e.to_string())?;
            hasher.update(&buf[..n]);
            got += n as u64;
            if got - last > 1024 * 1024 {
                last = got;
                say(got, total, "download");
            }
        }
        drop(out);
        if total > 0 && got < total {
            return Err(format!("받기가 끊김 ({} / {}). 다음에 이어 받음", fmt_size(got), fmt_size(total)));
        }
        std::fs::rename(&part, &file).map_err(|e| e.to_string())?;
        say(got, total, "verify");
        let checked = if format == "zip" {
            same_sha256(hasher.finalize().as_slice(), &sha256)
        } else {
            std::fs::read(&file).map_err(|e| e.to_string()).and_then(|bytes| verify_signature(&bytes, &signature))
        };
        if let Err(e) = checked {
            let _ = std::fs::remove_file(&file);
            return Err(e);
        }
        if format == "zip" {
            say(got, total, "install");
            let dest = zip_dir(&handle, &app)?;
            if release_alive(&handle, &app) {
                let _ = std::fs::remove_file(&file);
                return Err("실행 중. 끈 뒤에 다시".into());
            }
            if remembered_is_starting(&handle, &app, false) {
                let _ = std::fs::remove_file(&file);
                return Err("실행 중. 끈 뒤에 다시".into());
            }
            // 창은 없는데 남은 실행기 (멈춘 start.cmd, 서버) 는 폴더를 쥐므로 먼저 정리
            if !stop_remembered(&handle, &app, false) {
                let _ = std::fs::remove_file(&file);
                log_line(&handle, &format!("install blocked {}: leftover launcher process", safe_id(&app).unwrap_or_default()));
                return Err("남은 실행 프로세스를 못 끔. 런처를 다시 켠 뒤에 다시".into());
            }
            let r = extract_zip(&file, &dest, version.trim());
            let _ = std::fs::remove_file(&file);
            r?;
        } else {
            let args: Vec<String> = app
                .get("install")
                .and_then(|i| i.get("args"))
                .and_then(|a| a.as_array())
                .map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect())
                .unwrap_or_default();
            say(got, total, "wait");
            let turn = native_setup_turn();
            say(got, total, "install");
            let status = Command::new(&file).args(&args).status().map_err(|e| e.to_string())?;
            drop(turn);
            let _ = std::fs::remove_file(&file);
            if !status.success() {
                return Err(format!("설치 프로그램이 {:?} 로 끝남", status.code()));
            }
        }
        say(got, total, "done");
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?;
    match &done {
        Ok(()) => log_line(&log_handle, &format!("install done {} {}", log_id, version_for_log)),
        Err(e) => log_line(&log_handle, &format!("install stop {} {}: {}", log_id, version_for_log, e)),
    }
    done
}

/// 콘솔 창 없이 띄움. 자식 (cmd 아래 node) 도 숨은 콘솔을 이어받아 창이 안 뜸
#[cfg(windows)]
fn hide_console(c: &mut Command) {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;
    c.creation_flags(CREATE_NO_WINDOW);
}

#[cfg(not(windows))]
fn hide_console(_c: &mut Command) {}

/// 실행. nsis 는 레지스트리의 설치 자리와 본 실행 파일, zip 은 풀린 묶음의 실행 설정 (launch_conf),
/// local 은 `local.run` (명령과 인자, `{path}` 자리에 찾은 파일). 모두 보이는 창으로
#[tauri::command]
async fn launch_app(handle: AppHandle, app: Value, args: Option<Vec<String>>, channel: Option<String>) -> Result<(), String> {
    // 남은 실행기 정리가 최대 2초 걸려 화면을 막지 않게 따로 돌림
    tauri::async_runtime::spawn_blocking(move || {
        if channel.as_deref() == Some("dev") {
            launch_dev(&handle, &app)
        } else {
            launch_blocking(handle, app, args)
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

fn launch_blocking(handle: AppHandle, app: Value, args: Option<Vec<String>>) -> Result<(), String> {
    let args = args.unwrap_or_default();
    // 개발판이 켜져 있으면 먼저 끔. 포트와 기억 폴더가 같음
    if app.get("dev").is_some() && dev_alive(&handle, &app) {
        stop_dev(&handle, &app)?;
    }
    match format_of(&app) {
        "zip" => {
            let dir = zip_dir(&handle, &app)?;
            let conf = launch_conf(Some(&dir), &app);
            let entry = safe_rel(conf.entry.as_deref().ok_or("시작 파일을 모름 (묶음의 karmo-launch.json 도 목록의 install.entry 도 없음)")?)?;
            let mut c = Command::new(dir.join(entry));
            c.current_dir(&dir).args(&args);
            /* 환경 변수: {workspace} 는 설정의 작업 폴더, {dir} 은 풀린 폴더.
               컴패니언은 저장소 밖에 풀려 이웃 (memo, 게임 저장소) 을 못 찾아서 작업 폴더를 알려 줌 */
            let ws = workspace(&handle);
            let d = dir.to_string_lossy().to_string();
            for (k, v) in &conf.env {
                c.env(k, v.replace("{workspace}", &ws).replace("{dir}", &d));
            }
            /* 터미널 숨김은 묶음이 스스로 적었을 때만 (launch_conf). 실행기 (start.cmd) 의 창을 숨기고 서버 글은 앱이 제 판에서 보여 줌.
               컴패니언이 열 때마다 터미널이 같이 뜨던 문제 (사용자 2026-11-16) */
            if conf.hidden {
                hide_console(&mut c);
            }
            if !conf.bundled {
                log_line(&handle, &format!("launch {}: no {} in bundle, manifest fallback, console visible", safe_id(&app).unwrap_or_default(), LAUNCH_FILE));
            }
            if !release_alive(&handle, &app) {
                // 방금 띄워 창이 뜨는 중이면 또 띄우지 않음
                if remembered_is_starting(&handle, &app, false) {
                    return Ok(());
                }
                // 창 없이 남은 실행기는 정리부터. 겹치면 포트 충돌로 숨은 채 멈춤
                if !stop_remembered(&handle, &app, false) {
                    return Err("남은 실행 프로세스를 못 끔. 런처를 다시 켠 뒤에 다시".into());
                }
            }
            let child = c.spawn().map_err(|e| e.to_string())?;
            remember_run(&handle, &app, false, child.id());
        }
        "local" => {
            let path = local_path(&handle, &app)?;
            if !path.exists() {
                return Err(format!("이 PC 에 없음: {}", path.display()));
            }
            /* 서버가 이미 떠 있으면 또 켜면 포트 충돌. 브라우저만 */
            if local_port(&app).map(port_open).unwrap_or(false) {
                open_when_ready(&app);
                return Ok(());
            }
            let run = local_command(&app, "run", &path).unwrap_or_else(|| vec![path.to_string_lossy().to_string()]);
            let (cmd, args) = run.split_first().ok_or("local.run 이 비어 있음")?;
            let mut c = Command::new(cmd);
            c.args(args);
            if let Some(d) = path.parent() {
                c.current_dir(d);
            }
            c.spawn().map_err(|e| e.to_string())?;
            open_when_ready(&app);
        }
        _ => {
            let reg = registry(str_at(&app, &["install", "registry"]).ok_or("install.registry 없음")?).ok_or("설치 안 됨")?;
            let dir = reg.get("InstallLocation").ok_or("설치 자리 모름")?;
            let exe = reg.get("MainBinaryName").ok_or("실행 파일 이름 모름")?;
            Command::new(PathBuf::from(dir).join(exe)).args(&args).spawn().map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
async fn uninstall_app(handle: AppHandle, app: Value) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || match format_of(&app) {
        "zip" => {
            if release_alive(&handle, &app) {
                return Err("실행 중. 끈 뒤에 다시".into());
            }
            if !stop_remembered(&handle, &app, false) {
                return Err("남은 실행 프로세스를 못 끔. 런처를 다시 켠 뒤에 다시".into());
            }
            let dir = zip_dir(&handle, &app)?;
            let _ = std::fs::remove_dir_all(prev_dir(&dir));
            std::fs::remove_dir_all(&dir).map_err(|e| e.to_string())
        }
        "local" => Err("로컬 항목은 런처가 지우지 않음".into()),
        _ => {
            let reg = registry(str_at(&app, &["install", "registry"]).ok_or("install.registry 없음")?).ok_or("설치 안 됨")?;
            let un = reg.get("UninstallString").ok_or("제거 프로그램 모름")?;
            let _turn = native_setup_turn();
            let status = Command::new(un).arg("/S").status().map_err(|e| e.to_string())?;
            if !status.success() {
                return Err(format!("제거 프로그램이 {:?} 로 끝남", status.code()));
            }
            Ok(())
        }
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("https 주소만".into());
    }
    open::that(url).map_err(|e| e.to_string())
}

/// 비공개 그림 경로는 memo 의 마스코트 폴더 바로 아래 파일만
fn private_image_path(path: &str) -> Result<(String, &'static str), String> {
    const ROOT: &str = "data/launcher/mascots/";
    let rel = safe_rel(path)?;
    let name = rel.strip_prefix(ROOT).ok_or_else(|| format!("허용 안 된 경로: {}", path))?;
    if name.is_empty() || name.contains('/') {
        return Err(format!("허용 안 된 경로: {}", path));
    }
    let mime = if name.ends_with(".webp") {
        "image/webp"
    } else if name.ends_with(".png") {
        "image/png"
    } else {
        return Err(format!("그림 파일이 아님: {}", path));
    };
    Ok((rel, mime))
}

/// 비공개 항목의 마스코트. 토큰으로 받아 하루 동안 캐시, 못 받으면 옛 캐시. 화면에는 data 주소로 줌
#[tauri::command]
async fn private_image(handle: AppHandle, path: String) -> Result<String, String> {
    use base64::Engine;
    tauri::async_runtime::spawn_blocking(move || {
        const FRESH: std::time::Duration = std::time::Duration::from_secs(24 * 60 * 60);
        let (rel, mime) = private_image_path(&path)?;
        let name = rel.rsplit('/').next().ok_or("파일 이름 없음")?;
        let dir = handle.path().app_cache_dir().map_err(|e| e.to_string())?.join("mascots");
        let file = dir.join(name);
        let fresh = std::fs::metadata(&file)
            .and_then(|m| m.modified())
            .ok()
            .and_then(|t| t.elapsed().ok())
            .map(|age| age < FRESH)
            .unwrap_or(false);
        let bytes = if fresh {
            std::fs::read(&file).map_err(|e| e.to_string())?
        } else {
            let got = request(&format!("{}memo/contents/{}", OWNER_API, rel), Some("application/vnd.github.raw"))
                .and_then(|r| r.bytes().map_err(|e| e.to_string()));
            match got {
                Ok(b) => {
                    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
                    std::fs::write(&file, &b).map_err(|e| e.to_string())?;
                    b.to_vec()
                }
                Err(e) => std::fs::read(&file).map_err(|_| e)?,
            }
        };
        Ok(format!("data:{};base64,{}", mime, base64::engine::general_purpose::STANDARD.encode(bytes)))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 앱이 깔린 폴더 열기 (Steam 로컬 파일 보기, Hub Show in Explorer)
#[tauri::command]
async fn open_location(handle: AppHandle, app: Value) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let dir = match format_of(&app) {
            "zip" => zip_dir(&handle, &app)?,
            "local" => local_path(&handle, &app)?.parent().ok_or("상위 폴더 없음")?.to_path_buf(),
            _ => {
                let reg = registry(str_at(&app, &["install", "registry"]).ok_or("install.registry 없음")?).ok_or("설치 안 됨")?;
                PathBuf::from(reg.get("InstallLocation").ok_or("설치 자리 모름")?)
            }
        };
        if !dir.exists() {
            return Err(format!("폴더 없음: {}", dir.display()));
        }
        open::that(dir).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 닫기 버튼을 "끝내기" 로 설정했을 때
#[tauri::command]
fn quit_app(handle: AppHandle) {
    handle.exit(0);
}

/// 런처 자신의 새 판. 있으면 판 번호, 없으면 None (tauri-plugin-updater, 엔드포인트는 tauri.conf 의 launcher-updater 릴리스)
#[tauri::command]
async fn self_update_check(app: AppHandle) -> Result<Option<String>, String> {
    /* 로컬 개발 판이 공개 판으로 설치본을 덮어쓰지 않게 */
    if cfg!(debug_assertions) {
        return Ok(None);
    }
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|e| e.to_string())?;
    match updater.check().await {
        Ok(Some(u)) => {
            log_line(&app, &format!("self update found {}", u.version));
            Ok(Some(u.version.clone()))
        }
        Ok(None) => Ok(None),
        Err(e) => {
            log_line(&app, &format!("self update check failed: {}", e));
            Err(e.to_string())
        }
    }
}

/// 새 판을 받아 설치하고 다시 켬. 받는 동안 `self-update-progress` (받은 바이트, 전체)
#[tauri::command]
async fn self_update_install(app: AppHandle) -> Result<(), String> {
    use tauri_plugin_updater::UpdaterExt;
    let updater = app.updater().map_err(|e| e.to_string())?;
    let Some(update) = updater.check().await.map_err(|e| e.to_string())? else {
        return Err("새 판이 없음".into());
    };
    /* 설치 프로그램이 다시 켤 때 인자를 못 넘김. 트레이에 숨어 있었으면 다음 한 번도 숨어서 켜짐 */
    let hidden = app.get_webview_window("main").and_then(|w| w.is_visible().ok()).map(|v| !v).unwrap_or(false);
    write_setting(&app, "start_hidden_once", Value::from(hidden))?;
    let mut got: u64 = 0;
    let handle = app.clone();
    let done = update
        .download_and_install(
            move |chunk, total| {
                got += chunk as u64;
                let _ = handle.emit("self-update-progress", (got, total.unwrap_or(0)));
            },
            || {},
        )
        .await;
    if let Err(e) = done {
        /* 실패하면 표시를 지움. 안 그러면 다음에 손으로 켤 때 창이 안 뜸 */
        let _ = write_setting(&app, "start_hidden_once", Value::from(false));
        log_line(&app, &format!("self update install failed: {}", e));
        return Err(e.to_string());
    }
    log_line(&app, "self update installed, restart");
    app.restart();
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

/// PC 간 런처 설정. 비공개 memo 의 파일 하나, 토큰이 있을 때만. 기기 현황은 Dash 몫이라 여기 안 넣음
const SYNC_API: &str = "https://api.github.com/repos/mascari4615/memo/contents/data/launcher/sync.json";

/// 파일 내용과 sha. 파일이 아직 없으면 data 와 sha 모두 null
#[tauri::command]
async fn sync_pull() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(|| {
        if token().is_none() {
            return Err("GitHub 로그인이 없음".to_string());
        }
        let res = match request(SYNC_API, Some("application/vnd.github+json")) {
            Ok(r) => r,
            Err(e) if e.starts_with("404") => return Ok(serde_json::json!({ "data": null, "sha": null })),
            Err(e) => return Err(e),
        };
        let body: Value = serde_json::from_str(&res.text().map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        let sha = body.get("sha").cloned().unwrap_or(Value::Null);
        use base64::Engine;
        let b64: String = body.get("content").and_then(|c| c.as_str()).unwrap_or("").chars().filter(|c| !c.is_whitespace()).collect();
        let bytes = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|e| e.to_string())?;
        let data: Value = serde_json::from_slice(&bytes).map_err(|e| e.to_string())?;
        Ok(serde_json::json!({ "data": data, "sha": sha }))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// 파일 쓰기. sha 가 어긋나면 GitHub 가 409 를 돌려줘 화면이 다시 합침
#[tauri::command]
async fn sync_push(handle: AppHandle, data: Value, sha: Option<String>) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let t = token().ok_or("GitHub 로그인이 없음")?;
        use base64::Engine;
        let text = serde_json::to_string_pretty(&data).map_err(|e| e.to_string())? + "\n";
        let mut body = serde_json::json!({
            "message": "chore(launcher): PC 간 설정 맞춤",
            "content": base64::engine::general_purpose::STANDARD.encode(text),
        });
        if let Some(s) = sha {
            body["sha"] = Value::from(s);
        }
        let res = client()?
            .put(SYNC_API)
            .bearer_auth(t)
            .header("Content-Type", "application/json")
            .body(body.to_string())
            .send()
            .map_err(|e| e.to_string())?;
        let code = res.status().as_u16();
        if !res.status().is_success() {
            log_line(&handle, &format!("sync push failed {}", code));
            return Err(format!("{}", code));
        }
        log_line(&handle, "sync push done");
        let out: Value = serde_json::from_str(&res.text().map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        out.get("content").and_then(|c| c.get("sha")).and_then(|s| s.as_str()).map(String::from).ok_or("sha 없음".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(serde::Deserialize)]
struct TrayApp {
    id: String,
    name: String,
}

/// 트레이 메뉴. 열기, 실행 (설치된 앱), 업데이트 확인, 끝내기
fn tray_menu(app: &AppHandle, apps: &[TrayApp]) -> tauri::Result<tauri::menu::Menu<tauri::Wry>> {
    use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu};
    let open = MenuItem::with_id(app, "open", "열기", true, None::<&str>)?;
    let check = MenuItem::with_id(app, "check", "업데이트 확인", true, None::<&str>)?;
    let line = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "quit", "끝내기", true, None::<&str>)?;
    let items: Vec<MenuItem<tauri::Wry>> = apps
        .iter()
        .map(|a| MenuItem::with_id(app, format!("run:{}", a.id), &a.name, true, None::<&str>))
        .collect::<tauri::Result<_>>()?;
    let refs: Vec<&dyn IsMenuItem<tauri::Wry>> = items.iter().map(|i| i as &dyn IsMenuItem<tauri::Wry>).collect();
    let run = Submenu::with_items(app, "실행", !refs.is_empty(), &refs)?;
    Menu::with_items(app, &[&open, &run, &check, &line, &quit])
}

#[tauri::command]
fn set_tray_apps(handle: AppHandle, apps: Vec<TrayApp>) -> Result<(), String> {
    let menu = tray_menu(&handle, &apps).map_err(|e| e.to_string())?;
    let tray = handle.tray_by_id("main").ok_or("트레이 없음")?;
    tray.set_menu(Some(menu)).map_err(|e| e.to_string())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        /* 두 번째로 켜면 새 창 대신 떠 있는 창을 앞으로 */
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
            /* 트레이 (Steam 처럼 창을 닫아도 남음). 왼쪽 누르기는 창 열기. 실행 목록은 화면이 set_tray_apps 로 채움 */
            log_line(app.handle(), &format!("start v{}", app.package_info().version));
            let menu = tray_menu(app.handle(), &[])?;
            /* 창과 트레이 아이콘을 파일에서 직접 박음. 기본 창 아이콘에 맡겼더니 작업 표시줄이 옛 별 아이콘으로
               돌아갔다 (사용자 2026-09-25 "계속 예전 아이콘으로 돌아가") */
            let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/128x128@2x.png"))?;
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.set_icon(icon.clone());
                /* 창은 숨은 채로 만들어짐 (tauri.conf visible false). 트레이 시작이 아니면 여기서 보임 */
                let once = read_settings(app.handle()).get("start_hidden_once").and_then(|v| v.as_bool()).unwrap_or(false);
                if once {
                    let _ = write_setting(app.handle(), "start_hidden_once", Value::from(false));
                }
                if !once && !std::env::args().any(|a| a == TRAY_ARG) {
                    let _ = w.show();
                }
            }
            let tray = TrayIconBuilder::with_id("main")
                .tooltip("Karmo Launcher")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .icon(icon);
            tray.on_menu_event(|app, event| match event.id.as_ref() {
                "open" => show_main(app),
                "quit" => app.exit(0),
                "check" => {
                    let _ = app.emit("tray-check", ());
                }
                other => {
                    if let Some(id) = other.strip_prefix("run:") {
                        let _ = app.emit("tray-run", id.to_string());
                    }
                }
            })
            .on_tray_icon_event(|tray, event| {
                if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                    show_main(tray.app_handle());
                }
            })
            .build(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            fetch_manifest,
            app_status,
            running_status,
            stop_app,
            self_update_check,
            self_update_install,
            install_app,
            launch_app,
            uninstall_app,
            open_url,
            github_status,
            github_set_token,
            github_use_git_login,
            github_clear,
            laptop_dl_status,
            laptop_dl_set,
            laptop_dl_check,
            laptop_builds,
            get_settings,
            set_workspace,
            save_prefs,
            set_autostart,
            cancel_install,
            pause_install,
            discard_partial,
            rollback_app,
            sync_pull,
            sync_push,
            log_event,
            open_logs,
            notify_user,
            set_tray_apps,
            open_location,
            private_image,
            quit_app
        ])
        .run(tauri::generate_context!())
        .expect("런처를 띄우지 못함");
}

#[cfg(test)]
mod tests {
    #[test]
    fn strip_url_drops_address() {
        let e = "error decoding response body for url (https://laptop.mascari4615.com/dl/a.zip?exp=1&sig=abc): closed";
        assert_eq!(super::strip_url(e), "error decoding response body: closed");
        assert_eq!(super::strip_url("plain"), "plain");
    }
    use super::*;

    #[test]
    fn laptop_rows_keeps_pc_zip_only() {
        let list = serde_json::json!({ "rows": [
            { "platform": "windows", "artifact": { "file": "WitchMendokusai-windows.zip" }, "download": "https://laptop.mascari4615.com/dl/a/WitchMendokusai-windows.zip?exp=1&sig=x" },
            { "platform": "android", "artifact": { "file": "WitchMendokusai.apk" }, "download": "https://laptop.mascari4615.com/dl/b/WitchMendokusai.apk?exp=1&sig=x" },
            { "platform": "windows", "artifact": null, "download": null },
            { "platform": "windows", "artifact": { "file": "x.zip" }, "download": "https://evil.example/dl/x.zip" }
        ]});
        let rows = laptop_rows(&list);
        assert_eq!(rows.len(), 1);
        assert_eq!(str_at(&rows[0], &["platform"]), Some("windows"));
    }

    fn zip_with(path: &Path, name: &str, body: &[u8]) {
        let f = std::fs::File::create(path).unwrap();
        let mut z = zip::ZipWriter::new(f);
        z.start_file(name, zip::write::SimpleFileOptions::default()).unwrap();
        z.write_all(body).unwrap();
        z.finish().unwrap();
    }

    #[test]
    fn update_keeps_previous_version_and_swaps_back() {
        let root = std::env::temp_dir().join(format!("karmo-prev-test-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        let dest = root.join("app");
        let file = root.join("a.zip");
        let read = |d: &Path| std::fs::read_to_string(d.join(VERSION_FILE)).unwrap();

        zip_with(&file, "x.txt", b"one");
        extract_zip(&file, &dest, "1").unwrap();
        assert!(!prev_dir(&dest).exists());
        assert!(swap_with_prev(&dest).is_err());

        zip_with(&file, "x.txt", b"two");
        extract_zip(&file, &dest, "2").unwrap();
        assert_eq!(read(&dest), "2");
        assert_eq!(read(&prev_dir(&dest)), "1");

        /* 같은 판을 다시 깔아도 옛 판은 남음 */
        extract_zip(&file, &dest, "2").unwrap();
        assert_eq!(read(&prev_dir(&dest)), "1");

        swap_with_prev(&dest).unwrap();
        assert_eq!(read(&dest), "1");
        assert_eq!(std::fs::read(dest.join("x.txt")).unwrap(), b"one");
        assert_eq!(read(&prev_dir(&dest)), "2");
        std::fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn space_needed_counts_left_and_install() {
        const MB: u64 = 1024 * 1024;
        assert_eq!(space_needed("nsis", 10 * MB, 0), 20 * MB);
        assert_eq!(space_needed("nsis", 10 * MB, 4 * MB), 16 * MB);
        assert_eq!(space_needed("zip", 10 * MB, 10 * MB), 30 * MB);
        assert_eq!(space_needed("zip", 10 * MB, 20 * MB), 30 * MB);
    }

    #[test]
    fn tree_of_lists_descendants_children_first_and_ignores_others() {
        let all = vec![
            (10, 1, "cmd.exe".to_string()),
            (11, 10, "conhost.exe".to_string()),
            (12, 10, "node.exe".to_string()),
            (13, 12, "karmo-maid.exe".to_string()),
            (20, 1, "cmd.exe".to_string()),
            (21, 20, "node.exe".to_string()),
        ];
        let tree = tree_of(&all, 10);
        assert_eq!(tree.len(), 4);
        assert_eq!(tree[0], 10);
        assert!(tree.iter().position(|p| *p == 12).unwrap() < tree.iter().position(|p| *p == 13).unwrap());
        assert!(!tree.contains(&20) && !tree.contains(&21));
        assert_eq!(tree_of(&all, 99), vec![99]);
    }

    #[test]
    fn parse_run_needs_pid_and_birth_only() {
        assert_eq!(parse_run("123 456"), Some((123, 456)));
        assert_eq!(parse_run(" 123  456 "), Some((123, 456)));
        assert_eq!(parse_run("123"), None);
        assert_eq!(parse_run("123 456 789"), None);
        assert_eq!(parse_run("abc 456"), None);
    }

    #[cfg(windows)]
    #[test]
    fn proc_born_is_stable_for_a_live_process() {
        let me = std::process::id();
        let born = proc_born(me).expect("own process");
        assert!(born > 0);
        assert_eq!(proc_born(me), Some(born));
    }

    #[cfg(windows)]
    #[test]
    fn a_hung_hidden_launcher_tree_is_found_and_killed() {
        // 숨은 채 멈춘 start.cmd 흉내: 입력을 영영 기다리는 cmd 와 그 자식
        let mut child = Command::new("cmd").args(["/c", "ping -n 60 127.0.0.1 >nul"]).spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(600));
        let root = child.id();
        let born = proc_born(root).expect("child");
        let tree = tree_of(&procs(), root);
        assert!(tree.len() >= 2, "cmd 의 자식 ping 을 못 찾음: {:?}", tree);
        for pid in &tree {
            assert!(kill_pid(*pid) || proc_born(*pid).is_none());
        }
        let _ = child.wait();
        drop(child);
        // 끝난 뒤에는 같은 프로세스로 치지 않고 자손도 남지 않음
        assert_ne!(proc_born(root), Some(born));
        assert_eq!(tree_of(&procs(), root), vec![root]);
    }

    #[test]
    fn rename_patient_moves_a_folder() {
        let dir = std::env::temp_dir().join(format!("kl-rename-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(dir.join("a")).unwrap();
        rename_patient(&dir.join("a"), &dir.join("b")).unwrap();
        assert!(dir.join("b").is_dir() && !dir.join("a").exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn utc_stamp_known_values() {
        assert_eq!(utc_stamp(0), "1970-01-01T00:00:00Z");
        assert_eq!(utc_stamp(1793883626), "2026-11-05T13:00:26Z");
        assert_eq!(utc_stamp(951782400), "2000-02-29T00:00:00Z");
    }

    #[test]
    fn safe_version_keeps_only_file_safe_chars() {
        assert_eq!(safe_version("0.1.21"), "0.1.21");
        assert_eq!(safe_version("..\\x/y v1"), "..xyv1");
    }

    #[test]
    fn remove_parts_only_touches_this_app() {
        let dir = std::env::temp_dir().join(format!("karmo-parts-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        for name in ["wm-1.part", "wm-2.part", "wm-setup.exe", "dash-1.part"] {
            std::fs::write(dir.join(name), b"x").unwrap();
        }
        remove_parts(&dir, "wm", Some("wm-2.part"));
        assert!(!dir.join("wm-1.part").exists());
        assert!(dir.join("wm-2.part").exists());
        assert!(dir.join("wm-setup.exe").exists());
        assert!(dir.join("dash-1.part").exists());
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// 이 PC 의 KarmoLab 설치 기록과 최신 판 읽기 (네트워크, 레지스트리 실측). `cargo test -- --ignored`
    #[test]
    #[ignore]
    fn karmolab_status_live() {
        let reg = registry("KarmoLab").expect("KarmoLab 레지스트리");
        assert!(reg.contains_key("DisplayVersion"));
        let latest: Value = serde_json::from_str(&get_text("https://github.com/mascari4615/KarmoLab/releases/latest/download/latest.json").unwrap()).unwrap();
        assert!(str_at(&latest, &["platforms", "windows-x86_64-nsis", "url"]).is_some());
        println!("installed {:?} latest {:?}", reg.get("DisplayVersion"), latest.get("version"));
    }

    #[test]
    fn not_running_for_unknown_exe() {
        assert!(!is_running("karmo-launcher-no-such-app.exe"));
    }

    /// 탐색기는 늘 떠 있음. 있는 것을 있다고 읽는지
    #[test]
    fn under_ignores_case_and_slashes() {
        assert!(under(Path::new("C:/Users/A/repos/K/x/target/debug/karmo-maid.exe"), Path::new(r"c:\users\a\repos\k")));
        assert!(!under(Path::new(r"C:\Users\A\repos\K2\a.exe"), Path::new(r"C:\Users\A\repos\K")));
        assert!(!under(Path::new(r"C:\a.exe"), Path::new("")));
    }

    #[test]
    fn dev_conf_reads_the_dev_section() {
        let dir = fresh_dir("dev-conf");
        std::fs::write(dir.join(LAUNCH_FILE), r#"{ "schema": 1, "entry": "scripts/start.cmd", "exe": "karmo-maid.exe", "dev": { "entry": "scripts/dev-start.cmd", "console": "hidden", "env": { "A": "{workspace}" } } }"#).unwrap();
        let c = dev_conf(&dir).expect("dev 칸");
        assert_eq!(c.entry.as_deref(), Some("scripts/dev-start.cmd"));
        assert_eq!(c.exe.as_deref(), Some("karmo-maid.exe"));
        assert!(c.hidden);
        assert_eq!(c.env, vec![("A".to_string(), "{workspace}".to_string())]);
        std::fs::write(dir.join(LAUNCH_FILE), r#"{ "schema": 1, "entry": "scripts/start.cmd" }"#).unwrap();
        assert!(dev_conf(&dir).is_none(), "dev 칸이 없으면 개발판 없음");
    }

    #[test]
    fn dev_version_reads_branch_and_commit() {
        let dir = fresh_dir("dev-version");
        let git = dir.join(".git");
        std::fs::create_dir_all(git.join("refs/heads")).unwrap();
        std::fs::write(git.join("HEAD"), "ref: refs/heads/main\n").unwrap();
        std::fs::write(git.join("refs/heads/main"), "1a2b3c4d5e6f\n").unwrap();
        std::fs::create_dir_all(dir.join("packages/app")).unwrap();
        assert_eq!(dev_version(&dir.join("packages/app")).as_deref(), Some("main 1a2b3c4"));
        std::fs::remove_file(git.join("refs/heads/main")).unwrap();
        std::fs::write(git.join("packed-refs"), "# pack-refs\n9f8e7d6c5b4a refs/heads/main\n").unwrap();
        assert_eq!(dev_version(&dir).as_deref(), Some("main 9f8e7d6"));
    }

    #[test]
    fn git_top_finds_the_repo_root() {
        let dir = fresh_dir("git-top");
        std::fs::create_dir_all(dir.join(".git")).unwrap();
        std::fs::create_dir_all(dir.join("packages/app")).unwrap();
        assert_eq!(git_top(&dir.join("packages/app")).as_deref(), Some(dir.as_path()));
        let lane = fresh_dir("git-top-lane");
        std::fs::write(lane.join(".git"), "gitdir: x").unwrap();
        assert_eq!(git_top(&lane).as_deref(), Some(lane.as_path()), "worktree 의 .git 파일도 최상위");
    }

    #[test]
    fn release_pids_without_dev_keeps_all() {
        let app = serde_json::json!({ "id": "x" });
        assert!(!release_pids_at(&app, "explorer.exe", Path::new(r"C:\Windows")).is_empty());
        let dev_app = serde_json::json!({ "id": "x", "dev": { "path": "a" } });
        assert!(release_pids_at(&dev_app, "explorer.exe", Path::new(r"C:\Windows")).is_empty(), "개발판 자리 안의 같은 이름은 설치판이 아님");
    }

    #[test]
    fn running_for_explorer() {
        assert!(is_running("explorer.exe"));
    }

    /// 떠 있는 KarmoLab 을 끄고 실행 중이 아닌지 (실제로 끔). `cargo test karmolab_stop_live -- --ignored`
    #[test]
    #[ignore]
    fn karmolab_stop_live() {
        let app = serde_json::json!({ "id": "karmolab", "install": { "format": "nsis", "registry": "KarmoLab" } });
        let exe = exe_in(None, &app).expect("KarmoLab 레지스트리");
        assert!(is_running(&exe), "먼저 KarmoLab 을 켜 둔다");
        stop_blocking(&app, Some(exe.clone()), Path::new("")).unwrap();
        assert!(!is_running(&exe));
    }

    /// 실제 KarmoLab 최신 설치 파일을 받아 latest.json 의 서명으로 확인 (네트워크 수십 MB). `cargo test -- --ignored`
    #[test]
    #[ignore]
    fn karmolab_signature_live() {
        let app: Value = serde_json::json!({
            "id": "karmolab",
            "source": { "url": "https://github.com/mascari4615/KarmoLab/releases/latest/download/latest.json", "platform": "windows-x86_64-nsis" }
        });
        let l = latest_of(&app).unwrap();
        let bytes = client().unwrap().get(l.url.unwrap()).header("Accept", "application/octet-stream").send().unwrap().bytes().unwrap();
        verify_signature(&bytes, l.signature.as_deref().unwrap()).expect("서명 확인");
        let mut bad = bytes.to_vec();
        bad[1000] ^= 0xff;
        assert!(verify_signature(&bad, l.signature.as_deref().unwrap()).is_err(), "한 바이트 바뀐 파일은 거절");
    }

    /// 컴패니언 zip: 공개 릴리스에서 찾고, 받고, sha256 확인, 한 바이트 바꾸면 거절, 풀어서 한글 이름과 시작 파일 확인.
    /// `cargo test karmo_maid_zip_live -- --ignored`
    #[test]
    #[ignore]
    fn karmo_maid_zip_live() {
        let app = serde_json::json!({
            "id": "karmo-maid",
            "source": { "type": "gh-release", "repo": "mascari4615/KarmoLab", "tag_prefix": "karmo-maid-v", "asset_prefix": "karmo-maid-", "asset_suffix": ".zip" }
        });
        let l = latest_of(&app).unwrap();
        let sha = l.sha256.expect("GitHub digest");
        let bytes = request(&l.url.unwrap(), Some("application/octet-stream")).unwrap().bytes().unwrap();
        verify_sha256(&bytes, &sha).expect("sha256");
        let mut bad = bytes.to_vec();
        bad[100] ^= 0xff;
        assert!(verify_sha256(&bad, &sha).is_err());
        let base = std::env::temp_dir().join("karmo-launcher-zip-test");
        let _ = std::fs::remove_dir_all(&base);
        std::fs::create_dir_all(&base).unwrap();
        let file = base.join("c.zip");
        std::fs::write(&file, &bytes).unwrap();
        let dest = base.join("karmo-maid");
        extract_zip(&file, &dest, "test").unwrap();
        assert!(dest.join("scripts").join("start.cmd").exists());
        assert!(dest.join("karmo-maid.exe").exists());
        // 실행 설정은 묶음 안에서. 목록에 install 값이 하나도 없어도 띄울 수 있어야 함
        let conf = launch_conf(Some(&dest), &serde_json::json!({ "id": "karmo-maid", "install": { "format": "zip" } }));
        assert!(conf.bundled, "묶음에 karmo-launch.json 이 있음");
        assert!(dest.join(conf.entry.as_deref().unwrap()).exists());
        assert!(dest.join(conf.exe.as_deref().unwrap()).exists());
        assert!(conf.hidden);
        let names: Vec<String> = std::fs::read_dir(dest.join("characters")).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().to_string()).collect();
        println!("version {:?} characters {:?}", l.version, names);
        assert!(names.iter().any(|n| n.chars().any(|c| ('\u{AC00}'..='\u{D7A3}').contains(&c))), "한글 이름이 깨지지 않음");
        let _ = std::fs::remove_dir_all(&base);
    }

    fn zip_app_with_manifest_launch() -> Value {
        serde_json::json!({
            "id": "karmo-maid",
            "install": {
                "format": "zip", "entry": "scripts/start.cmd", "exe": "karmo-maid.exe", "console": "hidden",
                "env": { "KARMO_MAID_WORKSPACE": "{workspace}", "KARMO_MAID_CONSOLE": "hidden" }
            }
        })
    }

    fn fresh_dir(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("{}-{}", name, std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        dir
    }

    /// 이름이 바뀐 앱: 옛 id 폴더를 새 id 로 옮기고, 새 폴더가 있으면 둘 다 그대로
    #[test]
    fn adopt_previous_dir_moves_old_install() {
        let apps = fresh_dir("launcher-adopt");
        std::fs::create_dir_all(apps.join("companion")).unwrap();
        std::fs::write(apps.join("companion").join("karmo-launch.json"), "{}").unwrap();
        std::fs::create_dir_all(apps.join("companion.prev")).unwrap();
        let app = serde_json::json!({ "id": "karmo-maid", "previous_ids": ["companion", "../evil"] });
        assert_eq!(previous_ids(&app), vec!["companion"]);
        let dir = apps.join("karmo-maid");
        adopt_previous_dir(&apps, &dir, &app);
        assert!(dir.join("karmo-launch.json").exists());
        assert!(!apps.join("companion").exists());
        assert!(apps.join("karmo-maid.prev").is_dir(), "되돌리기용 전 판도 같이 옮김");
        assert!(!apps.join("companion.prev").exists());

        std::fs::create_dir_all(apps.join("companion")).unwrap();
        adopt_previous_dir(&apps, &dir, &app);
        assert!(apps.join("companion").exists(), "새 폴더가 있으면 옛 폴더를 건드리지 않음");
    }

    /// 설정 파일이 없는 옛 묶음: 목록 값으로 띄우되 목록이 숨기라고 해도 터미널은 숨기지 않음
    #[test]
    fn old_bundle_without_launch_file_never_hides_console() {
        let dir = fresh_dir("karmo-launch-old");
        let app = zip_app_with_manifest_launch();
        let conf = launch_conf(Some(&dir), &app);
        assert!(!conf.bundled);
        assert!(!conf.hidden, "옛 묶음에 새 설정을 얹지 않음");
        assert_eq!(conf.entry.as_deref(), Some("scripts/start.cmd"));
        assert_eq!(conf.exe.as_deref(), Some("karmo-maid.exe"));
        assert!(conf.env.contains(&("KARMO_MAID_WORKSPACE".to_string(), "{workspace}".to_string())));
        // 설치 전 (폴더 없음) 도 같은 길
        assert_eq!(launch_conf(None, &app), conf);
        assert_eq!(exe_in(Some(&dir), &app).as_deref(), Some("karmo-maid.exe"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// 설정 파일이 있는 묶음: 그 파일이 전부. 목록 값은 섞이지 않음
    #[test]
    fn bundle_launch_file_wins_over_manifest() {
        let dir = fresh_dir("karmo-launch-new");
        let app = zip_app_with_manifest_launch();
        // 머리에 BOM 이 붙어도 읽음 (Windows 편집기)
        let body = format!("{}{}", '\u{feff}', r#"{ "schema": 1, "entry": "run/go.cmd", "exe": "maid.exe", "console": "hidden", "env": { "A": "{dir}" } }"#);
        std::fs::write(dir.join(LAUNCH_FILE), body).unwrap();
        let conf = launch_conf(Some(&dir), &app);
        assert_eq!(
            conf,
            LaunchConf { entry: Some("run/go.cmd".into()), exe: Some("maid.exe".into()), hidden: true, env: vec![("A".into(), "{dir}".into())], bundled: true }
        );
        assert_eq!(exe_in(Some(&dir), &app).as_deref(), Some("maid.exe"));
        // 목록에 실행 값이 하나도 없어도 묶음만으로 띄움
        let bare = serde_json::json!({ "id": "karmo-maid", "install": { "format": "zip" } });
        assert_eq!(launch_conf(Some(&dir), &bare), conf);
        // 숨김을 안 적은 묶음은 보이는 창
        std::fs::write(dir.join(LAUNCH_FILE), r#"{ "schema": 1, "entry": "a.cmd" }"#).unwrap();
        assert!(!launch_conf(Some(&dir), &app).hidden);
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// 깨졌거나 모르는 판의 설정 파일은 없는 것으로 봄 (목록 값, 보이는 창)
    #[test]
    fn broken_launch_file_falls_back_visible() {
        let dir = fresh_dir("karmo-launch-bad");
        for body in ["{ not json", r#"{ "schema": 2, "entry": "x.cmd", "console": "hidden" }"#, r#"{ "schema": 1, "console": "hidden" }"#] {
            std::fs::write(dir.join(LAUNCH_FILE), body).unwrap();
            let conf = launch_conf(Some(&dir), &zip_app_with_manifest_launch());
            assert!(!conf.bundled && !conf.hidden, "{}", body);
            assert_eq!(conf.entry.as_deref(), Some("scripts/start.cmd"));
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    /// 판을 바꿔 끼우면 실행 설정도 그 판의 것. 되돌리면 옛 판의 것
    #[test]
    fn launch_conf_follows_the_installed_version() {
        let root = fresh_dir("karmo-launch-swap");
        let dest = root.join("karmo-maid");
        let old_zip = root.join("old.zip");
        zip_with(&old_zip, "scripts/start.cmd", b"old");
        extract_zip(&old_zip, &dest, "0.1.149").unwrap();
        let app = zip_app_with_manifest_launch();
        assert!(!launch_conf(Some(&dest), &app).hidden, "옛 판은 보이는 창");
        let new_zip = root.join("new.zip");
        zip_with(&new_zip, LAUNCH_FILE, br#"{ "schema": 1, "entry": "scripts/start.cmd", "exe": "karmo-maid.exe", "console": "hidden" }"#);
        extract_zip(&new_zip, &dest, "0.2.0").unwrap();
        assert!(launch_conf(Some(&dest), &app).hidden, "새 판은 제 설정대로");
        swap_with_prev(&dest).unwrap();
        assert!(!launch_conf(Some(&dest), &app).hidden, "되돌린 옛 판에 새 설정이 남지 않음");
        std::fs::remove_dir_all(&root).unwrap();
    }

    /// 이름이 겹치지 않는 ping 사본을 띄워 실행 중으로 읽고, 강제 종료 뒤 사라지는지 (Windows API 경로)
    #[cfg(windows)]
    #[test]
    fn chain_finds_cmd_parent() {
        let exe = "karmo-launcher-chain-test.exe";
        let path = std::env::temp_dir().join(exe);
        std::fs::copy(r"C:\Windows\System32\PING.EXE", &path).unwrap();
        let mut cmd = Command::new("cmd.exe").arg("/c").arg(&path).args(["-n", "30", "127.0.0.1"]).spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(500));
        let chain = launcher_chain(exe);
        assert!(chain.contains(&cmd.id()), "cmd {} not in {:?}", cmd.id(), chain);
        for pid in chain {
            kill_pid(pid);
        }
        assert!(kill_all(exe));
        let _ = cmd.wait();
        std::thread::sleep(std::time::Duration::from_millis(200));
        assert!(!is_running(exe));
        let _ = std::fs::remove_file(&path);
    }

    #[cfg(windows)]
    #[test]
    fn kill_spawned_copy() {
        let exe = "karmo-launcher-kill-test.exe";
        let path = std::env::temp_dir().join(exe);
        std::fs::copy(r"C:\Windows\System32\PING.EXE", &path).unwrap();
        let mut child = Command::new(&path).args(["-n", "30", "127.0.0.1"]).spawn().unwrap();
        std::thread::sleep(std::time::Duration::from_millis(300));
        assert!(is_running(exe));
        assert!(kill_all(exe));
        let _ = child.wait();
        assert!(!is_running(exe));
        let _ = std::fs::remove_file(&path);
    }

    #[test]
    fn registry_missing_is_none() {
        assert!(registry("karmo-launcher-no-such-app").is_none());
    }

    #[test]
    fn private_image_only_from_mascot_folder() {
        assert_eq!(private_image_path("data/launcher/mascots/wm.webp").unwrap().1, "image/webp");
        assert_eq!(private_image_path("data/launcher/mascots/wm.png").unwrap().1, "image/png");
        for bad in [
            "data/launcher/apps.json",
            "characters/yawn/card.md",
            "data/launcher/mascots/",
            "data/launcher/mascots/a/b.webp",
            "data/launcher/mascots/../secret.webp",
            "data/launcher/mascots/note.txt",
        ] {
            assert!(private_image_path(bad).is_err(), "{}", bad);
        }
    }

    #[test]
    fn rel_paths_stay_inside() {
        assert!(safe_rel("scripts\\start.cmd").is_ok());
        assert!(safe_rel("../x").is_err());
        assert!(safe_rel("a/../../x").is_err());
        assert!(safe_rel("C:/Windows").is_err());
        assert!(safe_rel("/etc").is_err());
    }

    #[test]
    fn secret_both_encodings() {
        assert_eq!(decode_secret(b"gho_abc"), "gho_abc");
        let w: Vec<u8> = "gho_abc".encode_utf16().flat_map(|c| c.to_le_bytes()).collect();
        assert_eq!(decode_secret(&w), "gho_abc");
    }

    #[test]
    fn cp949_zip_name() {
        let (raw, _, _) = encoding_rs::EUC_KR.encode("characters\\욘.md");
        assert_eq!(zip_name(&raw), "characters\\욘.md");
        assert_eq!(zip_name("a/b.txt".as_bytes()), "a/b.txt");
    }
}
