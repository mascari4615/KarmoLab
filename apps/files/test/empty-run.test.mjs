import { test } from 'node:test';
import assert from 'node:assert/strict';
import { emptyVaultTrash, parseEmptyArgs } from '../src/empty-run.mjs';
import { emptyTrash, inTrash, normalizeTrash, putTrash } from '../src/trash.mjs';
import { syncIndex, teeStore } from '../src/store-tee.mjs';
import { createVault, listFiles, memoryStore, putFile, readTrash, unlockVault, writeTrash } from '../src/vault.mjs';
import worker from '../worker.mjs';

const quiet = { log: () => {} };
const withDel = (store) => ({ ...store, async del(key) { store.snapshot().delete(key); } });

/** 정본과 열람 저장이 같은 내용으로 선 저장소. 화면(web)은 열람 저장만 본다 */
async function pair(paths = ['a.txt', 'b.txt']) {
    const primary = withDel(memoryStore());
    const extra = withDel(memoryStore());
    const up = await createVault(teeStore(primary, extra), 'pw', { iterations: 1000 });
    for (const p of paths) await putFile(up, p, new Uint8Array([1, 2, 3]));
    const web = await unlockVault(extra, 'pw');
    const pc = await unlockVault(primary, 'pw');
    pc.deferIndex = true;
    const trash = async (...names) => {
        const files = (await listFiles(web)).filter((f) => names.includes(f.path));
        await writeTrash(web, putTrash(await readTrash(web), files, 1000));
    };
    return { primary, extra, up, web, pc, trash };
}

test('화면에서 버린 것을 PC 가 비우고, 두 색인에서 다 빠진다', async () => {
    const { primary, extra, pc, web, trash } = await pair();
    await trash('a.txt');
    const r = await emptyVaultTrash({ session: pc, primary, extra, go: true, ...quiet });
    assert.equal(r.gone, 1);
    for (const store of [primary, extra]) {
        assert.deepEqual((await listFiles(await unlockVault(store, 'pw'))).map((f) => f.path), ['b.txt']);
        assert.equal([...store.snapshot().keys()].filter((k) => k.startsWith('k/')).length, 1, 'b 의 청크만 남는다');
    }
    assert.deepEqual(await readTrash(web), emptyTrash());
});

test('연습이면 아무것도 안 지운다', async () => {
    const { primary, extra, pc, trash } = await pair();
    await trash('a.txt');
    const before = primary.snapshot().size;
    const { go } = parseEmptyArgs(['--yes', '--dry-run']);
    const r = await emptyVaultTrash({ session: pc, primary, extra, go, ...quiet });
    assert.equal(r.gone, 0);
    assert.equal(primary.snapshot().size, before);
});

test('버린 자리에 새로 올린 파일은 보이고 안 지워진다', async () => {
    const { primary, extra, up, trash } = await pair();
    await trash('a.txt');
    await putFile(up, 'a.txt', new Uint8Array([9, 9]));
    const pc = await unlockVault(primary, 'pw');
    pc.deferIndex = true;
    const mark = await readTrash(await unlockVault(extra, 'pw'));
    assert.equal(inTrash(mark, (await listFiles(pc)).find((f) => f.path === 'a.txt')), false);
    const r = await emptyVaultTrash({ session: pc, primary, extra, go: true, ...quiet });
    assert.equal(r.gone, 0);
});

test('어느 파일인지 안 적힌 옛 표시는 숨기되 안 지운다', async () => {
    const { primary, extra, pc, web } = await pair();
    await writeTrash(web, normalizeTrash({ items: { 'a.txt': 5 } }));
    const r = await emptyVaultTrash({ session: pc, primary, extra, go: true, ...quiet });
    assert.deepEqual([r.gone, r.unsure], [0, 1]);
    assert.equal(inTrash(await readTrash(web), { path: 'a.txt', id: 'x' }), true);
});

test('청크를 못 지운 파일은 색인과 휴지통에 남는다', async () => {
    const { primary, extra, pc, web, trash } = await pair();
    await trash('a.txt');
    const broken = { ...extra, del: async () => { throw new Error('429'); } };
    const r = await emptyVaultTrash({ session: pc, primary, extra: broken, go: true, ...quiet });
    assert.deepEqual([r.ok, r.gone, r.kept], [false, 0, 1]);
    assert.equal((await listFiles(pc)).length, 2);
    assert.deepEqual(Object.keys((await readTrash(web)).items), ['a.txt']);
});

test('날수를 잘못 적으면 멈춘다. 다 지우기로 풀리지 않는다', () => {
    for (const bad of [['--older-days', '30d'], ['--older-days'], ['--older-days='], ['--older-days', '0'], ['--older-day', '3']]) {
        assert.ok(parseEmptyArgs(['--yes', ...bad]).error, bad.join(' '));
    }
    assert.deepEqual(parseEmptyArgs(['--yes', '--older-days=30']), { go: true, olderDays: 30 });
    assert.deepEqual(parseEmptyArgs([]), { go: false, olderDays: 0 });
});

test('고쳐 쓰기 전에 못 읽으면 예외. 빈 목록으로 덮지 않는다', async () => {
    const { web, trash } = await pair();
    await trash('a.txt');
    const down = { ...web, store: { ...web.store, get: async () => { throw new Error('get 503'); } } };
    await assert.rejects(readTrash(down, { strict: true }), /503/);
    assert.deepEqual(await readTrash(down), emptyTrash(), '보여 주기만 할 때는 빈 것');
});

test('열람 저장의 색인 쓰기가 한 번 실패해도 다음 전송 끝에 맞춰진다', async () => {
    const primary = memoryStore();
    const inner = memoryStore();
    let down = false;
    const extra = { ...inner, async put(k, b) { if (down) throw new Error('503'); await inner.put(k, b); } };
    const up = await createVault(teeStore(primary, extra), 'pw', { iterations: 1000 });
    down = true;
    await putFile(up, 'n.txt', new Uint8Array([1]));
    down = false;
    assert.equal(await syncIndex(primary, extra), true);
    assert.deepEqual((await listFiles(await unlockVault(extra, 'pw'))).map((f) => f.path), ['n.txt']);
    assert.equal(await syncIndex(primary, extra), false, '같으면 안 쓴다');
});

test('Worker 중계는 // 로 딴 호스트에 못 간다', async (t) => {
    let seen = '';
    t.mock.method(globalThis, 'fetch', async (u) => { seen = String(u); return new Response('ok'); });
    await worker.fetch(new Request('https://files.mascari4615.com/pc-api//evil.example/x.html'), {});
    assert.equal(new URL(seen).host, 'laptop.mascari4615.com');
});
