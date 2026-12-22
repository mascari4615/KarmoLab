// 계정, 세션, 이름, 코드. 옛 karmolab-accounts.test.ts 의 신원 부분을 옮기고 새 규칙을 더함
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AuthDb } from '../db.ts';
import { tempDir } from '../testing.ts';
import { createStore } from './index.ts';
import { slugifyHandle } from './handles.ts';
import { deviceLabel } from './events.ts';
import { LINK_CODE_TTL_MS, RECOVERY_CODE_COUNT } from './codes.ts';
import { SESSION_TTL_MS } from './sessions.ts';

const user = { discordId: '1234567890', username: 'Mascari4615', displayName: '마스카리', avatarUrl: 'https://cdn.discordapp.com/avatars/1/a.png' };
const other = { discordId: '999', username: 'ring', displayName: '링', avatarUrl: null };

function setup() {
  const dir = tempDir();
  const db = AuthDb.open(dir, { create: true });
  const clock = { at: Date.parse('2026-08-08T05:00:00Z') };
  return { dir, db, clock, store: createStore(db, () => clock.at) };
}
const types = (store: ReturnType<typeof createStore>) => store.feed.since(0, 100).map((c) => c.type);

test('handle 은 주소에 쓸 수 있는 모양', () => {
  assert.equal(slugifyHandle('Mascari4615'), 'mascari4615');
  assert.equal(slugifyHandle('요른 봇!!'), '');
  assert.equal(slugifyHandle('a  b__c'), 'a-b__c');
});

test('같은 디스코드는 계정 하나, handle 은 안 흔들림, 안 바뀌면 변경 목록에 안 쌓임', () => {
  const { store } = setup();
  const first = store.accounts.upsertFromDiscord(user);
  const second = store.accounts.upsertFromDiscord({ ...user, displayName: '이름 바꿈' });
  store.accounts.upsertFromDiscord({ ...user, displayName: '이름 바꿈' });
  assert.equal(second.id, first.id);
  assert.equal(second.handle, first.handle);
  assert.equal(second.displayName, '이름 바꿈');
  assert.equal(store.accounts.count(), 1);
  assert.deepEqual(types(store), ['account.updated', 'account.updated']);
});

test('겹치는 handle 에는 번호', () => {
  const { store } = setup();
  assert.equal(store.accounts.upsertFromDiscord(user).handle, 'mascari4615');
  assert.equal(store.accounts.upsertFromDiscord({ ...user, discordId: '2' }).handle, 'mascari4615-2');
});

test('보이는 이름: 다듬고 24자, 빈 이름 거절', () => {
  const { store } = setup();
  const account = store.accounts.upsertFromDiscord(user);
  assert.equal(store.accounts.setDisplayName(account.id, '  새   이름  ')?.displayName, '새 이름');
  assert.equal(store.accounts.setDisplayName(account.id, 'a'.repeat(40))?.displayName.length, 24);
  assert.equal(store.accounts.setDisplayName(account.id, '   '), null);
});

test('세션: 다시 열어도 남고, 토큰은 장부에 없고, 만료되면 못 씀', () => {
  const { dir, db, store, clock } = setup();
  const account = store.accounts.upsertFromDiscord(user);
  const { token } = store.sessions.create(account.id, 'Windows, Chrome');
  assert.equal(JSON.stringify(db.sql.prepare('SELECT * FROM sessions').all()).includes(token), false);
  db.close();

  const reopened = createStore(AuthDb.open(dir), () => clock.at);
  assert.equal(reopened.sessions.resolve(token)?.accountId, account.id);
  assert.equal(reopened.sessions.resolve('아무거나'), null);
  clock.at += SESSION_TTL_MS + 1;
  assert.equal(reopened.sessions.resolve(token), null);
  assert.equal(reopened.sessions.count(), 0);
});

test('세션 끊기: 하나, 나머지 전부. 남의 것은 못 끊고 끊은 것은 변경 목록에', () => {
  const { store, clock } = setup();
  const account = store.accounts.upsertFromDiscord(user);
  const stranger = store.accounts.upsertFromDiscord(other);
  const here = store.sessions.create(account.id, '이 기기');
  const there = store.sessions.create(account.id, '저 기기');
  store.sessions.create(account.id, '또 다른 기기');
  const current = store.sessions.resolve(here.token)!.id;
  const target = store.sessions.resolve(there.token)!.id;

  const list = store.sessions.list(account.id, current);
  assert.equal(list.length, 3);
  assert.equal(list.filter((s) => s.current).length, 1);
  assert.equal(JSON.stringify(list).includes(here.token), false);
  assert.equal(store.sessions.revoke(stranger.id, target), false);
  assert.equal(store.sessions.revoke(account.id, target), true);
  assert.equal(store.sessions.revokeOthers(account.id, current), 1);
  assert.equal(store.sessions.resolve(here.token)?.accountId, account.id);
  const revoked = store.feed.since(0, 100).filter((c) => c.type === 'session.revoked');
  assert.deepEqual(revoked[0]!.data, { accountId: account.id, sessionIds: [target] });
  assert.equal(revoked.length, 2);

  // 마지막 쓰임은 하루 한 번만
  const seen = store.sessions.list(account.id)[0]!.lastSeenAt;
  clock.at += 60_000;
  store.sessions.resolve(here.token);
  assert.equal(store.sessions.list(account.id)[0]!.lastSeenAt, seen);
  clock.at += 48 * 3600_000;
  store.sessions.resolve(here.token);
  assert.notEqual(store.sessions.list(account.id)[0]!.lastSeenAt, seen);
});

test('복구 코드: 8장, 한 번만, 대소문자와 붙임표 무시, 새로 만들면 옛 것 폐기', () => {
  const { db, store } = setup();
  const account = store.accounts.upsertFromDiscord(user);
  const old = store.codes.issueRecovery(account.id);
  assert.equal(old.length, RECOVERY_CODE_COUNT);
  const codes = store.codes.issueRecovery(account.id);
  assert.equal(store.codes.consumeRecovery(old[0]), null);
  assert.equal(JSON.stringify(db.sql.prepare('SELECT * FROM recovery_codes').all()).includes(codes[0]!), false);
  assert.equal(store.codes.consumeRecovery(codes[0]!.toLowerCase().replace('-', ' ')), account.id);
  assert.equal(store.codes.consumeRecovery(codes[0]), null);
  assert.equal(store.codes.consumeRecovery(''), null);
  assert.equal(store.codes.recoveryLeft(account.id), RECOVERY_CODE_COUNT - 1);
});

test('연결 코드: 한 번만, 5분 뒤에는 못 씀', () => {
  const { store, clock } = setup();
  const account = store.accounts.upsertFromDiscord(user);
  const { code } = store.codes.issueLink(account.id);
  assert.equal(store.codes.consumeLink(code), account.id);
  assert.equal(store.codes.consumeLink(code), null);
  const late = store.codes.issueLink(account.id).code;
  clock.at += LINK_CODE_TTL_MS + 1;
  assert.equal(store.codes.consumeLink(late), null);
});

test('보안 기록: 최근 것부터 50줄, 기기 이름', () => {
  const { store, clock } = setup();
  const account = store.accounts.upsertFromDiscord(user);
  for (let i = 0; i < 60; i += 1) {
    clock.at += 1000;
    store.events.note(account.id, 'login', { detail: String(i) });
  }
  const events = store.events.of(account.id);
  assert.equal(events.length, 50);
  assert.equal(events[0]!.detail, '59');
  assert.equal(deviceLabel('Mozilla/5.0 (Windows NT 10.0) Chrome/130 Safari/537'), 'Windows, Chrome');
  assert.equal(deviceLabel(undefined), '알 수 없는 기기');
});

test('지우기: 신원은 사라지고 이름은 다시 안 내줌', () => {
  const { db, store } = setup();
  const account = store.accounts.upsertFromDiscord(user);
  const { token } = store.sessions.create(account.id);
  store.codes.issueRecovery(account.id);
  store.events.note(account.id, 'login');
  assert.equal(store.lifecycle.delete(account.id), true);
  assert.equal(store.lifecycle.delete(account.id), false);
  assert.equal(store.sessions.resolve(token), null);
  for (const table of ['accounts', 'discord_identities', 'recovery_codes', 'events', 'sessions']) {
    assert.equal(db.sql.prepare(`SELECT * FROM ${table}`).all().length, 0, table);
  }
  assert.equal(store.accounts.byHandle(account.handle), null);
  assert.deepEqual(store.handles.tombstones(), ['mascari4615']);
  assert.equal(store.accounts.upsertFromDiscord(user).handle, 'mascari4615-2');
  const deleted = store.feed.since(0, 100).find((c) => c.type === 'account.deleted')!;
  assert.deepEqual(deleted.data, { accountId: account.id, handles: ['mascari4615'] });
});

test('합치기: 옛 이름은 받는 쪽으로, 옛 로그인은 끊김, 지우면 옛 이름까지 tombstone', () => {
  const { store } = setup();
  const keep = store.accounts.upsertFromDiscord(user);
  const gone = store.accounts.upsertFromDiscord(other);
  const old = store.sessions.create(gone.id, '옛 기기');
  store.events.note(gone.id, 'login', { detail: '옛 기록' });
  assert.equal(store.lifecycle.merge(keep.id, keep.id), null);
  assert.equal(store.lifecycle.merge(keep.id, gone.id)?.id, keep.id);

  assert.equal(store.accounts.byHandle(gone.handle)?.id, keep.id);
  assert.equal(store.accounts.byId(gone.id), null);
  assert.equal(store.sessions.resolve(old.token), null);
  // 받는 쪽에 디스코드가 있으면 덮어쓰지 않음. 지운 쪽 디스코드는 다음 로그인에 새 계정
  assert.equal(store.accounts.byId(keep.id)?.discord?.discordId, user.discordId);
  assert.equal(store.accounts.byDiscordId(other.discordId), null);
  assert.equal(store.events.of(keep.id).some((e) => e.detail === '옛 기록'), true);
  assert.deepEqual(store.handles.aliases(), [{ handle: 'ring', accountId: keep.id }]);
  assert.equal(types(store).includes('account.merged'), true);
  assert.equal(types(store).includes('session.revoked'), true);

  store.lifecycle.delete(keep.id);
  assert.deepEqual(store.handles.tombstones(), ['mascari4615', 'ring']);
});
