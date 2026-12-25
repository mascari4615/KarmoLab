/**
 * 말 속에서 마법 이야기를 알아듣는 규칙. 두뇌에 안 물음.
 *
 * 물으면 그만큼 늦고, 손을 부르라는 표도 두뇌가 거의 안 썼음 (43회차 실측 0회).
 * 틀리는 쪽은 **못 알아듣는 쪽**으로. 마법이 나오는 게임을 만드는 사람 곁이라 "마법 시스템 만들어야 돼" 같은 말이 잦고,
 * 못 알아들은 말은 두뇌가 그냥 받아 주면 되지만 잘못 알아들으면 엉뚱한 것이 화면에 뜸
 */
export type Heard =
  | { kind: 'wish'; wish: string }
  /** 뭘 걸지는 안 정한 부탁 */
  | { kind: 'any' }
  /** 전에 건 것을 다시. of 가 없으면 마지막 것 */
  | { kind: 'again'; of: string | null }
  /** 방금 건 것을 고침 */
  | { kind: 'change'; how: string }
  | { kind: 'stop' };

export interface HearOptions {
  /** 부르는 이름. 말머리에 붙으면 떼고 봄 */
  name?: string;
  /** 방금 걸었거나 방금 끝났거나 짓는 중인가. 그러면 "더 크게", "다시" 만으로도 알아들음 */
  recent?: boolean;
  /** 화면에 걸려 있나. 건 지 오래됐어도 "그만" 은 알아들음 */
  live?: boolean;
}

const TAIL = '[\\s.!~?…ㅋㅎ]*$';
/** 부탁이 끝나는 자리. 뒤에 말이 더 붙으면 ("만들어 달라 했어", "만들어 주면 된대") 남의 얘기일 때가 많음 */
const STOP = '(?=\\s*(?:[.!~?…,ㅋㅎ]|$))';
const PLEASE = `(?:줘라?|줘요|주라|줄래요?|주세요|봐라?|봐요|줄\\s*수\\s*(?:있어|있나|있니|있냐|있을까)요?|주면\\s*(?:좋겠\\S*|안\\s*(?:돼|될까)\\S*|고맙\\S*)|줬으면\\s*(?:좋겠\\S*|해)|달라고)${STOP}`;
/** 부탁하는 말끝. "만들어야 돼", "걸어 놨어" 는 부탁이 아님. "써", "만들어" 로만 끝나면 설명일 때가 많아 안 받음 */
const ASK = `(?:(?:걸어|써|부려|만들어|지어|보여|펼쳐|외워|시전해|해)\\s*${PLEASE}|(?:걸어|부려|보여|펼쳐|외워|시전해)(?:라|보자)?${TAIL}|걸자${TAIL})`;
/** 마법과 부탁 사이에 끼는 말 */
const LINK = '(?:을|를|좀|도|이나|하나|한번|한\\s*번|\\s)*';
/** 마법을 꾸미지만 소원은 아닌 말. "제일 좋아하는 마법" */
const ABOUT = /(좋아하는|싫어하는|아는|모르는|배우는|쓰는|나오는|있는|없는|필요한|가능한|유명한|이런|그런|저런|어떤|무슨|같은)$/;
/** 누구 얘기인지로 시작하면 부탁이 아니라 이야기 */
const STORY = /^(?:내가|네가|니가|제가|제일|가장|우리|요즘|어제|오늘|아까|프리렌)(?:은|는|이|가)?\s/;
/** 꾸미는 말이 아니라 주어로 끝남. "주인공은 마법", "팀장님이 마법", "내일까지 마법" */
const SUBJECT = /(?:까지|부터|에서|한테|님[이은]|(?:^|\s)(?:오늘|내일|요즘|나|난|넌|얘|쟤|애|주인공|게임|캐릭터|몬스터|보스|적|직업|스킬)(?:은|는|이|가|도|에)?|(?:은|는|이|가)\s+(?:다|전부|모두|원래))$/;
/** 게임 만드는 얘기. 이런 말이 섞이면 "걸어 줘" 라고 똑똑히 말한 것만 받음 */
const WORK = /(게임|스킬|데미지|대미지|쿨타임|넉백|버그|시스템|이펙트|밸런스|구현|코드|유니티|프리팹|애니메이션|캐릭터|몬스터|인벤|아이템|기획|버튼|\bUI\b|\bVFX\b)/i;
const NOTHING = /^(아무|아무거나|아무런|뭐든|뭔가|재밌는|재미있는|웃긴|귀여운|신기한|예쁜|멋진|새|새로운|네|너의|니|하나|한|그냥|이제|그럼|빨리|오늘의?|진짜)?$/;

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

function strip(text: string, name: string | undefined): string {
  let said = tidy(text);
  if (name !== undefined && name !== '') {
    const call = new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:아|야|이)?[\\s,.!~…]+`);
    said = said.replace(call, '');
  }
  return tidy(said.replace(/^(?:저기|있잖아|그럼|자|이제|혹시)[\s,.!~…]+/, ''));
}

function asWish(raw: string): Heard {
  const wish = tidy(raw.replace(/[\s.!~?…,]+$/, ''));
  if (NOTHING.test(tidy(wish.replace(/마법$/, '')))) return { kind: 'any' };
  return { kind: 'wish', wish: wish.slice(0, 200) };
}

const HOW = '(?:크게|작게|많이|적게|빠르게|빨리|느리게|천천히|오래|길게|짧게|밝게|어둡게|진하게|연하게|높이|높게|낮게|세게|약하게|굵게|얇게|둥글게|부드럽게|화려하게|예쁘게|귀엽게|웃기게|이상하게)';
const DO = `(?:(?:나오게|보이게|내리게|오게|날게|떨어지게|움직이게|돌아다니게)\\s*)?(?:해|만들어)`;
/** 마법이 아니라 얘나 컴퓨터를 두고 하는 말 */
const NOT_SPELL = /^(?:조금|좀)?\s*(?:네\s*|니\s*)?(목소리|소리|볼륨|음량|말투|말|대답|답|글씨|글자|폰트|창|화면|음악|노래|영상|알림|마우스|커서|밝기)(?:을|를|은|는|이|가|도|만|좀)?\s/;

/**
 * 방금 건 것을 고쳐 달라는 말. **부탁하는 말끝이 있거나, 말 전체가 "더 크게" 뿐일 때만.**
 * 고치면 지어 둔 것이 바뀌므로, "조금 더 하다 잘게", "더 해야 돼" 를 부탁으로 들으면 안 됨
 */
function readChange(said: string): Heard | null {
  if (said.length > 40 || NOT_SPELL.test(said)) return null;
  const how =
    new RegExp(`^(?:조금|좀|약간|훨씬)?\\s*(?:더|덜)\\s*${HOW}${TAIL}`).test(said) ||
    new RegExp(`^(?:\\S+\\s+){0,2}?(?:조금|좀|약간|훨씬)?\\s*(?:더|덜)\\s*${HOW}\\s*${DO}\\s*${PLEASE}`).test(said) ||
    new RegExp(`^(?:\\S+\\s+){0,2}?${HOW}\\s*${DO}\\s*${PLEASE}`).test(said) ||
    new RegExp(`(?:색|색깔|크기|속도|개수|숫자|모양)(?:을|를|은|는|도|만|으로|로)?\\s*(?:\\S+\\s+){0,2}?(?:바꿔|해|키워|줄여|늘려|높여|낮춰)\\s*${PLEASE}`).test(said) ||
    new RegExp(`^\\S+(?:\\s\\S+)?\\s*(?:말고|대신)\\s+\\S+(?:\\s\\S+)?(?:로|으로)\\s*(?:해|바꿔)\\s*${PLEASE}`).test(said);
  return how ? { kind: 'change', how: said } : null;
}

const CLEAR = '(?:그만(?:해|하자)?|멈춰|꺼|끄자|치워|거둬|풀어|취소해?|없애|지워)';

export function hearMagic(text: string, options: HearOptions = {}): Heard | null {
  const said = strip(text, options.name);
  if (said === '' || said.length > 220) return null;

  if (!said.includes('마법')) {
    if (options.recent !== true && options.live !== true) return null;
    if (new RegExp(`^(?:이제\\s*)?(?:그만|멈춰|치워|거둬|꺼)\\s*(?:줘|봐)?${TAIL}`).test(said)) return { kind: 'stop' };
    if (options.recent !== true) return null;
    if (new RegExp(`^(?:다시|또|한\\s*번\\s*더)\\s*(?:걸어|해|보여)?\\s*(?:줘|봐)?${TAIL}`).test(said)) return { kind: 'again', of: null };
    return readChange(said);
  }

  // 지금 말고 나중에 해 달라는 말
  if (/^(?:이따|나중에|다음에|좀\s*(?:있다|이따)|조금\s*(?:있다|이따))/.test(said)) return null;

  // 게임 만드는 얘기에 섞인 마법은 "걸어 줘" 만
  const work = WORK.test(said);
  if (work && !new RegExp(`마법${LINK}(?:걸어|부려|시전해)\\s*${PLEASE}`).test(said)) return null;

  const colon = /^마법\s*[:：]\s*(.{2,})$/.exec(said);
  if (colon?.[1] !== undefined) return asWish(colon[1]);

  if (new RegExp(`마법(?:은|을|좀|도|들|\\s)*(?:다|전부|이제|좀|\\s)*${CLEAR}\\s*(?:줘라?|봐|주라|줄래|주세요|도\\s*돼)?${TAIL}`).test(said) && said.length < 32) return { kind: 'stop' };

  const again = new RegExp(`^(.*?)\\s*마법${LINK}(?:다시|또|한\\s*번\\s*더)\\s*(?:${ASK})?${TAIL}`).exec(said);
  if (again !== null) {
    const of = tidy((again[1] ?? '').replace(/^(?:아까|방금|지난번|저번|어제)(?:의|에)?\s*/, '').replace(/^(?:그|저|건|걸어\s*준|본)\s*/, ''));
    return { kind: 'again', of: of === '' ? null : of };
  }
  const change =
    new RegExp(`마법(?:을|좀|\\s)*(?:고쳐|바꿔|수정해)\\s*${PLEASE}`).test(said) ||
    new RegExp(`마법(?:을|은|이|\\s)+(?:조금|좀|\\s)*(?:더|덜)\\s*${HOW}\\s*(?:${DO}\\s*${PLEASE}|${TAIL})`).test(said);
  if (change) return { kind: 'change', how: said };

  const by = /^마법(?:으로|(?:을|좀|\s)*(?:걸어서|써서|부려서))\s+(.{2,}(?:줘라?|주라|줄래|주세요|봐라?))[\s.!~?…ㅋㅎ]*$/.exec(said);
  if (by?.[1] !== undefined) return asWish(by[1]);

  const asked = new RegExp(`^(.*?)\\s*마법${LINK}${ASK}`).exec(said);
  if (asked !== null) return SUBJECT.test(asked[1] ?? '') ? null : asWish(`${asked[1] ?? ''} 마법`);

  // 부탁하는 말끝 없이 "…하는 마법" 만 툭 던진 것. 지난 일 ("제일 오래 걸린 마법") 은 아님
  const bare = new RegExp(`^(.+(?:는|올|갈|질|날|릴))\\s*마법(?:\\s*좀|\\s*하나)?${TAIL}`).exec(said);
  if (bare?.[1] !== undefined && !said.includes('?') && !ABOUT.test(bare[1]) && !STORY.test(said) && !SUBJECT.test(bare[1])) return asWish(`${bare[1]} 마법`);
  return null;
}

/** 같은 소원인지 보는 열쇠. 띄어쓰기와 조사만 다른 말은 같은 소원 */
export function wishKey(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/마법/g, ' ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .map((w) => (w.length > 1 ? w.replace(/(?:을|를|이|가|은|는|들이|들)$/, '') : w))
    .join('');
}
