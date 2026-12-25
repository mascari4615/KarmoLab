/**
 * 뜻을 재는 작은 모델이 사는 프로세스. meaning.ts 가 띄우고, 한동안 안 쓰면 끝냄.
 *
 * 8비트로 줄인 판을 씀. 온전한 판보다 310MB 가볍고 세 배 가까이 빠르며, 닮은 정도의 차이는 0.05 안쪽 (실측 2026-12-24).
 * 받아 오지 못하면 이미 받아 둔 온전한 판으로
 */
type Embed = (text: string, options: unknown) => Promise<{ data: Float32Array }>;

const model = process.argv[2] ?? '';
const tell = (message: unknown): void => { process.send?.(message); };

async function load(): Promise<Embed> {
  const { pipeline } = await import('@huggingface/transformers');
  try {
    return (await pipeline('feature-extraction', model, { dtype: 'q8' })) as unknown as Embed;
  } catch {
    return (await pipeline('feature-extraction', model)) as unknown as Embed;
  }
}

process.on('disconnect', () => process.exit(0));
load().then(
  (embed) => {
    process.on('message', (raw) => {
      const { id, text } = raw as { id: number; text: string };
      embed(text, { pooling: 'mean', normalize: true }).then((out) => tell({ id, v: Array.from(out.data) }), () => tell({ id, v: null }));
    });
    tell({ ready: true });
  },
  (e) => {
    tell({ failed: e instanceof Error ? e.message : String(e) });
    setTimeout(() => process.exit(1), 200);
  },
);
