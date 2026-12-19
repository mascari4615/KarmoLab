/**
 * KarmoVoice HTTP 자리. 화면 (`/karmo-voice`, `/karmo-voice/wheel`) 과 `/karmo-voice/api/*`
 *
 * - 소리를 실제로 내는 일은 창 프로그램 (Rust `voice::audio`). 여기는 목록, 설정, 글을 소리 파일로 만드는 일
 * - 화면은 받은 파일 경로를 창 명령 `voice_play` 로 넘김
 * - POST 의 바깥 Origin 거절은 `webBody` 앞단이 이미 처리
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { edgeSpeech } from '../voice/edge-tts';
import { fetchSound, searchMyinstants } from './myinstants';
import { EFFECTS, VoiceStore, type Sound, type VoiceConfig } from './store';

/** 고를 수 있는 목소리. 한국어 셋과 외국 억양 다섯 (Python 판과 같음) */
export const VOICES: ReadonlyArray<{ id: string; label: string }> = [
  { id: 'ko-KR-SunHiNeural', label: '선희 (여)' },
  { id: 'ko-KR-InJoonNeural', label: '인준 (남)' },
  { id: 'ko-KR-HyunsuMultilingualNeural', label: '현수 (남)' },
  { id: 'en-US-AvaMultilingualNeural', label: 'Ava (외국 억양)' },
  { id: 'en-US-EmmaMultilingualNeural', label: 'Emma (외국 억양)' },
  { id: 'en-US-AndrewMultilingualNeural', label: 'Andrew (외국 억양)' },
  { id: 'en-US-BrianMultilingualNeural', label: 'Brian (외국 억양)' },
  { id: 'pt-BR-ThalitaMultilingualNeural', label: 'Thalita (외국 억양)' },
];

export interface KarmoVoiceRoutes {
  store: VoiceStore;
  /** 처리했으면 true. 아니면 다음 자리로 넘김 */
  handle(req: IncomingMessage, res: ServerResponse, url: string): boolean;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > 1_000_000) reject(new Error('너무 큼'));
      else chunks.push(c);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text === '' ? {} : JSON.parse(text));
      } catch (e) {
        reject(e);
      }
    });
    req.on('error', reject);
  });
}

function view(store: VoiceStore, it: Sound) {
  return { ...it, path: store.path(it) };
}

export function karmoVoiceRoutes(options: { store?: VoiceStore; assetsDir: string; log?: (m: string) => void }): KarmoVoiceRoutes {
  const store = options.store ?? new VoiceStore();
  const log = options.log ?? (() => {});
  const pending = new Map<string, Promise<string>>();

  /** 글을 mp3 로. 같은 말, 같은 목소리면 만든 파일을 다시 씀 */
  function synth(text: string, cfg: VoiceConfig): Promise<string> {
    const rate = `${cfg.rate >= 0 ? '+' : ''}${Math.round(cfg.rate)}%`;
    const pitch = `${cfg.pitch >= 0 ? '+' : ''}${Math.round(cfg.pitch)}Hz`;
    const key = createHash('sha1').update(`${cfg.voice}|${rate}|${pitch}|${text}`).digest('hex').slice(0, 20);
    const file = join(store.cacheDir, `${key}.mp3`);
    if (existsSync(file)) return Promise.resolve(file);
    const running = pending.get(key);
    if (running) return running;
    const job = edgeSpeech({ rate, pitch })
      .synthesize(text, cfg.voice)
      .then((buf) => {
        if (buf.length === 0) throw new Error('빈 소리');
        writeFileSync(file, buf);
        return file;
      })
      .finally(() => pending.delete(key));
    pending.set(key, job);
    return job;
  }

  function state() {
    return {
      home: store.home,
      items: store.items.map((it) => view(store, it)),
      groups: store.groups(),
      wheel: store.wheelItems().map((it) => view(store, it)),
      config: store.config,
      phrases: store.phrases,
      effects: EFFECTS,
      voices: VOICES,
    };
  }

  async function api(req: IncomingMessage, res: ServerResponse, url: string): Promise<void> {
    const u = new URL(url, 'http://localhost');
    const path = u.pathname.slice('/karmo-voice/api'.length);
    if (path === '/state' && req.method === 'GET') return sendJson(res, 200, state());
    if (path === '/search' && req.method === 'GET') {
      const q = u.searchParams.get('q') ?? '';
      try {
        return sendJson(res, 200, { results: q.trim() === '' ? [] : await searchMyinstants(q) });
      } catch (e) {
        return sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
      }
    }
    if (req.method !== 'POST') return sendJson(res, 405, { error: 'POST 만' });
    const body = (await readBody(req)) as Record<string, unknown>;
    switch (path) {
      case '/config':
        store.saveConfig(body as Partial<VoiceConfig>);
        return sendJson(res, 200, { config: store.config });
      case '/phrases':
        store.savePhrases(Array.isArray(body.lines) ? body.lines.map(String) : []);
        return sendJson(res, 200, { phrases: store.phrases });
      case '/sound': {
        const file = String(body.file ?? '');
        if (body.remove === true) store.remove(file);
        else if (typeof body.move === 'number') store.move(file, body.move);
        else if (body.patch && typeof body.patch === 'object') {
          if (!store.update(file, body.patch as Partial<Sound>)) return sendJson(res, 404, { error: '없는 소리' });
        }
        return sendJson(res, 200, state());
      }
      case '/tts': {
        const text = String(body.text ?? '').trim().slice(0, 400);
        if (text === '') return sendJson(res, 400, { error: '빈 글' });
        const started = Date.now();
        try {
          const file = await synth(text, store.config);
          return sendJson(res, 200, { path: file, ms: Date.now() - started });
        } catch (e) {
          return sendJson(res, 502, { error: `목소리 만들기 실패 (${e instanceof Error ? e.message : String(e)})` });
        }
      }
      case '/preview': {
        // 온라인 결과 미리듣기. 받은 파일은 캐시에 두고 다시 쓰지 않음
        try {
          const url = String(body.url ?? '');
          const file = join(store.cacheDir, `web-${createHash('sha1').update(url).digest('hex').slice(0, 20)}.mp3`);
          if (!existsSync(file)) writeFileSync(file, await fetchSound(url));
          return sendJson(res, 200, { path: file });
        } catch (e) {
          return sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      case '/add': {
        try {
          const data = await fetchSound(String(body.url ?? ''));
          const it = store.addBytes(String(body.title ?? '새 소리'), data, String(body.group || '밈'));
          log(`[KarmoVoice] 소리 추가 ${it.name}`);
          return sendJson(res, 200, { added: it.file, ...state() });
        } catch (e) {
          return sendJson(res, 502, { error: e instanceof Error ? e.message : String(e) });
        }
      }
      case '/open-folder':
        spawn('explorer.exe', [store.soundsDir], { detached: true, stdio: 'ignore', windowsHide: true }).unref();
        return sendJson(res, 200, {});
      case '/reload':
        store.load();
        return sendJson(res, 200, state());
      default:
        return sendJson(res, 404, { error: '없는 자리' });
    }
  }

  return {
    store,
    handle(req, res, url) {
      if (url === '/karmo-voice' || url === '/karmo-voice/' || url === '/karmo-voice/wheel') {
        const page = url === '/karmo-voice/wheel' ? 'karmo-voice-wheel.html' : 'karmo-voice.html';
        try {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(readFileSync(join(options.assetsDir, page)));
        } catch {
          res.writeHead(404).end();
        }
        return true;
      }
      if (!url.startsWith('/karmo-voice/api/')) return false;
      api(req, res, url).catch((e) => sendJson(res, 500, { error: e instanceof Error ? e.message : String(e) }));
      return true;
    },
  };
}
