// 실행 진입: node src/server.ts
import { announceAdminChanges } from './admin.ts';
import { createPublicServer } from './app.ts';
import { HOST, loadConfig } from './config.ts';
import { AuthDb } from './db.ts';
import { oauthConfig } from './discord.ts';
import { createInternalServer } from './internal.ts';
import { relyingParty } from './passkey.ts';
import { serviceKeys } from './service-keys.ts';
import { createStore } from './store/index.ts';
import { Tickets } from './ticket.ts';

const BACKUP_EVERY_MS = 24 * 60 * 60 * 1000;

const config = loadConfig();
const db = AuthDb.open(config.dataDir, { create: config.createDb });

const store = createStore(db);
const adminChanges = announceAdminChanges(store);
if (adminChanges) console.log(`[auth] 운영자 변경 ${adminChanges}건을 변경 목록에 실음`);
const deps = { store, oauth: oauthConfig(), rp: relyingParty(), fetcher: fetch, tickets: new Tickets(store.now) };
if (!deps.oauth.ready) console.warn('[auth] CLIENT_ID 나 DISCORD_CLIENT_SECRET 없음, 디스코드 로그인 꺼짐');

const backup = () => {
  store.sessions.prune();
  try {
    console.log(`[auth] 백업: ${db.backup(config.dataDir)}`);
  } catch (error) {
    console.error('[auth] 백업 실패:', error);
  }
};
backup();
setInterval(backup, BACKUP_EVERY_MS).unref();

const servers = [
  createPublicServer(deps).listen(config.publicPort, HOST, () => console.log(`[auth] public http://${HOST}:${config.publicPort}`)),
  createInternalServer(deps, serviceKeys()).listen(config.internalPort, HOST, () => console.log(`[auth] internal http://${HOST}:${config.internalPort}`)),
];

const stop = () => {
  for (const server of servers) server.close();
  db.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
