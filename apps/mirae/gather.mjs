// AI 가 올린 mirae-ai/* 브랜치 거두기. main 에서 도는 받기 작업의 첫 걸음 (.github/workflows/mirae.yml)
// 브랜치에서는 hand.json 의 글자만 가져오고 검사는 여기 (main) 의 코드로 함. 통과한 것은 games/ 에 놓고, 결과를 gathered.json 에
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { checkAll } from './check.mjs';
import { getter } from './core/get.mjs';
const FILE = /^apps\/mirae\/games\/([a-z0-9]+)\/hand\.json$/;
/** git: (...인자) => 글자. 돌려주는 것: { take: [{ branch, sha, files: [{ path, was }] }], blocked: [{ branch, game, text }] } */
export async function gather({ git, dir, text, now }) {
  const take = [],
    blocked = [],
    blob = (ref, f) => {
      try {
        return git('rev-parse', '--verify', '-q', `${ref}:${f}`).trim();
      } catch {
        return '';
      }
    };
  const refs = git('for-each-ref', '--sort=committerdate', '--format=%(refname) %(objectname)', 'refs/remotes/ai/').split('\n').filter(Boolean);
  for (const r of refs) {
    const [ref, sha] = r.split(' '),
      branch = 'mirae-ai/' + ref.slice('refs/remotes/ai/'.length),
      put = [];
    let games = [];
    const no = (t, game = games[0] ?? null) => blocked.push({ branch, game, text: t });
    const base = git('merge-base', 'HEAD', sha).trim(),
      files = git('diff', '--name-status', '--no-renames', base, sha).split('\n').filter(Boolean).map((l) => l.split('\t'));
    games = files.flatMap(([, f]) => FILE.exec(f)?.[1] ?? []);
    const other = files.filter(([how, f]) => !FILE.test(f) || !/^[AM]$/.test(how));
    if (other.length) {
      no(`hand.json 말고 다른 것이 바뀜: ${other.map(([, f]) => f).slice(0, 3).join(' ')}`);
      continue;
    }
    // 이미 main 과 같으면 할 것이 없음. 브랜치만 치움
    const fresh = files.filter(([, f]) => blob(sha, f) !== blob('HEAD', f));
    if (!fresh.length) {
      take.push({ branch, sha, files: [] });
      continue;
    }
    const at = (f) => new URL(f.slice('apps/mirae/games/'.length), dir),
      gone = fresh.find(([, f]) => !fs.existsSync(new URL('.', at(f)))),
      moved = fresh.find(([, f]) => blob(base, f) !== blob('HEAD', f) || put.includes(f));
    if (gone || moved) {
      no(gone ? `없는 게임: ${gone[1]}` : `그 사이 main 의 ${moved[1]} 이 바뀜. main 을 합쳐 다시 올릴 것`);
      continue;
    }
    // 앞의 브랜치가 같은 파일을 이미 고쳤으면 다음 실행에서
    if (fresh.some(([, f]) => take.some((t) => t.files.some((x) => x.path === f)))) continue;
    const back = fresh.map(([, f]) => [at(f), fs.existsSync(at(f)) ? fs.readFileSync(at(f)) : null]);
    for (const [, f] of fresh) fs.writeFileSync(at(f), git('show', `${sha}:${f}`));
    let r2;
    try {
      r2 = await checkAll({ before: (f) => (blob('HEAD', `apps/mirae/games/${f}`) ? git('show', `HEAD:apps/mirae/games/${f}`) : null), ai: true, dir, text, now });
    } catch (e) {
      r2 = { bad: [{ game: games[0], text: e.message }], blind: [] };
    }
    const mine = [...r2.bad, ...r2.blind].filter((t) => games.includes(t.game));
    if (mine.length) {
      for (const [f, was] of back) was === null ? fs.rmSync(f) : fs.writeFileSync(f, was);
      no(mine.map((t) => t.text).slice(0, 3).join(' / '), mine[0].game);
    } else take.push({ branch, sha, files: fresh.map(([, f]) => ({ path: f, was: blob('HEAD', f) })) });
  }
  return { take, blocked };
}
if (path.basename(process.argv[1] ?? '') === 'gather.mjs') {
  const root = new URL('../../', import.meta.url),
    git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'pipe'] });
  const out = await gather({ git, dir: new URL('games/', import.meta.url), text: getter().text });
  fs.writeFileSync(new URL('gathered.json', import.meta.url), JSON.stringify(out));
  for (const t of out.take) console.log(`거둠: ${t.branch} (${t.files.map((f) => f.path.split('/').at(-2)).join(' ') || '이미 들어감'})`);
  for (const b of out.blocked) console.log(`막음: ${b.branch}: ${b.text}`);
  if (!out.take.length && !out.blocked.length) console.log('AI 브랜치 없음');
}
