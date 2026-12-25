/**
 * 화면 위에 뜬 것 (메뉴, 재생, 크게 본 사진) 을 뒤로 가기로 닫기
 *
 * 열 때 같은 주소로 항목 하나를 쌓고, 뒤로 가기가 오면 그 항목만 빠지며 닫힘. 아래 화면은 그대로.
 * 단추로 닫을 때는 쌓은 항목도 같이 뺌. 겹쳐 뜬 것은 깊이로 가름 (번들마다 따로 실려도 history.state 를 같이 봄)
 */
export interface BackLayer {
  /** 단추로 닫음. 쌓은 항목이 빠진 뒤에 then. 이동은 여기서 해야 빼기가 새 주소를 되돌리지 않음 */
  done(then?: () => void): void;
  /** 이미 다른 주소로 넘어감. 항목은 두고 듣기만 그침 */
  drop(): void;
}

const depth = (): number => Number((history.state as { layer?: number } | null)?.layer) || 0;

export function pushLayer(close: () => void): BackLayer {
  const mine = depth() + 1; let open = true;
  const off = (): void => { open = false; window.removeEventListener('popstate', back); };
  function back(): void { if (depth() >= mine) return; off(); close(); }
  try { history.pushState({ layer: mine }, '', location.href); } catch { return { done: (then) => then?.(), drop: () => undefined }; }
  window.addEventListener('popstate', back);
  return {
    done(then) {
      if (!open) { then?.(); return; }
      off();
      // 그사이 다른 주소가 쌓였으면 빼면 안 됨
      if (depth() !== mine) { then?.(); return; }
      let ran = false; const go = (): void => { if (ran) return; ran = true; window.removeEventListener('popstate', go); clearTimeout(late); then?.(); };
      const late = window.setTimeout(go, 400);
      window.addEventListener('popstate', go); history.back();
    },
    drop: off,
  };
}
