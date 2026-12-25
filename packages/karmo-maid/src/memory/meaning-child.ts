/**
 * 뜻을 재는 작은 모델이 사는 프로세스. meaning.ts 가 띄우고, 한동안 안 쓰면 끝냄.
 *
 * 줄인 판만 씀. 못 받아 왔다고 온전한 판으로 물러서면 1.2GB 를 받음
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

import { markBroken, readParts, readyLibrary, readyModel, type ModelFiles } from './meaning-library';

type Library = typeof import('@huggingface/transformers', { with: { 'resolution-mode': 'import' } });
type Embed = (text: string) => Promise<Float32Array>;

const model = JSON.parse(process.argv[2] ?? '{}') as ModelFiles & { dtype: string };
const folder = process.argv[3] ?? '';
const tell = (message: unknown): void => { process.send?.(message); };
const note = (text: string): void => tell({ note: text });

/** 저장소에서 돌면 깔려 있는 것, 묶음에서 돌면 받아 둔 것 */
async function library(): Promise<Library> {
  try {
    return await import('@huggingface/transformers');
  } catch (e) {
    const parts = join(__dirname, 'meaning-parts.json');
    if (folder === '' || existsSync(parts) === false) throw e;
    // 라이브러리 안의 sharp 가 20.9 부터. 다 받고 나서 안 열리느니 먼저 말함
    const [major = 0, minor = 0] = process.versions.node.split('.').map(Number);
    if (major < 20 || (major === 20 && minor < 9)) throw new Error(`Node 20.9 이상이 필요함 (지금 ${process.versions.node})`);
    const place = await readyLibrary(readParts(parts), folder, { note });
    try {
      return createRequire(join(place, 'index.js'))('@huggingface/transformers') as Library;
    } catch (broken) {
      markBroken(place);
      throw broken;
    }
  }
}

async function load(): Promise<Embed> {
  const { AutoModel, AutoTokenizer, env, mean_pooling } = await library();
  if (folder === '') return open();
  const place = await readyModel(model, folder, { note });
  env.localModelPath = place;
  env.allowRemoteModels = false;
  try {
    return await open();
  } catch (e) {
    markBroken(place);
    throw e;
  }

  async function open(): Promise<Embed> {
    const tokenizer = await AutoTokenizer.from_pretrained(model.name);
    const run = await AutoModel.from_pretrained(model.name, { dtype: model.dtype } as Parameters<typeof AutoModel.from_pretrained>[1]);
    return async (text) => {
      const input = await tokenizer(text);
      const out = await run(input);
      // 문장 벡터를 따로 내는 모델이면 그것. pipeline 은 이걸 버리고 중간값을 평균 내서 덜 맞힘 (4.3.0)
      const whole = out.sentence_embedding ?? mean_pooling(out.last_hidden_state, input.attention_mask);
      return whole.normalize(2, -1).data as Float32Array;
    };
  }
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
    const cause = e instanceof Error && e.cause instanceof Error ? ` (${e.cause.message})` : '';
    tell({ failed: (e instanceof Error ? e.message : String(e)) + cause });
    setTimeout(() => process.exit(1), 200);
  },
);
