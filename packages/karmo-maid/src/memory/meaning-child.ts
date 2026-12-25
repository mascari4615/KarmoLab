/**
 * 뜻을 재는 작은 모델이 사는 프로세스. meaning.ts 가 띄우고, 한동안 안 쓰면 끝냄.
 *
 * 줄인 판만 씀. 못 받아 왔다고 온전한 판으로 물러서면 1.2GB 를 받음
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { readParts, readyLibrary } from './meaning-library';

type Library = typeof import('@huggingface/transformers', { with: { 'resolution-mode': 'import' } });
type Embed = (text: string) => Promise<Float32Array>;

const [model = '', dtype = 'q8', folder = ''] = process.argv.slice(2);
const tell = (message: unknown): void => { process.send?.(message); };

/** 저장소에서 돌면 깔려 있는 것, 묶음에서 돌면 받아 둔 것 */
async function library(): Promise<Library> {
  try {
    return await import('@huggingface/transformers');
  } catch (e) {
    const parts = join(__dirname, 'meaning-parts.json');
    if (folder === '' || existsSync(parts) === false) throw e;
    const place = await readyLibrary(readParts(parts), folder, { note: (note) => tell({ note }) });
    return createRequire(join(place, 'index.js'))('@huggingface/transformers') as Library;
  }
}

async function load(): Promise<Embed> {
  const { AutoModel, AutoTokenizer, env, mean_pooling } = await library();
  // 기본 자리는 라이브러리 폴더 안. 판이 바뀌면 모델까지 다시 받게 됨
  if (folder !== '') {
    env.cacheDir = join(folder, 'models');
    if (existsSync(join(env.cacheDir, model)) === false) tell({ note: '뜻 기억에 쓸 모델을 받는 중 (처음 한 번, 약 220MB)' });
  }
  const tokenizer = await AutoTokenizer.from_pretrained(model);
  const run = await AutoModel.from_pretrained(model, { dtype } as Parameters<typeof AutoModel.from_pretrained>[1]);
  return async (text) => {
    const input = await tokenizer(text);
    const out = await run(input);
    // 문장 벡터를 따로 내는 모델이면 그것. pipeline 은 이걸 버리고 중간값을 평균 내서 덜 맞힘 (4.3.0)
    const whole = out.sentence_embedding ?? mean_pooling(out.last_hidden_state, input.attention_mask);
    return whole.normalize(2, -1).data as Float32Array;
  };
}

process.on('disconnect', () => process.exit(0));
load().then(
  (embed) => {
    process.on('message', (raw) => {
      const { id, text } = raw as { id: number; text: string };
      embed(text).then((v) => tell({ id, v: Array.from(v) }), () => tell({ id, v: null }));
    });
    tell({ ready: true });
  },
  (e) => {
    tell({ failed: e instanceof Error ? e.message : String(e) });
    setTimeout(() => process.exit(1), 200);
  },
);
