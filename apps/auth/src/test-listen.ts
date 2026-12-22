// 시험 전용. 루프백 임의 포트. fetch 가 막는 포트 (Fetch 표준 bad port) 를 받으면 다시
import type { Server } from 'node:http';

const BAD_PORTS = new Set([1719, 1720, 1723, 2049, 3659, 4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6679, 6697, 10080]);

export async function listen(server: Server): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const { port } = server.address() as { port: number };
    if (port > 1024 && !BAD_PORTS.has(port)) return `http://127.0.0.1:${port}`;
    await new Promise((resolve) => server.close(resolve));
  }
  throw new Error('no usable test port');
}
