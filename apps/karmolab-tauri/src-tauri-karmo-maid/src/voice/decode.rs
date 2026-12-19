//! 소리 파일 해독과 클립 손질 (tts-mic `audio.py` 이식)
//!
//! - 파일 (mp3, wav, ogg, flac) 을 모노 f32, 내부 표본율 `SR` 로 해독
//! - 앞뒤 침묵 자르기 (`trim_silence`), 들리는 부분 기준 음량 맞춤 (`normalize`)
//! - 음성 효과 8종: 없음, 다람쥐, 거인, 로봇, 무전기, 전화, 메아리, 동굴
//! - 선형 보간 표본율 변환 (`resample`)
//! - 파일 원본은 건드리지 않음, 손질은 불러올 때만

use std::io::Cursor;
use std::path::Path;

use rustfft::{num_complex::Complex, FftPlanner};
use symphonia::core::codecs::audio::AudioDecoderOptions;
use symphonia::core::errors::Error as SymError;
use symphonia::core::formats::probe::Hint;
use symphonia::core::formats::{FormatOptions, TrackType};
use symphonia::core::io::MediaSourceStream;
use symphonia::core::meta::MetadataOptions;

/// 내부 표본율 (Hz). 효과와 캐시는 모두 이 표본율의 모노 신호
pub const SR: u32 = 48_000;

/// 들리는 부분의 목표 RMS (약 -18 dBFS)
pub const TARGET_RMS: f32 = 0.12;
/// 음량 맞춤 뒤 최대 피크
pub const PEAK_LIMIT: f32 = 0.95;
/// 이 값보다 큰 표본만 「들리는 부분」
const AUDIBLE: f32 = 0.02;

/// Python 판과 같은 효과 이름 목록
#[allow(dead_code)]
pub const EFFECTS: [&str; 8] = ["없음", "다람쥐", "거인", "로봇", "무전기", "전화", "메아리", "동굴"];

/// 파일 하나를 모노 f32, `SR` 로 해독
pub fn decode_file(path: &Path) -> Result<Vec<f32>, String> {
    // 비 ASCII 경로도 std 가 처리. 통째로 읽어 메모리에서 해독
    let bytes = std::fs::read(path).map_err(|e| format!("파일 읽기 실패 {}: {e}", path.display()))?;
    let ext = path.extension().and_then(|e| e.to_str()).unwrap_or("");
    decode_bytes(bytes, ext)
}

/// 메모리의 소리 파일 바이트를 모노 f32, `SR` 로 해독. `ext` 는 형식 힌트
pub fn decode_bytes(bytes: Vec<u8>, ext: &str) -> Result<Vec<f32>, String> {
    let mss = MediaSourceStream::new(Box::new(Cursor::new(bytes)), Default::default());
    let mut hint = Hint::new();
    if !ext.is_empty() {
        hint.with_extension(ext);
    }
    let mut format = symphonia::default::get_probe()
        .probe(&hint, mss, FormatOptions::default(), MetadataOptions::default())
        .map_err(|e| format!("형식 판별 실패: {e}"))?;

    let track = format.default_track(TrackType::Audio).ok_or("소리 트랙 없음")?;
    let track_id = track.id;
    let params = track
        .codec_params
        .as_ref()
        .and_then(|p| p.audio())
        .ok_or("소리 코덱 정보 없음")?
        .clone();
    let mut decoder = symphonia::default::get_codecs()
        .make_audio_decoder(&params, &AudioDecoderOptions::default())
        .map_err(|e| format!("코덱 준비 실패: {e}"))?;

    let mut rate = params.sample_rate.unwrap_or(0);
    let mut mono: Vec<f32> = Vec::new();
    let mut inter: Vec<f32> = Vec::new();
    loop {
        let packet = match format.next_packet() {
            Ok(Some(p)) => p,
            Ok(None) => break,
            Err(SymError::IoError(e)) if e.kind() == std::io::ErrorKind::UnexpectedEof => break,
            Err(SymError::ResetRequired) => break,
            Err(e) => return Err(format!("읽기 실패: {e}")),
        };
        if packet.track_id != track_id {
            continue;
        }
        let buf = match decoder.decode(&packet) {
            Ok(b) => b,
            // 깨진 패킷 하나는 건너뜀
            Err(SymError::DecodeError(_)) => continue,
            Err(e) => return Err(format!("해독 실패: {e}")),
        };
        let spec = buf.spec();
        if rate == 0 {
            rate = spec.rate();
        }
        let ch = spec.channels().count().max(1);
        inter.clear();
        buf.copy_to_vec_interleaved(&mut inter);
        downmix_into(&inter, ch, &mut mono);
    }
    if rate == 0 {
        return Err("표본율을 알 수 없음".into());
    }
    Ok(resample(&mono, rate, SR))
}

/// 인터리브 다채널을 평균해 모노로 이어 붙임
pub fn downmix_into(inter: &[f32], channels: usize, out: &mut Vec<f32>) {
    if channels <= 1 {
        out.extend_from_slice(inter);
        return;
    }
    let inv = 1.0 / channels as f32;
    out.extend(inter.chunks_exact(channels).map(|f| f.iter().sum::<f32>() * inv));
}

/// 선형 보간 표본율 변환. 길이 = round(len * to / from)
pub fn resample(x: &[f32], from: u32, to: u32) -> Vec<f32> {
    if from == to || x.is_empty() || from == 0 || to == 0 {
        return x.to_vec();
    }
    let n = ((x.len() as f64) * to as f64 / from as f64).round() as usize;
    let step = from as f64 / to as f64;
    (0..n).map(|i| lerp_at(x, i as f64 * step)).collect()
}

fn lerp_at(x: &[f32], pos: f64) -> f32 {
    let i = pos.floor() as usize;
    if i + 1 >= x.len() {
        return *x.last().unwrap_or(&0.0);
    }
    let f = (pos - i as f64) as f32;
    x[i] * (1.0 - f) + x[i + 1] * f
}

/// 앞뒤 침묵 자르기. 0.02 넘는 첫 표본과 끝 표본 사이, 앞뒤 20ms 여유
pub fn trim_silence(x: &[f32]) -> Vec<f32> {
    let first = x.iter().position(|s| s.abs() > AUDIBLE);
    let last = x.iter().rposition(|s| s.abs() > AUDIBLE);
    let (Some(a), Some(b)) = (first, last) else {
        return x.to_vec();
    };
    let pad = (0.02 * SR as f64) as usize;
    let start = a.saturating_sub(pad);
    let end = (b + pad).min(x.len());
    x[start..end].to_vec()
}

/// 들리는 부분의 RMS 를 `TARGET_RMS` 로, 피크는 `PEAK_LIMIT` 이하로
pub fn normalize(x: &[f32]) -> Vec<f32> {
    let (sum, n) = x
        .iter()
        .filter(|s| s.abs() > AUDIBLE)
        .fold((0.0f64, 0usize), |(acc, n), &s| (acc + (s as f64) * (s as f64), n + 1));
    if n == 0 {
        return x.to_vec();
    }
    let rms = (sum / n as f64).sqrt() as f32;
    let g = TARGET_RMS / rms.max(1e-6);
    let mut y: Vec<f32> = x.iter().map(|s| s * g).collect();
    let peak = y.iter().fold(0.0f32, |m, s| m.max(s.abs()));
    if peak > PEAK_LIMIT {
        let k = PEAK_LIMIT / peak;
        y.iter_mut().for_each(|s| *s *= k);
    }
    y
}

/// 이름으로 효과 적용. 모르는 이름은 그대로 통과
pub fn apply_effect(x: &[f32], effect: &str) -> Vec<f32> {
    match effect {
        "다람쥐" => speed(x, 1.45),
        "거인" => speed(x, 0.72),
        "로봇" => {
            let w = 2.0 * std::f64::consts::PI * 60.0 / SR as f64;
            let y: Vec<f32> = x
                .iter()
                .enumerate()
                .map(|(i, &s)| s * (w * i as f64).sin() as f32 * 0.7 + s * 0.3)
                .collect();
            peak_norm(y, 0.9)
        }
        "무전기" => peak_norm(band(x, 400.0, 2800.0).into_iter().map(|s| (s * 6.0).tanh()).collect(), 0.9),
        "전화" => peak_norm(band(x, 300.0, 3400.0), 0.9),
        "메아리" => peak_norm(echo(x, 0.28, 0.45, 4), 0.9),
        "동굴" => peak_norm(echo(x, 0.07, 0.6, 10), 0.9),
        _ => x.to_vec(),
    }
}

/// 손질 전체: 자르기, 음량 맞춤, 효과 순서 (Python `prepare_clip` 뒤 효과)
pub fn prepare(raw: &[f32], effect: &str, normalize_on: bool, trim_on: bool) -> Vec<f32> {
    let mut x = if trim_on { trim_silence(raw) } else { raw.to_vec() };
    if normalize_on {
        x = normalize(&x);
    }
    apply_effect(&x, effect)
}

/// 재생 속도와 음높이를 함께 바꿈. factor > 1 이면 높고 빠름
fn speed(x: &[f32], factor: f64) -> Vec<f32> {
    let n = (x.len() as f64 / factor) as usize;
    if n == 0 || x.is_empty() {
        return Vec::new();
    }
    if n == 1 {
        return vec![x[0]];
    }
    // np.interp(np.linspace(0, len-1, n), ...)
    let step = (x.len() - 1) as f64 / (n - 1) as f64;
    (0..n).map(|i| lerp_at(x, i as f64 * step)).collect()
}

/// FFT 대역 통과. lo..hi Hz 밖의 성분을 0 으로
fn band(x: &[f32], lo: f64, hi: f64) -> Vec<f32> {
    let n = x.len();
    if n == 0 {
        return Vec::new();
    }
    let mut planner = FftPlanner::<f32>::new();
    let mut buf: Vec<Complex<f32>> = x.iter().map(|&s| Complex::new(s, 0.0)).collect();
    planner.plan_fft_forward(n).process(&mut buf);
    let df = SR as f64 / n as f64;
    for (k, c) in buf.iter_mut().enumerate() {
        let bin = if k <= n / 2 { k } else { n - k };
        let f = bin as f64 * df;
        if f < lo || f > hi {
            *c = Complex::new(0.0, 0.0);
        }
    }
    planner.plan_fft_inverse(n).process(&mut buf);
    let inv = 1.0 / n as f32;
    buf.into_iter().map(|c| c.re * inv).collect()
}

/// 지연 메아리. taps 번 반복, 매번 decay 배
fn echo(x: &[f32], delay_s: f64, decay: f32, taps: usize) -> Vec<f32> {
    let d = (delay_s * SR as f64) as usize;
    let mut out = vec![0.0f32; x.len() + d * taps];
    let mut g = 1.0f32;
    for k in 0..=taps {
        for (o, &s) in out[k * d..k * d + x.len()].iter_mut().zip(x) {
            *o += s * g;
        }
        g *= decay;
    }
    out
}

/// 피크를 `peak` 로 맞춤
fn peak_norm(mut y: Vec<f32>, peak: f32) -> Vec<f32> {
    let m = y.iter().fold(0.0f32, |m, s| m.max(s.abs()));
    if m > 0.0 {
        let k = peak / m;
        y.iter_mut().for_each(|s| *s *= k);
    }
    y
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sine(freq: f32, secs: f32, amp: f32) -> Vec<f32> {
        let n = (secs * SR as f32) as usize;
        (0..n)
            .map(|i| (2.0 * std::f32::consts::PI * freq * i as f32 / SR as f32).sin() * amp)
            .collect()
    }

    fn rms_audible(x: &[f32]) -> f32 {
        let v: Vec<f32> = x.iter().copied().filter(|s| s.abs() > AUDIBLE).collect();
        (v.iter().map(|s| s * s).sum::<f32>() / v.len() as f32).sqrt()
    }

    #[test]
    fn trim_removes_leading_and_trailing_silence() {
        let mut x = vec![0.0f32; SR as usize]; // 1 s silence
        x.extend(sine(440.0, 0.5, 0.5));
        x.extend(vec![0.001f32; SR as usize / 2]);
        let y = trim_silence(&x);
        let pad = (0.02 * SR as f64) as usize;
        assert!(y.len() <= SR as usize / 2 + 2 * pad + 1, "len {}", y.len());
        assert!(y.len() >= SR as usize / 2 - 100);
        // the head is at most the pad, not the 1 s of silence
        let head = y.iter().position(|s| s.abs() > AUDIBLE).unwrap();
        assert!(head <= pad);
    }

    #[test]
    fn trim_keeps_all_silence_input() {
        let x = vec![0.0f32; 1000];
        assert_eq!(trim_silence(&x).len(), 1000);
    }

    #[test]
    fn normalize_hits_target_rms_and_peak_limit() {
        let quiet = sine(300.0, 1.0, 0.05);
        let y = normalize(&quiet);
        let r = rms_audible(&y);
        assert!((r - TARGET_RMS).abs() < 0.02, "rms {r}");
        assert!(y.iter().all(|s| s.abs() <= PEAK_LIMIT + 1e-4));

        // spiky input: peak limit wins over target rms
        let mut spiky = sine(300.0, 1.0, 0.03);
        spiky[100] = 1.0;
        let y = normalize(&spiky);
        let peak = y.iter().fold(0.0f32, |m, s| m.max(s.abs()));
        assert!(peak <= PEAK_LIMIT + 1e-4, "peak {peak}");
    }

    #[test]
    fn effects_are_finite_with_expected_length() {
        let x = sine(220.0, 1.0, 0.4);
        let n = x.len();
        for name in EFFECTS {
            let y = apply_effect(&x, name);
            assert!(y.iter().all(|s| s.is_finite()), "{name} not finite");
            assert!(!y.is_empty(), "{name} empty");
            let (lo, hi) = match name {
                "다람쥐" => (n * 66 / 100, n * 70 / 100),
                "거인" => (n * 138 / 100, n * 140 / 100),
                "메아리" => (n, n + (0.28 * SR as f64) as usize * 4),
                "동굴" => (n, n + (0.07 * SR as f64) as usize * 10),
                _ => (n, n),
            };
            assert!(y.len() >= lo && y.len() <= hi, "{name}: {} not in {lo}..={hi}", y.len());
            if name != "없음" {
                let peak = y.iter().fold(0.0f32, |m, s| m.max(s.abs()));
                assert!(peak <= 0.9 + 1e-3, "{name} peak {peak}");
            }
        }
    }

    #[test]
    fn band_removes_out_of_band_tone() {
        let low = sine(100.0, 0.5, 0.5);
        let y = band(&low, 300.0, 3400.0);
        let r = (y.iter().map(|s| s * s).sum::<f32>() / y.len() as f32).sqrt();
        assert!(r < 0.01, "rms {r}");
    }

    #[test]
    fn resample_length_is_right() {
        let x = vec![0.5f32; 44_100];
        assert_eq!(resample(&x, 44_100, 48_000).len(), 48_000);
        assert_eq!(resample(&x, 44_100, 22_050).len(), 22_050);
        assert_eq!(resample(&x, 48_000, 48_000).len(), 44_100);
        let y = resample(&x[..441], 44_100, 48_000);
        assert_eq!(y.len(), 480);
        assert!(y.iter().all(|&s| (s - 0.5).abs() < 1e-6));
    }

    #[test]
    fn downmix_averages_channels() {
        let mut out = Vec::new();
        downmix_into(&[1.0, 0.0, 0.5, 0.5, -1.0, 1.0], 2, &mut out);
        assert_eq!(out, vec![0.5, 0.5, 0.0]);
    }

    #[test]
    fn decodes_in_memory_wav_and_resamples() {
        // 0.25 s, 22050 Hz, stereo, 16-bit PCM
        let rate = 22_050u32;
        let frames = (rate / 4) as usize;
        let mut data = Vec::new();
        for i in 0..frames {
            let s = ((i as f32 * 0.05).sin() * 12000.0) as i16;
            data.extend_from_slice(&s.to_le_bytes());
            data.extend_from_slice(&s.to_le_bytes());
        }
        let mut wav = Vec::new();
        wav.extend_from_slice(b"RIFF");
        wav.extend_from_slice(&(36 + data.len() as u32).to_le_bytes());
        wav.extend_from_slice(b"WAVEfmt ");
        wav.extend_from_slice(&16u32.to_le_bytes());
        wav.extend_from_slice(&1u16.to_le_bytes()); // PCM
        wav.extend_from_slice(&2u16.to_le_bytes()); // channels
        wav.extend_from_slice(&rate.to_le_bytes());
        wav.extend_from_slice(&(rate * 4).to_le_bytes());
        wav.extend_from_slice(&4u16.to_le_bytes());
        wav.extend_from_slice(&16u16.to_le_bytes());
        wav.extend_from_slice(b"data");
        wav.extend_from_slice(&(data.len() as u32).to_le_bytes());
        wav.extend_from_slice(&data);

        let y = decode_bytes(wav, "wav").expect("decode");
        let want = (frames as f64 * SR as f64 / rate as f64).round() as usize;
        assert_eq!(y.len(), want);
        let peak = y.iter().fold(0.0f32, |m, s| m.max(s.abs()));
        assert!(peak > 0.3 && peak < 0.4, "peak {peak}");
    }
}
