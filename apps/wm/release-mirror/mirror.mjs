// 비공개 WM 릴리스를 KarmoLab 공개 릴리스로 복사. 이미 공개된 판은 이름과 노트만 맞춤
// 비공개 쪽에서 지운 판은 공개본을 저절로 지우지 않음. 공개본도 손으로 지움
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { appendFile, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { repository, sourceRepository } from '../official/release-data.mjs';
import { checkedManifest, guardPublic, isManifest, publicAssets, publicBody, publicTag, publicTitle, selectReleases } from './plan.mjs';

const wanted = process.argv[2] || 'latest';
const readToken = process.env.WM_READ_TOKEN;
if (!readToken) throw new Error('WM_READ_TOKEN secret is missing (fine-grained token, Witch-Mendokusai, Contents: read)');

const forbiddenTerms = (await readFile(process.env.PORTAL_FORBIDDEN_LIST, 'utf8')).split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
if (!forbiddenTerms.length) throw new Error('Public-content guard list is empty');

const request = async (path, accept = 'application/vnd.github+json') => {
  const response = await fetch(`https://api.github.com/repos/${sourceRepository}/${path}`, {
    headers: { Authorization: `Bearer ${readToken}`, Accept: accept, 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'wm-release-mirror' } });
  if (!response.ok) throw new Error(`WM source HTTP ${response.status}`);
  return response;
};
const gh = (...args) => execFileSync('gh', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
const sha256 = async file => {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
};

const source = [];
for (let page = 1; ; page++) {
  const batch = await (await request(`releases?per_page=100&page=${page}`)).json();
  source.push(...batch);
  if (batch.length < 100) break;
}
const existing = new Map(JSON.parse(gh('release', 'list', '--repo', repository, '--limit', '1000', '--json', 'tagName,isDraft')).map(release => [release.tagName, release]));

let changed = false;
// 판 하나가 공개될 때마다 적음. 뒤의 판에서 죽어도 사이트는 새로 냄
const markChanged = async () => {
  if (!changed && process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, 'changed=true\n');
  changed = true;
};
for (const release of selectReleases(source, wanted).reverse()) {
  const tag = publicTag(release.tag_name);
  const previous = existing.get(tag);
  const { sha } = await (await request(`commits/${encodeURIComponent(release.tag_name)}`)).json();
  const body = publicBody(release, sha), title = publicTitle(release);
  guardPublic(release, body, forbiddenTerms);
  if (previous && !previous.isDraft) {
    const live = JSON.parse(gh('release', 'view', tag, '--repo', repository, '--json', 'name,body'));
    if (live.name === title && live.body.replace(/\r\n/g, '\n').trim() === body.replace(/\r\n/g, '\n').trim()) { console.log(`${tag}: already public`); continue; }
    gh('release', 'edit', tag, '--repo', repository, '--title', title, '--notes', body);
    await markChanged();
    console.log(`${tag}: updated title and notes`);
    continue;
  }
  if (previous) gh('release', 'delete', tag, '--repo', repository, '--yes');

  const folder = await mkdtemp(join(tmpdir(), 'wm-release-'));
  try {
    const files = [];
    let manifest = null;
    for (const asset of publicAssets(release)) {
      const file = join(folder, asset.name);
      await pipeline(Readable.fromWeb((await request(`releases/assets/${asset.id}`, 'application/octet-stream')).body), createWriteStream(file));
      if ((await stat(file)).size !== asset.size) throw new Error(`${asset.name}: size mismatch`);
      if (asset.digest && asset.digest !== `sha256:${await sha256(file)}`) throw new Error(`${asset.name}: digest mismatch`);
      if (isManifest(release, asset)) manifest = { file, data: JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/, '')) };
      files.push(file);
    }
    const checked = checkedManifest(release, manifest?.data, sha, forbiddenTerms);
    if (checked) await writeFile(manifest.file, JSON.stringify(checked, null, 2) + '\n');
    const notes = join(folder, 'public-body.txt');
    await writeFile(notes, body);
    // 초안으로 다 올린 뒤 한 번에 공개. 중간에 죽으면 다음 실행이 초안을 지우고 다시 함
    gh('release', 'create', tag, ...files, '--repo', repository, '--target', 'main', '--draft', '--prerelease', '--title', title, '--notes-file', notes);
    gh('release', 'edit', tag, '--repo', repository, '--draft=false', '--prerelease');
    await markChanged();
    console.log(`${tag}: published ${files.length} files`);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
