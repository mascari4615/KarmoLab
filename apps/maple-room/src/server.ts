/**
 * 메이플 친구방 서버 진입.
 * - NEXON_API_KEY  넥슨 오픈 API 키 (없으면 조회만, 추가와 갱신은 503)
 * - MAPLE_ROOM_DATA 저장 폴더 (기본 이 앱의 data/)
 * - PORT           듣는 포트 (기본 4630)
 * - HOST           듣는 주소 (기본 127.0.0.1)
 */
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NexonMapleClient } from './collect/nexon.ts';
import { MapleRoomStore } from './store.ts';
import { createHandler, DEFAULT_PORT } from './app.ts';

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dataDir = path.resolve(process.env.MAPLE_ROOM_DATA || path.join(appRoot, 'data'));
const port = Number(process.env.PORT || DEFAULT_PORT);
const host = process.env.HOST || '127.0.0.1';

const store = new MapleRoomStore(new NexonMapleClient(process.env.NEXON_API_KEY), path.join(dataDir, 'maple-room-state.json'));
const server = http.createServer(createHandler(store, path.join(appRoot, 'public'), path.join(appRoot, 'fixtures', 'demo-room.json')));

server.listen(port, host, () => {
  console.log(`[maple-room] http://${host}:${port}/ (넥슨 키 ${store.hasKey ? '있음' : '없음'}, 저장 ${dataDir})`);
});
