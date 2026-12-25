/**
 * 뜻을 재는 작은 모델이 사는 프로세스. meaning.ts 가 띄우고, 한동안 안 쓰면 끝냄.
 *
 * 줄인 판만 씀. 못 받아 왔다고 온전한 판으로 물러서면 1.2GB 를 받음
 */
type Embed = (text: string) => Promise<Float32Array>;

const [model = '', dtype = 'q8'] = process.argv.slice(2);
const tell = (message: unknown): void => { process.send?.(message); };

async function load(): Promise<Embed> {
  const { AutoModel, AutoTokenizer, mean_pooling } = await import('@huggingface/transformers');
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
