// 백업에서 되살린 뒤: npm run rotate-epoch -- --data <auth 데이터 폴더>
import { parseArgs } from 'node:util';
import { AuthDb } from './db.ts';

const { values } = parseArgs({ options: { data: { type: 'string' } } });
if (!values.data) throw new Error('--data 필요');
const db = AuthDb.open(values.data);
try {
  console.log(`새 epoch: ${db.rotateEpoch()}`);
} finally {
  db.close();
}
