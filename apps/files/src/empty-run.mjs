/**
 * 휴지통 비우기의 알맹이. 원격과 사람 말은 `empty-trash.mjs`, 여기는 무엇을 지울지와 순서.
 * 저장소를 밖에서 받아 시험에서 메모리 저장소로 돌린다. 되돌릴 수 없는 일이라 시험 없이 두지 않는다.
 */
import { chunkKey, dropFiles, flushIndex, readTrash, writeTrash } from './vault.mjs';
import { inTrash, takeTrash } from './trash.mjs';
import { syncIndex } from './store-tee.mjs';

/** 모르는 인자나 이상한 날수는 멈춘다. 흘려 넘기면 거르기가 풀려 휴지통이 통째로 지워진다 */
export function parseEmptyArgs(argv) {
    let yes = false;
    let dry = false;
    let olderDays = 0;
    for (let i = 0; i < argv.length; i++) {
        const [name, inline] = argv[i].split(/=(.*)/s);
        if (name === '--yes' && inline === undefined) yes = true;
        else if (name === '--dry-run' && inline === undefined) dry = true;
        else if (name === '--older-days') {
            const raw = inline ?? argv[++i];
            olderDays = /^\d+(\.\d+)?$/.test(raw ?? '') ? Number(raw) : 0;
            if (!(olderDays > 0)) return { error: `--older-days 는 0 보다 큰 숫자여야 한다: ${raw ?? '(빔)'}` };
        } else return { error: `모르는 인자: ${argv[i]}` };
    }
    return { go: yes && !dry, olderDays };
}

/**
 * 지우는 순서: 청크, 색인의 줄(정본, 열람 저장), 휴지통의 줄.
 * 앞이 실패한 것은 뒤로 안 넘긴다. 색인에서 먼저 빼면 남은 청크의 자리를 잃는다.
 */
export async function emptyVaultTrash({ session, primary, extra, go, olderDays = 0, now = Date.now(), log = console.log }) {
    /* 화면은 휴지통을 열람 저장(R2)에만 쓴다 */
    const bin = { ...session, store: extra ?? primary };
    const trash = await readTrash(bin, { strict: true });
    const cutoff = olderDays > 0 ? now - olderDays * 86400000 : Infinity;

    /* 청크 자리는 색인의 줄(id, flat)이 있어야 안다 */
    const rows = session.index.files.filter((f) => inTrash(trash, f) && trash.items[f.path] <= cutoff);
    const targets = rows.filter((f) => trash.ids[f.path]);
    const unsure = rows.length - targets.length;
    const bytes = targets.reduce((n, f) => n + (f.size || 0), 0);
    log(
        `휴지통 ${Object.keys(trash.items).length}개 중 지울 것 ${targets.length}개 ` +
        `(${(bytes / 1024 / 1024).toFixed(1)} MB) / 전체 ${session.index.files.length}개`,
    );
    if (olderDays > 0) log(`${olderDays}일 넘게 둔 것만`);
    if (unsure) {
        log(`${unsure}개는 건너뜀. 어느 파일을 버렸는지 안 적힌 옛 표시라, 그 뒤에 새로 올린 파일일 수 있다. 화면에서 되살렸다가 다시 버리면 지울 수 있다`);
    }
    if (!go) {
        log('연습입니다. 정말 지우려면 --yes');
        for (const f of targets.slice(0, 20)) log('  ' + f.path);
        if (targets.length > 20) log(`  ... 그리고 ${targets.length - 20}개`);
        return { ok: true, gone: 0, kept: 0, unsure };
    }

    const gone = [];
    let kept = 0;
    for (const f of targets) {
        const keys = Array.from({ length: f.chunks }, (_, i) => chunkKey(f, i));
        if (f.thumb) keys.push(`t/${f.id}`);
        try {
            /* 이미 없는 것은 del 이 조용히 넘긴다. 여기 오는 예외는 진짜 실패 */
            for (const key of keys) for (const store of [primary, extra]) await store?.del?.(key);
            gone.push(f);
        } catch (e) {
            kept += 1;
            log(`못 지움 ${f.path}: ${e?.message ?? e}`);
        }
        if (gone.length && gone.length % 20 === 0) log(`지움 ${gone.length} / ${targets.length}`);
    }

    if (gone.length) {
        await dropFiles(session, gone);
        await flushIndex(session);
        /* 여기서 실패하면 휴지통 표시가 남아, 화면이 청크 없는 파일을 되살려 보이지 않는다 */
        if (extra) await syncIndex(primary, extra, session.indexLock);
        /* 지우는 동안 화면이 고친 휴지통을 다시 읽고, 지운 그 파일의 줄만 뺀다 */
        const latest = await readTrash(bin, { strict: true });
        const paths = gone.filter((f) => inTrash(latest, f)).map((f) => f.path);
        await writeTrash(bin, takeTrash(latest, paths));
    }
    log(`끝. 지움 ${gone.length}개${kept ? `, 못 지움 ${kept}개 (휴지통에 남음)` : ''}`);
    return { ok: kept === 0, gone: gone.length, kept, unsure };
}
