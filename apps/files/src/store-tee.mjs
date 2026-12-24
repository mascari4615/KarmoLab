/**
 * Drive 정본 + 선택 열람 저장(R2). 정본 put 실패는 올리고 끝.
 * 여분은 실패해도 정본을 되돌리지 않는다.
 *
 * `allowExtra` 는 값 상한 (mirror-budget). 거절되면 여분만 건너뛴다.
 * 정본은 그대로 간다. 파일이 사라지는 것보다 화면에서 못 보는 편이 낫다.
 */
export function teeStore(primary, extra, opts = {}) {
  const allowExtra = opts.allowExtra ?? (() => true);
  return {
    async put(key, bytes) {
      await primary.put(key, bytes);
      if (!extra) return;
      if (!allowExtra(key, bytes.length)) return;
      try {
        await extra.put(key, bytes);
      } catch {
        /* 정본은 이미 들어갔다. 색인은 끝에서 `syncIndex` 가 맞춘다 */
      }
    },
    async get(key) {
      return primary.get(key);
    },
  };
}

/**
 * 열람 저장의 색인을 정본과 맞춘다. 이미 같으면 안 쓰고 `false`.
 *
 * 색인 쓰기가 여분에서만 한 번 실패하면, 바뀐 것이 없는 다음 전송은 색인을 안 써서
 * 새 파일이 화면에 계속 안 보인다. 그래서 전송 끝마다 견준다.
 * 잠금 안에서 부른다. 아니면 다른 전송기가 막 쓴 새 색인을 옛것으로 덮을 수 있다.
 */
export async function syncIndex(primary, extra, lock = (fn) => fn()) {
  return lock(async (stillHeld) => {
    const want = await primary.get('idx');
    if (!want) return false;
    const got = await extra.get('idx');
    if (got && got.length === want.length && got.every((b, i) => b === want[i])) return false;
    await stillHeld?.();
    await extra.put('idx', want);
    return true;
  });
}
