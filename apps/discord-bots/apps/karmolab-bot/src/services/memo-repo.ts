/**
 * 봇이 memo 클론 하나를 만질 때의 공통 규칙. 되감는 쪽(memo-sync)과 올리는 쪽(memo-push)이 같이 쓴다.
 * 둘은 HEAD 와 FETCH_HEAD 를 나눠 써서, 겹치면 서로의 커밋이나 fetch 결과를 밟는다.
 */
import path from 'path';

/** 봇 커밋의 기본 이메일. 안 올라간 커밋이 봇 것인지 가를 때도 이것으로 본다 */
export const DEFAULT_AUTHOR_EMAIL = 'noreply@bot.mascari4615.com';

const tails = new Map<string, Promise<unknown>>();

/** 같은 클론을 만지는 일을 한 줄로 세운다. 앞이 실패해도 뒤는 돈다 */
export function withMemoRepo<T>(repoPath: string, job: () => Promise<T>): Promise<T> {
  const key = path.resolve(repoPath);
  const run = (tails.get(key) ?? Promise.resolve()).then(job, job);
  tails.set(key, run.catch(() => {}));
  return run;
}

const names = (out: string): string[] => out.split('\0').filter(Boolean);

/**
 * 로컬 커밋을 FETCH_HEAD 위로 옮긴다. 다른 미커밋 편집은 autostash 로 옆에 뒀다 되돌린다.
 * 그 편집이 원격이 바꾼 파일과 겹치면 시작하지 않는다. 되돌리다 충돌하면 남의 편집이 stash 에 갇힌다.
 */
export async function rebaseOntoFetched(run: (args: string[]) => Promise<string>): Promise<void> {
  const dirty = new Set(names(await run(['diff', '--name-only', '-z', 'HEAD'])));
  if (dirty.size > 0) {
    const theirs = names(await run(['diff', '--name-only', '-z', 'HEAD...FETCH_HEAD']));
    const both = theirs.filter((f) => dirty.has(f));
    if (both.length > 0) throw new Error(`미커밋 편집이 원격 변경과 겹침: ${both.slice(0, 5).join(', ')}`);
  }
  try {
    await run(['rebase', '--autostash', 'FETCH_HEAD']);
  } catch (err) {
    await run(['rebase', '--abort']).catch(() => {});
    throw err;
  }
}

/** 원격에 아직 없는 로컬 커밋 sha. 같은 내용이 다른 sha 로 이미 올라간 것(`-`)은 뺀다 */
export async function unpushedCommits(run: (args: string[]) => Promise<string>): Promise<string[]> {
  return (await run(['cherry', 'FETCH_HEAD', 'HEAD']))
    .split('\n')
    .filter((l) => l.startsWith('+ '))
    .map((l) => l.slice(2).trim());
}
