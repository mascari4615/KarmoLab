#!/usr/bin/env node
/**
 * 휴지통 비우기. **되돌릴 수 없다.**
 *
 * 왜 PC 에서만 하나: 화면은 표시만 한다. 청크를 지우는 손은 열쇠와 rclone 이 있는 기계에만
 * 둔다. 세션 하나가 털려도 원본이 사라지지 않는다.
 *
 * 지우는 것: 청크(`c/<id>/<n>` 또는 `k/<id>-<n>`), 미리보기(`t/<id>`), 색인의 그 줄, 휴지통의 그 줄.
 * Drive 와 R2 양쪽에서 지운다.
 *
 * 쓰기: node src/empty-trash.mjs --yes [--older-days N] [--dry-run]
 *   `--yes` 없이, 또는 `--dry-run` 이 있으면 무엇을 지울지 보여 주기만 한다.
 */
import { loadFilesEnv } from './env-file.mjs';
import { indexLock } from './index-lock.mjs';
import { rcloneStore, startRcloneDaemon } from './store-rclone.mjs';
import { unlockVault } from './vault.mjs';
import { emptyVaultTrash, parseEmptyArgs } from './empty-run.mjs';

const args = parseEmptyArgs(process.argv.slice(2));
if (args.error) {
    console.error(args.error);
    process.exit(2);
}

await loadFilesEnv();

function need(name) {
    const v = process.env[name];
    if (!v) {
        console.error(`없음: ${name}`);
        process.exit(2);
    }
    return v;
}

const pass = need('FILES_VAULT_PASS');
const remote = process.env.FILES_VAULT_REMOTE || 'gdrive:karm-files-vault';
const extraRemote = process.env.FILES_VAULT_R2 || '';

const daemon = await startRcloneDaemon();
const rcUrl = daemon?.url;
const primary = rcloneStore(remote, { rcUrl, delayMs: rcUrl ? 0 : 400 });
const extra = extraRemote ? rcloneStore(extraRemote, { rcUrl, delayMs: rcUrl ? 0 : 400 }) : null;

const session = await unlockVault(primary, pass);
session.deferIndex = true;
session.indexLock = indexLock();
const result = await emptyVaultTrash({ session, primary, extra, go: args.go, olderDays: args.olderDays });
await daemon?.stop?.();
if (!result.ok) process.exit(1);
