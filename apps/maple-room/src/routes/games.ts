/**
 * GET /api/games -> [{ id, name, available }]. 방 만들기 화면이 고를 수 있는 게임 목록 (준비 중은 available false)
 */
import { send, type Route } from '../http.ts';
import { gameList } from '../games/registry.ts';

export function gamesRoute(): Route {
  return async (req, res, url) => {
    if (url.pathname !== '/api/games') return false;
    if ((req.method ?? 'GET') !== 'GET') {
      send(res, 405, { error: 'method' });
      return true;
    }
    send(res, 200, gameList());
    return true;
  };
}
