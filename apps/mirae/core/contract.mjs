// 게임 폴더와 공통 코드 사이의 약속
//
// 게임 (game.mjs 의 default)
//   name, short, home, basis   이름, 네 글자까지의 짧은 이름, 공지 목록 주소, 확정의 근거 한 줄. 모두 필수
//   tone       색. TONES 가운데 다른 게임이 안 쓴 것
//   place      화면에서의 차례. 없으면 맨 뒤에 폴더 이름순
//   read       async (get, now) => ({ items, ahead, unread }). 없으면 hand.json 에 적은 것만 그림 (그런 게임은 game.mjs 대신 game.json 으로도 됨)
//   leadName   먼저 여는 서버의 이름. ahead 를 내면 필수
//   rule       예측 규칙. recent (기본) 간격이 고를 때, shrinking 간격이 해마다 줄 때. try.mjs 가 둘을 나란히 보여 줌
//   far        며칠 앞의 예측까지 낼지. 기본 180
//   cycle      true 면 지난 버전 간격으로 다음 버전을 예측
//   partial    true 면 원본이 글 목록이라 옛 글이 밀려나는 게 정상인 게임
//   official   손과 AI 가 확정으로 적을 때 근거가 될 공식 글. { article 글 주소의 모양 (정규식), read 기계가 읽는 주소, must 그 답에 있어야 할 값, posted 올린 때의 칸 }
//              없으면 확정으로 못 적고 예측으로만
//   notices    공지 목록을 기계가 읽는 주소. AI 가 여기부터 봄
//   app        앱 장터 번호 (App Store). 게임 아이콘을 거기서 받음
//   pics       그림이 오는 폴더들. 여기로 시작하는 주소의 그림만 화면에 나감. https:// 로 시작하고 / 로 끝남
//   hold       '까닭'. 받기를 멈추고 지난 기록으로 그림
//
// 일정 한 건 (items 는 한국, ahead 는 먼저 여는 서버)
//   id         두 서버의 같은 것은 같은 번호. 이것으로 간격을 재므로 적어도 셋은 이어져야 함
//   same       번호가 서로 다를 때 같은 것끼리 잇는 말
//   kind       KINDS 가운데 하나
//   label      종류 안의 갈래. 요일과 등록 차례를 갈래마다 따로 셈
//   names      이름들. 글자 하나거나 { text, short, limited, again, temp, orig }
//                short 칸에 쓸 짧은 이름. limited 한정. again 이 true 면 복각, false 면 신규, 없으면 모름
//                img 얼굴 그림의 주소. 여럿이면 앞에서부터 있는 것
//                temp 공식 한국 이름이 아직 없음. orig 원래 이름 (hand.json 의 names 가 이것으로 찾음)
//   start, end '2027-01-05' 나 '2027-01-05T11:00+09:00'. 시각을 모르면 날짜만. 끝을 모르면 null
//   endText    끝이 날짜가 아닐 때의 글
//   note       화면에 덧붙일 말. 이름이 비었으면 이름 자리에 ('보스 미정'), 아니면 근거 자리에.
//              이름이 비었는데 먼저 연 서버의 같은 번호에 이름이 있으면 그 이름을 빌려 보이고 그렇게 적음
//   miss       이름을 못 찾았을 때 무엇의 이름인지. 알림이 감
//   guess      공식이 아닌 근거. 이것이 있으면 확정이 아니라 예측으로 나감
//   src        근거가 된 글의 주소
//   art, logo  배너 그림과 그 위에 얹을 로고의 주소. 여럿이면 앞에서부터 있는 것 (core/pics.mjs)
//
// unread: 못 읽은 줄 [{ id, text, src, net }]. 그대로 알림이 됨. net 이면 하루 지나도 그대로일 때만
import { isTime, ms, DAY } from './time.mjs';
export const KINDS = ['pickup', 'event', 'battle', 'version', 'etc'],
  TONES = ['blue', 'gray', 'yellow', 'pink', 'green', 'purple', 'teal', 'brown'];
const CODE = /^\w*_\w*$|^[A-Za-z]{2,}\d{3,}$|^\d+$/; // 표 안의 코드 이름. 숫자가 섞인 진짜 이름 (Mon3tr, 12F) 은 안 걸림
/** 게임 폴더가 낸 것의 검사. 모양이 틀리면 던지고 (그 게임은 지난 기록으로), 이상한 한 건은 빼고 적음 */
export function check(got, now) {
  const unread = [...(got.unread ?? [])];
  const pass = (list, where) => {
    const seen = new Set();
    return list
      .map((x) => {
        const names = x.names?.map((n) => (typeof n === 'string' ? { text: n } : n)),
          bad = names?.find((n) => !n.text?.trim() || CODE.test(n.text)),
          empty = names && !names.length && !x.miss && !x.note && !(x.end && ms(x.end) <= now);
        // 이름이 이상한 한 건은 이름만 비우고 알림. 날짜는 그대로
        return bad || empty
          ? { ...x, names: [], miss: x.miss ?? [where, x.id, bad?.text].filter(Boolean).join(' ') }
          : { ...x, names };
      })
      .filter((x) => {
        const at = `${where} ${x.id}`;
        if (!x.id || !KINDS.includes(x.kind) || !x.names) throw new Error(`모양이 틀림: ${at}`);
        if (seen.has(x.id)) throw new Error(`id 가 겹침: ${at}`);
        seen.add(x.id);
        if (!isTime(x.start) || (x.end && !isTime(x.end))) throw new Error(`시간대 없는 시각: ${at} ${x.start} ${x.end}`);
        for (const u of [x.art, x.logo, ...x.names.map((n) => n.img)].flat())
          if (u && !u.startsWith('https://')) throw new Error(`그림 주소가 https 가 아님: ${at} ${u}`);
        if (x.src && !x.src.startsWith('https://')) throw new Error(`주소가 https 가 아님: ${at} ${x.src}`);
        const odd = !x.end
          ? null
          : ms(x.end) < ms(x.start)
            ? '끝이 시작보다 앞'
            : ms(x.end) - ms(x.start) > 120 * DAY
              ? '120일 넘게 이어짐'
              : null;
        // 오래된 줄의 오타는 조용히 뺌
        if (odd && Math.max(ms(x.start), ms(x.end)) > now - 30 * DAY)
          unread.push({ id: x.id, text: `${at} ${x.names[0]?.text ?? ''}: ${odd} (${x.start} ~ ${x.end})`, src: x.src });
        return !odd;
      });
  };
  return { items: pass(got.items, '한국'), ahead: pass(got.ahead ?? [], '먼저 여는 서버'), unread };
}
