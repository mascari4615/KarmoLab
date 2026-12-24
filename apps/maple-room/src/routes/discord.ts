/**
 * 내 설정의 디스코드 게임 기록 (src/discord-plays.ts). 로그인한 본인 것만
 * - GET  /api/discord          -> { mode, state, since, week, all }. 끔이면 { mode: 'off' }
 * - POST /api/discord { mode } -> 같은 모양. mode = off (기록도 지움), me, friends
 */
import { DISCORD_MODES, type DiscordMode, type DiscordPlays } from '../discord-plays.ts';
import { accountOf } from '../editors.ts';
import { readJson, send, type Route } from '../http.ts';

export function discordRoute(plays: DiscordPlays): Route {
  return async (req, res, _url, parts) => {
    if (parts[0] !== 'api' || parts[1] !== 'discord' || parts.length > 2) return false;
    if (req.method !== 'GET' && req.method !== 'POST') {
      send(res, 405, { error: 'method' });
      return true;
    }
    const body = req.method === 'POST' ? await readJson(req) : null, account = accountOf(req);
    if (!account) send(res, 401, { error: 'needs_login' });
    else if (body && !DISCORD_MODES.includes(body.mode as DiscordMode)) send(res, 400, { error: 'bad_request' });
    else if (!plays.readable) send(res, 503, { error: 'busy' });
    else if (body && !plays.set(account, body.mode as DiscordMode)) send(res, 503, { error: 'busy' });
    else send(res, 200, plays.view(account));
    return true;
  };
}
