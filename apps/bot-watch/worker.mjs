/**
 * bot-watch.mascari4615.com Worker. 디스코드 봇 (karmolab-bot) 이 살아 있는지 1분마다 보고 멎으면 디스코드로 알림
 * 봇이 도는 노트북 밖에서 돎. 같은 기계에 두면 같이 죽어서 못 알림
 *   예약 실행  확인 한 번. 규칙은 src/watch.mjs, 지난 확인은 Durable Object 하나에 남음
 *   GET /  마지막 확인과 알림 (JSON). 이 감시가 멎었거나 알림을 못 보내면 503. 보조 감시 yawnbot-health.yml 이 봄
 */
import { DurableObject } from 'cloudflare:workers';
import { embed, judge, report, settle, step } from './src/watch.mjs';

const WAIT_MS = 10_000;

/** 지난 확인을 기억하는 자리. 하나만 씀 */
export class Memory extends DurableObject {
  record(result, now) {
    const { state, notice } = step(this.read(), result, now);
    this.ctx.storage.kv.put('state', state);
    return notice;
  }

  settle(notice, error, now) {
    this.ctx.storage.kv.put('state', settle(this.read(), notice, error, now));
  }

  read() {
    return this.ctx.storage.kv.get('state');
  }
}

const memory = (env) => env.MEMORY.get(env.MEMORY.idFromName('bot'), { locationHint: 'apac' });

async function ask(url) {
  try {
    const res = await fetch(url, { cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(WAIT_MS) });
    return judge(res.status, await res.text());
  } catch (e) {
    return { ok: false, why: e?.name === 'TimeoutError' ? `${WAIT_MS / 1000}초 안에 응답 없음` : '연결 실패' };
  }
}

/** 디스코드가 받았으면 null, 아니면 까닭. 주소가 비밀값이라 오류 글을 그대로 남기지 않음 */
async function tell(webhook, notice) {
  if (!webhook) return '알림 주소 없음';
  try {
    const url = new URL(webhook);
    url.searchParams.set('wait', 'true');
    const res = await fetch(url, {
      method: 'POST',
      // 디스코드는 이 모양의 User-Agent 가 없는 요청을 막을 수 있음 (개발자 문서 Reference)
      headers: { 'content-type': 'application/json', 'user-agent': 'DiscordBot (bot-watch, 1)' },
      body: JSON.stringify({ username: '벼루 감시', embeds: [embed(notice)], allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(WAIT_MS),
    });
    return res.ok ? null : `HTTP ${res.status}`;
  } catch (e) {
    return e?.name === 'TimeoutError' ? '응답 없음' : '연결 실패';
  }
}

export default {
  async scheduled({ scheduledTime: now }, env) {
    const notice = await memory(env).record(await ask(env.HEALTH_URL), now);
    if (!notice) return;
    const error = await tell(env.ALERT_WEBHOOK_URL, notice);
    await memory(env).settle(notice, error, now);
    if (error) console.error(`알림 실패: ${notice.kind}, ${error}`);
  },

  async fetch(request, env) {
    if (new URL(request.url).pathname !== '/') return new Response(null, { status: 404 });
    const body = report(await memory(env).read(), Date.now());
    return Response.json(body, { status: body.problem ? 503 : 200, headers: { 'cache-control': 'no-store' } });
  },
};
