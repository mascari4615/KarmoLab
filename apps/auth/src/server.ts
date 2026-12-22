// 실행 진입: node src/server.ts
import { createPublicServer } from './app.ts';
import { HOST, loadConfig } from './config.ts';
import { AuthDb } from './db.ts';

const BACKUP_EVERY_MS = 24 * 60 * 60 * 1000;

const config = loadConfig();
const db = AuthDb.open(config.dataDir, { create: config.createDb });

const backup = () => {
  try {
    console.log(`[auth] 백업: ${db.backup(config.dataDir)}`);
  } catch (error) {
    console.error('[auth] 백업 실패:', error);
  }
};
backup();
setInterval(backup, BACKUP_EVERY_MS).unref();

const servers = [createPublicServer(db).listen(config.publicPort, HOST, () => console.log(`[auth] public http://${HOST}:${config.publicPort}`))];

const stop = () => {
  for (const server of servers) server.close();
  db.close();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
