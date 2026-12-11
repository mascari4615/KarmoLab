/**
 * 모델 출력 경로 (assistant-handler 의 fenced json {tool,args}) 에서 실행해도 되는 도구 허용 목록.
 *
 * 모델 응답 = 사용자 입력과 외부 글에 영향받는 비신뢰 출력. 승인 없이 실행되므로
 * 로컬 상태 변경과 외부 반출이 없는 읽기 전용 도구만 허용.
 * 레지스트리 (memo/scripts/lib/agent-tool-router.mjs) 는 CLI, cron 등 신뢰 호출자도 쓰므로
 * 수정 없이 여기서 거름.
 *
 * 허용 근거:
 * - memory_query: 로컬 memory sqlite 조회. 쓰기 없음
 * - trajectory_query: 로컬 궤적 로그 조회. 쓰기 없음
 * - skill_list: 고정 인자로 스킬 목록만 출력. 사용자 인자 미사용
 * - computer_use_screen_size: 화면 크기 조회. 입력 주입 없음
 *
 * 제외 (예: computer_use_*, sandbox_exec, channel_send, tts_speak_discord, browser_*, video_*, tts_synth):
 * 입력 주입, 호스트 셸, 외부 전송, 임의 URL 요청 (정보 유출 통로), 임의 파일 읽기 또는 쓰기, 비용 발생.
 * 목록에 없는 이름은 모두 차단 (알 수 없는 이름 포함).
 */
export const MODEL_OUTPUT_ALLOWED_TOOLS: ReadonlySet<string> = new Set([
  'memory_query',
  'trajectory_query',
  'skill_list',
  'computer_use_screen_size',
]);

export interface ToolCallLike {
  tool?: unknown;
  args?: unknown;
}

export interface ToolCallPartition<T extends ToolCallLike> {
  allowed: T[];
  /** 차단된 도구 이름만. 인자 값은 담지 않는다. */
  blockedNames: string[];
}

export function isModelOutputToolAllowed(name: unknown): boolean {
  return typeof name === 'string' && MODEL_OUTPUT_ALLOWED_TOOLS.has(name);
}

export function partitionToolCalls<T extends ToolCallLike>(calls: readonly T[]): ToolCallPartition<T> {
  const allowed: T[] = [];
  const blockedNames: string[] = [];
  for (const c of calls) {
    if (isModelOutputToolAllowed(c?.tool)) allowed.push(c);
    else blockedNames.push(typeof c?.tool === 'string' ? c.tool.slice(0, 64) : '?');
  }
  return { allowed, blockedNames };
}

/** 차단 로그 한 줄. 도구 이름만 남기고 인자 값은 남기지 않는다. */
export function formatBlockedToolLog(slug: string, name: string): string {
  return `[Assistant:${slug}] 모델 출력 도구 차단 (허용 목록 밖): ${name}`;
}
