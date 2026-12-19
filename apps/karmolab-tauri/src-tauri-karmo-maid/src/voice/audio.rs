//! 소리 엔진 (tts-mic `audio.py`, `tts_mic.py` 의 재생, 마이크, 미터 이식)
//!
//! - 출력 장치 둘: 케이블 (VB-Audio "CABLE Input", 디스코드가 듣는 쪽) 과 귀 (헤드폰)
//! - 장치마다 믹서 하나: 활성 클립 합산, 클립 이득 x 장치 이득, [-1, 1] 자르기
//! - 클립은 `decode::SR` 모노로 보관, 장치 표본율로 선형 보간하며 재생
//! - 마이크 섞기: 입력 스트림 -> 링 버퍼 -> 케이블 믹서, 100ms 넘게 밀리면 버림
//! - 미터: "CABLE Output" 녹음 장치를 직접 잡아 디스코드가 받는 소리의 피크
//! - cpal 스트림은 일부 플랫폼에서 !Send. 전용 오디오 스레드가 소유, 채널로 명령
//! - 해독 결과 캐시 키: (경로, 수정 시각, 효과, 음량 맞춤, 자르기)

use std::collections::{HashMap, VecDeque};
use std::path::Path;
use std::sync::atomic::{AtomicBool, AtomicU32, AtomicU64, AtomicUsize, Ordering};
use std::sync::mpsc::{self, Receiver, Sender};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant, SystemTime};

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SizedSample};

use super::decode;

/// 장치 설정. 이름은 부분 문자열 일치 (대소문자 무시)
#[derive(Clone, Debug, serde::Deserialize, serde::Serialize)]
pub struct AudioConfig {
    pub cable_out: String,
    pub ear_out: Option<String>,
    pub monitor: bool,
    pub cable_gain: f32,
    pub ear_gain: f32,
    pub mic_in: Option<String>,
    pub mic_gain: f32,
    pub mic_on: bool,
    pub meter_in: String,
}

impl Default for AudioConfig {
    fn default() -> Self {
        AudioConfig {
            cable_out: "CABLE Input".into(),
            ear_out: None,
            monitor: false,
            cable_gain: 1.0,
            ear_gain: 0.6,
            mic_in: None,
            mic_gain: 1.0,
            mic_on: false,
            meter_in: "CABLE Output".into(),
        }
    }
}

/// 재생 요청 하나
#[derive(Clone, Debug, serde::Deserialize)]
pub struct PlayRequest {
    pub path: String,
    pub gain: f32,
    pub preview: bool,
    pub effect: String,
    pub normalize: bool,
    pub trim: bool,
}

#[derive(serde::Serialize)]
pub struct Devices {
    pub outputs: Vec<String>,
    pub inputs: Vec<String>,
}

/// 목표 장치 버퍼 길이 (초). 지원 범위 밖이면 기본값
const TARGET_BUFFER_S: f64 = 0.010;
/// 마이크 밀림 상한과 버린 뒤 남길 양 (초)
const MIC_BACKLOG_MAX_S: f64 = 0.100;
const MIC_BACKLOG_KEEP_S: f64 = 0.020;
/// 미터 창 길이
const METER_WINDOW: Duration = Duration::from_millis(60);
/// 해독 캐시 상한 (항목 수)
const CACHE_MAX: usize = 64;

// ---------------------------------------------------------------- shared state

/// f32 를 원자적으로 담는 칸
struct AtomicF32(AtomicU32);

impl AtomicF32 {
    fn new(v: f32) -> Self {
        AtomicF32(AtomicU32::new(v.to_bits()))
    }
    fn get(&self) -> f32 {
        f32::from_bits(self.0.load(Ordering::Relaxed))
    }
    fn set(&self, v: f32) {
        self.0.store(v.to_bits(), Ordering::Relaxed)
    }
}

/// 마이크 링 버퍼. 표본율은 마이크 장치 것
struct MicRing {
    buf: VecDeque<f32>,
    rate: u32,
    frac: f64,
}

/// 재생 중인 클립 하나. 장치마다 Voice 가 하나씩 붙고, 다 떨어지면 끝
struct Active {
    gen: u64,
    remaining: AtomicUsize,
}

/// 오디오 스레드와 콜백이 같이 보는 상태
struct Shared {
    cable_gain: AtomicF32,
    ear_gain: AtomicF32,
    mic_gain: AtomicF32,
    mic_on: AtomicBool,
    monitor: AtomicBool,
    /// stop_all 마다 증가. 이전 세대 클립은 콜백이 버림
    gen: AtomicU64,
    cable_tx: Mutex<Option<Sender<Voice>>>,
    ear_tx: Mutex<Option<Sender<Voice>>>,
    mic: Mutex<MicRing>,
    meter: Mutex<VecDeque<(Instant, f32)>>,
    actives: Mutex<Vec<Arc<Active>>>,
    configured: AtomicBool,
}

/// 한 장치에서 재생되는 클립
struct Voice {
    samples: Arc<Vec<f32>>,
    pos: f64,
    gain: f32,
    active: Arc<Active>,
}

impl Drop for Voice {
    fn drop(&mut self) {
        self.active.remaining.fetch_sub(1, Ordering::Relaxed);
    }
}

// ---------------------------------------------------------------- audio thread

enum Cmd {
    Configure(AudioConfig, Sender<Result<(), String>>),
    Shutdown,
}

/// 열린 스트림과 그 장치 이름
struct Opened {
    name: String,
    _stream: cpal::Stream,
}

#[derive(Default)]
struct Streams {
    cable: Option<Opened>,
    ear: Option<Opened>,
    mic: Option<Opened>,
    meter: Option<Opened>,
}

#[derive(Clone, Copy, PartialEq)]
enum OutKind {
    Cable,
    Ear,
}

fn audio_thread(rx: Receiver<Cmd>, shared: Arc<Shared>) {
    let host = cpal::default_host();
    let mut st = Streams::default();
    while let Ok(cmd) = rx.recv() {
        match cmd {
            Cmd::Configure(cfg, reply) => {
                let r = apply_config(&host, &mut st, &cfg, &shared);
                shared.configured.store(true, Ordering::Relaxed);
                let _ = reply.send(r);
            }
            Cmd::Shutdown => break,
        }
    }
    *shared.cable_tx.lock().unwrap() = None;
    *shared.ear_tx.lock().unwrap() = None;
}

fn apply_config(host: &cpal::Host, st: &mut Streams, cfg: &AudioConfig, shared: &Arc<Shared>) -> Result<(), String> {
    let mut errors: Vec<String> = Vec::new();

    // 케이블 출력
    match find_output(host, Some(&cfg.cable_out)) {
        Some((dev, name)) => {
            if st.cable.as_ref().map(|o| &o.name) != Some(&name) {
                st.cable = None;
                *shared.cable_tx.lock().unwrap() = None;
                match open_output(&dev, OutKind::Cable, shared) {
                    Ok((stream, tx)) => {
                        *shared.cable_tx.lock().unwrap() = Some(tx);
                        st.cable = Some(Opened { name, _stream: stream });
                    }
                    Err(e) => errors.push(format!("케이블 출력 열기 실패 ({name}): {e}")),
                }
            }
        }
        None => {
            st.cable = None;
            *shared.cable_tx.lock().unwrap() = None;
            errors.push(format!("출력 장치 없음: {}", cfg.cable_out));
        }
    }

    // 귀 출력 (None = 시스템 기본)
    match find_output(host, cfg.ear_out.as_deref()) {
        Some((dev, name)) => {
            if st.ear.as_ref().map(|o| &o.name) != Some(&name) {
                st.ear = None;
                *shared.ear_tx.lock().unwrap() = None;
                match open_output(&dev, OutKind::Ear, shared) {
                    Ok((stream, tx)) => {
                        *shared.ear_tx.lock().unwrap() = Some(tx);
                        st.ear = Some(Opened { name, _stream: stream });
                    }
                    Err(e) => errors.push(format!("귀 출력 열기 실패 ({name}): {e}")),
                }
            }
        }
        None => {
            st.ear = None;
            *shared.ear_tx.lock().unwrap() = None;
            errors.push(format!("출력 장치 없음: {}", cfg.ear_out.as_deref().unwrap_or("기본 출력")));
        }
    }

    // 마이크: 켤 때만 장치를 잡음
    if cfg.mic_on {
        match find_input(host, cfg.mic_in.as_deref()) {
            Some((dev, name)) => {
                if st.mic.as_ref().map(|o| &o.name) != Some(&name) {
                    st.mic = None;
                    match open_mic(&dev, shared) {
                        Ok(stream) => st.mic = Some(Opened { name, _stream: stream }),
                        Err(e) => errors.push(format!("마이크 열기 실패 ({name}): {e}")),
                    }
                }
            }
            None => {
                st.mic = None;
                errors.push(format!("입력 장치 없음: {}", cfg.mic_in.as_deref().unwrap_or("기본 입력")));
            }
        }
    } else {
        st.mic = None;
    }
    if st.mic.is_none() {
        shared.mic.lock().unwrap().buf.clear();
    }

    // 미터
    match find_input(host, Some(&cfg.meter_in)) {
        Some((dev, name)) => {
            if st.meter.as_ref().map(|o| &o.name) != Some(&name) {
                st.meter = None;
                match open_meter(&dev, shared) {
                    Ok(stream) => st.meter = Some(Opened { name, _stream: stream }),
                    Err(e) => errors.push(format!("미터 열기 실패 ({name}): {e}")),
                }
            }
        }
        None => {
            st.meter = None;
            shared.meter.lock().unwrap().clear();
            errors.push(format!("입력 장치 없음: {}", cfg.meter_in));
        }
    }

    if errors.is_empty() {
        Ok(())
    } else {
        Err(errors.join(", "))
    }
}

// ---------------------------------------------------------------- devices

fn matches(name: &str, pat: &str) -> bool {
    name.to_lowercase().contains(&pat.to_lowercase())
}

fn find_output(host: &cpal::Host, pat: Option<&str>) -> Option<(cpal::Device, String)> {
    match pat {
        None => host.default_output_device().and_then(|d| d.name().ok().map(|n| (d, n))),
        Some(p) => host
            .output_devices()
            .ok()?
            .filter_map(|d| d.name().ok().map(|n| (d, n)))
            .find(|(_, n)| matches(n, p)),
    }
}

fn find_input(host: &cpal::Host, pat: Option<&str>) -> Option<(cpal::Device, String)> {
    match pat {
        None => host.default_input_device().and_then(|d| d.name().ok().map(|n| (d, n))),
        Some(p) => host
            .input_devices()
            .ok()?
            .filter_map(|d| d.name().ok().map(|n| (d, n)))
            .find(|(_, n)| matches(n, p)),
    }
}

/// 기본 설정에 작은 고정 버퍼를 얹은 판과 기본 판
fn stream_configs(sc: &cpal::SupportedStreamConfig) -> Vec<cpal::StreamConfig> {
    let base: cpal::StreamConfig = sc.config();
    let mut out = Vec::new();
    if let cpal::SupportedBufferSize::Range { min, max } = sc.buffer_size() {
        let want = (base.sample_rate.0 as f64 * TARGET_BUFFER_S) as u32;
        let frames = want.clamp(*min, *max);
        let mut fixed = base.clone();
        fixed.buffer_size = cpal::BufferSize::Fixed(frames);
        out.push(fixed);
    }
    out.push(base);
    out
}

fn log_err(what: &'static str) -> impl FnMut(cpal::StreamError) + Send + 'static {
    move |e| eprintln!("[소리] {what} 스트림 오류: {e}")
}

// ---------------------------------------------------------------- output mixer

struct Mixer {
    rx: Receiver<Voice>,
    voices: Vec<Voice>,
    kind: OutKind,
    /// 클립 표본 하나당 장치 표본 진행량 (decode::SR / 장치 표본율)
    step: f64,
    rate: u32,
    shared: Arc<Shared>,
    scratch: Vec<f32>,
}

impl Mixer {
    /// 모노 frames 개를 scratch 에 채움
    fn render(&mut self, frames: usize) {
        self.scratch.clear();
        self.scratch.resize(frames, 0.0);
        let gen = self.shared.gen.load(Ordering::Relaxed);
        while let Ok(v) = self.rx.try_recv() {
            if v.active.gen == gen {
                self.voices.push(v);
            }
        }
        self.voices.retain(|v| v.active.gen == gen);

        let dev_gain = match self.kind {
            OutKind::Cable => self.shared.cable_gain.get(),
            OutKind::Ear => self.shared.ear_gain.get(),
        };
        let step = self.step;
        for v in self.voices.iter_mut() {
            let g = v.gain * dev_gain;
            let x = &v.samples;
            let last = x.len();
            for o in self.scratch.iter_mut() {
                let i = v.pos as usize;
                if i >= last {
                    break;
                }
                let s = if i + 1 < last {
                    let f = (v.pos - i as f64) as f32;
                    x[i] * (1.0 - f) + x[i + 1] * f
                } else {
                    x[i]
                };
                *o += s * g;
                v.pos += step;
            }
        }
        self.voices.retain(|v| (v.pos as usize) < v.samples.len());

        if self.kind == OutKind::Cable && self.shared.mic_on.load(Ordering::Relaxed) {
            self.mix_mic();
        }
        for o in self.scratch.iter_mut() {
            *o = o.clamp(-1.0, 1.0);
        }
    }

    fn mix_mic(&mut self) {
        let g = self.shared.mic_gain.get();
        let Ok(mut ring) = self.shared.mic.lock() else { return };
        if ring.rate == 0 {
            return;
        }
        let max = (ring.rate as f64 * MIC_BACKLOG_MAX_S) as usize;
        if ring.buf.len() > max {
            let keep = (ring.rate as f64 * MIC_BACKLOG_KEEP_S) as usize;
            let drop = ring.buf.len() - keep;
            ring.buf.drain(..drop);
        }
        let adv = ring.rate as f64 / self.rate as f64;
        for o in self.scratch.iter_mut() {
            if ring.buf.len() < 2 {
                break;
            }
            let f = ring.frac as f32;
            let s = ring.buf[0] * (1.0 - f) + ring.buf[1] * f;
            *o += s * g;
            ring.frac += adv;
            while ring.frac >= 1.0 && !ring.buf.is_empty() {
                ring.buf.pop_front();
                ring.frac -= 1.0;
            }
        }
    }
}

fn open_output(
    dev: &cpal::Device,
    kind: OutKind,
    shared: &Arc<Shared>,
) -> Result<(cpal::Stream, Sender<Voice>), String> {
    let sc = dev.default_output_config().map_err(|e| e.to_string())?;
    let fmt = sc.sample_format();
    let mut last_err = String::from("설정 없음");
    for config in stream_configs(&sc) {
        let (tx, rx) = mpsc::channel::<Voice>();
        let rate = config.sample_rate.0;
        let mixer = Mixer {
            rx,
            voices: Vec::new(),
            kind,
            step: decode::SR as f64 / rate as f64,
            rate,
            shared: shared.clone(),
            scratch: Vec::with_capacity(4096),
        };
        let r = match fmt {
            cpal::SampleFormat::F32 => build_out::<f32>(dev, &config, mixer),
            cpal::SampleFormat::I16 => build_out::<i16>(dev, &config, mixer),
            cpal::SampleFormat::U16 => build_out::<u16>(dev, &config, mixer),
            cpal::SampleFormat::I32 => build_out::<i32>(dev, &config, mixer),
            cpal::SampleFormat::F64 => build_out::<f64>(dev, &config, mixer),
            other => return Err(format!("지원하지 않는 표본 형식 {other:?}")),
        };
        match r.and_then(|s| s.play().map(|_| s).map_err(|e| e.to_string())) {
            Ok(s) => return Ok((s, tx)),
            Err(e) => last_err = e,
        }
    }
    Err(last_err)
}

fn build_out<T>(dev: &cpal::Device, config: &cpal::StreamConfig, mut mixer: Mixer) -> Result<cpal::Stream, String>
where
    T: SizedSample + FromSample<f32>,
{
    let ch = config.channels as usize;
    let what = if mixer.kind == OutKind::Cable { "케이블" } else { "귀" };
    dev.build_output_stream(
        config,
        move |out: &mut [T], _: &cpal::OutputCallbackInfo| {
            let frames = out.len() / ch.max(1);
            mixer.render(frames);
            for (frame, &s) in out.chunks_exact_mut(ch.max(1)).zip(mixer.scratch.iter()) {
                let v = T::from_sample(s);
                frame.iter_mut().for_each(|o| *o = v);
            }
        },
        log_err(what),
        None,
    )
    .map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- inputs

fn open_mic(dev: &cpal::Device, shared: &Arc<Shared>) -> Result<cpal::Stream, String> {
    let sc = dev.default_input_config().map_err(|e| e.to_string())?;
    {
        let mut ring = shared.mic.lock().unwrap();
        ring.buf.clear();
        ring.frac = 0.0;
        ring.rate = sc.sample_rate().0;
    }
    let sh = shared.clone();
    open_input(dev, &sc, "마이크", move |mono: &[f32]| {
        if let Ok(mut ring) = sh.mic.lock() {
            ring.buf.extend(mono.iter().copied());
            // 케이블 쪽이 멈춰 있어도 무한히 쌓이지 않게
            let cap = (ring.rate as f64 * MIC_BACKLOG_MAX_S * 2.0) as usize;
            if ring.buf.len() > cap {
                let drop = ring.buf.len() - cap;
                ring.buf.drain(..drop);
            }
        }
    })
}

fn open_meter(dev: &cpal::Device, shared: &Arc<Shared>) -> Result<cpal::Stream, String> {
    let sc = dev.default_input_config().map_err(|e| e.to_string())?;
    let sh = shared.clone();
    open_input(dev, &sc, "미터", move |mono: &[f32]| {
        let peak = mono.iter().fold(0.0f32, |m, s| m.max(s.abs()));
        let now = Instant::now();
        if let Ok(mut q) = sh.meter.lock() {
            q.push_back((now, peak));
            while q.front().is_some_and(|(t, _)| now.duration_since(*t) > METER_WINDOW * 3) {
                q.pop_front();
            }
        }
    })
}

/// 입력 스트림을 열고 블록마다 모노 f32 로 내려 줌
fn open_input<F>(dev: &cpal::Device, sc: &cpal::SupportedStreamConfig, what: &'static str, on_block: F) -> Result<cpal::Stream, String>
where
    F: FnMut(&[f32]) + Send + Clone + 'static,
{
    let fmt = sc.sample_format();
    let mut last_err = String::from("설정 없음");
    for config in stream_configs(sc) {
        let r = match fmt {
            cpal::SampleFormat::F32 => build_in::<f32, F>(dev, &config, what, on_block.clone()),
            cpal::SampleFormat::I16 => build_in::<i16, F>(dev, &config, what, on_block.clone()),
            cpal::SampleFormat::U16 => build_in::<u16, F>(dev, &config, what, on_block.clone()),
            cpal::SampleFormat::I32 => build_in::<i32, F>(dev, &config, what, on_block.clone()),
            cpal::SampleFormat::F64 => build_in::<f64, F>(dev, &config, what, on_block.clone()),
            other => return Err(format!("지원하지 않는 표본 형식 {other:?}")),
        };
        match r.and_then(|s| s.play().map(|_| s).map_err(|e| e.to_string())) {
            Ok(s) => return Ok(s),
            Err(e) => last_err = e,
        }
    }
    Err(last_err)
}

fn build_in<T, F>(dev: &cpal::Device, config: &cpal::StreamConfig, what: &'static str, mut on_block: F) -> Result<cpal::Stream, String>
where
    T: SizedSample,
    f32: FromSample<T>,
    F: FnMut(&[f32]) + Send + 'static,
{
    let ch = (config.channels as usize).max(1);
    let mut mono: Vec<f32> = Vec::with_capacity(4096);
    dev.build_input_stream(
        config,
        move |data: &[T], _: &cpal::InputCallbackInfo| {
            mono.clear();
            let inv = 1.0 / ch as f32;
            mono.extend(
                data.chunks_exact(ch)
                    .map(|f| f.iter().map(|s| s.to_sample::<f32>()).sum::<f32>() * inv),
            );
            on_block(&mono);
        },
        log_err(what),
        None,
    )
    .map_err(|e| e.to_string())
}

// ---------------------------------------------------------------- engine

type CacheKey = (String, Option<SystemTime>, String, bool, bool);

/// 소리 엔진. tauri State 에 넣을 수 있게 Send + Sync
pub struct Engine {
    shared: Arc<Shared>,
    cmd: Mutex<Sender<Cmd>>,
    cfg: Mutex<AudioConfig>,
    cache: Mutex<HashMap<CacheKey, Arc<Vec<f32>>>>,
    next_id: AtomicU64,
}

impl Engine {
    /// 스트림은 첫 configure 나 play 때 연다. 실패하지 않음
    pub fn new() -> Engine {
        let cfg = AudioConfig::default();
        let shared = Arc::new(Shared {
            cable_gain: AtomicF32::new(cfg.cable_gain),
            ear_gain: AtomicF32::new(cfg.ear_gain),
            mic_gain: AtomicF32::new(cfg.mic_gain),
            mic_on: AtomicBool::new(cfg.mic_on),
            monitor: AtomicBool::new(cfg.monitor),
            gen: AtomicU64::new(0),
            cable_tx: Mutex::new(None),
            ear_tx: Mutex::new(None),
            mic: Mutex::new(MicRing { buf: VecDeque::new(), rate: 0, frac: 0.0 }),
            meter: Mutex::new(VecDeque::new()),
            actives: Mutex::new(Vec::new()),
            configured: AtomicBool::new(false),
        });
        let (tx, rx) = mpsc::channel();
        let sh = shared.clone();
        let spawned = std::thread::Builder::new()
            .name("karmo-audio".into())
            .spawn(move || audio_thread(rx, sh));
        if let Err(e) = spawned {
            eprintln!("[소리] 오디오 스레드 시작 실패: {e}");
        }
        Engine {
            shared,
            cmd: Mutex::new(tx),
            cfg: Mutex::new(cfg),
            cache: Mutex::new(HashMap::new()),
            next_id: AtomicU64::new(1),
        }
    }

    /// 출력과 입력 장치 이름 목록
    pub fn devices() -> Devices {
        let host = cpal::default_host();
        let names = |it: Option<Box<dyn Iterator<Item = cpal::Device>>>| -> Vec<String> {
            it.map(|i| i.filter_map(|d| d.name().ok()).collect()).unwrap_or_default()
        };
        let outputs = names(host.output_devices().ok().map(|i| Box::new(i) as Box<dyn Iterator<Item = _>>));
        let inputs = names(host.input_devices().ok().map(|i| Box::new(i) as Box<dyn Iterator<Item = _>>));
        Devices { outputs, inputs }
    }

    /// 이득은 바로 반영. 장치가 바뀐 스트림만 다시 엶. 없는 장치는 Err 로 알리고 나머지는 유지
    pub fn configure(&self, cfg: AudioConfig) -> Result<(), String> {
        let sh = &self.shared;
        sh.cable_gain.set(cfg.cable_gain.clamp(0.0, 2.0));
        sh.ear_gain.set(cfg.ear_gain.clamp(0.0, 1.5));
        sh.mic_gain.set(cfg.mic_gain.clamp(0.0, 3.0));
        sh.mic_on.store(cfg.mic_on, Ordering::Relaxed);
        sh.monitor.store(cfg.monitor, Ordering::Relaxed);
        *self.cfg.lock().unwrap() = cfg.clone();

        let (rtx, rrx) = mpsc::channel();
        self.cmd
            .lock()
            .unwrap()
            .send(Cmd::Configure(cfg, rtx))
            .map_err(|_| "오디오 스레드가 멈춤".to_string())?;
        rrx.recv_timeout(Duration::from_secs(10))
            .map_err(|_| "장치 설정 응답 없음".to_string())?
    }

    /// 클립 재생. 해독은 여기서 끝내고 믹서에 넣음. 재생 번호를 돌려줌
    pub fn play(&self, req: PlayRequest) -> Result<u64, String> {
        if !self.shared.configured.load(Ordering::Relaxed) {
            let cfg = self.cfg.lock().unwrap().clone();
            if let Err(e) = self.configure(cfg) {
                eprintln!("[소리] 첫 장치 설정: {e}");
            }
        }
        let clip = self.load(&req)?;

        let mut targets: Vec<Sender<Voice>> = Vec::new();
        if !req.preview {
            if let Some(tx) = self.shared.cable_tx.lock().unwrap().clone() {
                targets.push(tx);
            }
        }
        if req.preview || self.shared.monitor.load(Ordering::Relaxed) {
            if let Some(tx) = self.shared.ear_tx.lock().unwrap().clone() {
                targets.push(tx);
            }
        }
        if targets.is_empty() {
            return Err("재생할 장치가 없음".into());
        }

        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let active = Arc::new(Active {
            gen: self.shared.gen.load(Ordering::Relaxed),
            remaining: AtomicUsize::new(targets.len()),
        });
        {
            let mut list = self.shared.actives.lock().unwrap();
            list.retain(|a| a.remaining.load(Ordering::Relaxed) > 0);
            list.push(active.clone());
        }
        let gain = if req.gain.is_finite() { req.gain.max(0.0) } else { 0.0 };
        for tx in targets {
            // 보내기 실패면 Voice 가 버려지며 remaining 이 줄어듦
            let _ = tx.send(Voice { samples: clip.clone(), pos: 0.0, gain, active: active.clone() });
        }
        Ok(id)
    }

    /// 모든 클립 정지. 마이크는 그대로
    pub fn stop_all(&self) {
        self.shared.gen.fetch_add(1, Ordering::Relaxed);
    }

    /// 미터 입력의 최근 60ms 피크, 0..1
    pub fn level(&self) -> f32 {
        let now = Instant::now();
        let q = self.shared.meter.lock().unwrap();
        q.iter()
            .filter(|(t, _)| now.duration_since(*t) <= METER_WINDOW)
            .fold(0.0f32, |m, (_, p)| m.max(*p))
            .min(1.0)
    }

    /// 재생 중인 클립 수
    #[allow(dead_code)]
    pub fn playing(&self) -> usize {
        let gen = self.shared.gen.load(Ordering::Relaxed);
        let mut list = self.shared.actives.lock().unwrap();
        list.retain(|a| a.remaining.load(Ordering::Relaxed) > 0);
        list.iter().filter(|a| a.gen == gen).count()
    }

    fn load(&self, req: &PlayRequest) -> Result<Arc<Vec<f32>>, String> {
        let path = Path::new(&req.path);
        let mtime = std::fs::metadata(path).ok().and_then(|m| m.modified().ok());
        let key: CacheKey = (req.path.clone(), mtime, req.effect.clone(), req.normalize, req.trim);
        if let Some(c) = self.cache.lock().unwrap().get(&key) {
            return Ok(c.clone());
        }
        let raw = decode::decode_file(path)?;
        let clip = Arc::new(decode::prepare(&raw, &req.effect, req.normalize, req.trim));
        let mut cache = self.cache.lock().unwrap();
        if cache.len() >= CACHE_MAX {
            cache.clear();
        }
        cache.insert(key, clip.clone());
        Ok(clip)
    }
}

impl Default for Engine {
    fn default() -> Self {
        Engine::new()
    }
}

impl Drop for Engine {
    fn drop(&mut self) {
        if let Ok(tx) = self.cmd.lock() {
            let _ = tx.send(Cmd::Shutdown);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn assert_send_sync<T: Send + Sync>() {}

    #[test]
    fn engine_is_send_sync() {
        assert_send_sync::<Engine>();
    }

    #[test]
    fn config_default_targets_cable() {
        let c = AudioConfig::default();
        assert_eq!(c.cable_out, "CABLE Input");
        assert_eq!(c.meter_in, "CABLE Output");
        assert!(!c.mic_on);
    }

    #[test]
    fn device_match_is_case_insensitive_substring() {
        assert!(matches("CABLE Input (VB-Audio Virtual Cable)", "cable input"));
        assert!(!matches("Speakers (Realtek)", "CABLE Input"));
    }
}
