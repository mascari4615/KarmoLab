// 재는 도구가 같이 쓰는 받기. 한 번 받은 것은 .cache/ 에 남겨 다시 씀 (약 100MB, 올리지 않음)
import { fileURLToPath } from 'node:url';
import { getter as real } from '../core/get.mjs';
export const getter = () => real(fileURLToPath(new URL('./.cache', import.meta.url)));
