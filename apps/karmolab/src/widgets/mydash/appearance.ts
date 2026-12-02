import { dashRegistry, esc, type DashPanelCtx } from './kit';
import { MOTION_EFFECTS, MOTION_LEVELS, clearEffectOverrides, motionFollowsOs, motionLevel, motionOffIds, onMotionChange, setEffectOn, setMotionLevel } from './motion';
import { LOBBY_BACKGROUNDS, LOBBY_CHARACTERS, LOBBY_RANDOM, lobbyLook, paintOutfit, saveLobbyLook, setLobbyRepo } from './lobby-look';

/** 움직임 구역. 단계 셋과 연출별 켜고 끄기. MOTION_EFFECTS 에 새 항목이 등록되면 목록에 자동 반영 */
function paintMotion(box: HTMLElement): void {
  const level = motionLevel();
  const off = new Set(motionOffIds());
  const hint = MOTION_LEVELS.find(item => item.id === level)?.hint || '';
  const groups = [...new Set(MOTION_EFFECTS.map(item => item.group))];
  const active = document.activeElement instanceof HTMLElement && box.contains(document.activeElement)
    ? (document.activeElement.dataset.motionLevel ? `[data-motion-level="${document.activeElement.dataset.motionLevel}"]` : document.activeElement.dataset.fx ? `[data-fx="${document.activeElement.dataset.fx}"]` : '')
    : '';
  box.dataset.level = level;
  box.innerHTML = `<div class="mydl-motion-levels" role="group" aria-label="움직임 단계">${MOTION_LEVELS.map(item => `<button type="button" data-motion-level="${item.id}" aria-pressed="${item.id === level}">${item.label}</button>`).join('')}</div>`
    + `<p class="mydl-motion-note">${esc(hint)}${motionFollowsOs() ? ' (고른 적이 없어 기기의 움직임 줄이기 설정을 따르는 중)' : ''}</p>`
    + `<div class="mydl-motion-effects">${groups.map(group => `<fieldset><legend>${esc(group)}</legend>${MOTION_EFFECTS.filter(item => item.group === group).map(item => {
      const rests = level === 'reduced' && item.min === 'full';
      return `<label class="mydl-fx"><input type="checkbox" data-fx="${item.id}"${off.has(item.id) ? '' : ' checked'}><span>${esc(item.label)}</span>${rests ? '<small>줄임 단계에서는 쉼</small>' : ''}</label>`;
    }).join('')}</fieldset>`).join('')}</div>`
    + (off.size ? '<button type="button" class="mydl-motion-reset">끈 연출 모두 다시 켜기</button>' : '');
  if (active) box.querySelector<HTMLElement>(active)?.focus();
}

function renderAppearance(ctx: DashPanelCtx): void {
  ctx.root.classList.add('mydl');
  setLobbyRepo(ctx.repo);
  ctx.root.innerHTML = `<div class="mydl-layout"><div class="mydl-preview" aria-label="로비 미리보기"><img class="mydl-backdrop" src="${LOBBY_BACKGROUNDS[1].image}" alt=""><img class="mydl-character" alt=""><span class="mydl-caption"></span></div><div class="mydl-options"><h3>캐릭터</h3><div class="mydl-characters" role="group" aria-label="캐릭터"></div><h3>의상</h3><div class="mydl-outfits" role="group" aria-label="의상"></div><h3>배경</h3><div class="mydl-backgrounds" role="group" aria-label="배경"></div><h3>움직임</h3><div class="mydl-motion"></div><p class="mydl-status" role="status" aria-live="polite"></p><button type="button" class="mydl-home">홈에서 보기</button></div></div>`;
  const status = ctx.root.querySelector<HTMLElement>('.mydl-status')!;
  let selectedCharacter = 'yon';
  function paint(): void {
    let look;
    try { look = lobbyLook(); }
    catch { status.textContent = '선택을 읽지 못했어요. 브라우저 저장소 설정을 확인해 주세요.'; return; }
    const currentCharacter = LOBBY_CHARACTERS.find(character => character.outfits.some(outfit => outfit.id === look.outfit));
    if (currentCharacter) selectedCharacter = currentCharacter.id;
    const character = LOBBY_CHARACTERS.find(item => item.id === selectedCharacter) || LOBBY_CHARACTERS[0];
    const random = look.outfit === LOBBY_RANDOM;
    const outfit = LOBBY_CHARACTERS.flatMap(item => item.outfits).find(item => item.id === look.outfit) || (random ? character.outfits[0] : undefined);
    const auto = document.documentElement.dataset.theme === 'dark' ? 'dusk' : 'village';
    const background = LOBBY_BACKGROUNDS.find(item => item.id === (look.background === 'auto' ? auto : look.background)) || LOBBY_BACKGROUNDS[1];
    ctx.root.querySelector<HTMLImageElement>('.mydl-backdrop')!.src = background.image;
    const preview = ctx.root.querySelector<HTMLImageElement>('.mydl-character')!;
    preview.hidden = look.outfit === 'none';
    if (outfit) { if (preview.dataset.want !== outfit.id) paintOutfit(preview, outfit); preview.alt = `${(currentCharacter || character).name} ${outfit.name}`; }
    ctx.root.querySelector<HTMLElement>('.mydl-caption')!.textContent = random ? '랜덤. 홈을 열 때마다 바뀜' : outfit && look.outfit !== 'none' ? `${currentCharacter?.name} / ${outfit.name}` : '캐릭터 숨김';
    ctx.root.querySelector<HTMLElement>('.mydl-characters')!.innerHTML = LOBBY_CHARACTERS.map(item => `<button type="button" data-character="${item.id}" aria-pressed="${item.id === currentCharacter?.id}"><img alt="" loading="lazy"><span>${esc(item.name)}</span></button>`).join('') + `<button type="button" data-outfit="${LOBBY_RANDOM}" aria-pressed="${random}">랜덤</button><button type="button" data-outfit="none" aria-pressed="${look.outfit === 'none'}">숨김</button>`;
    ctx.root.querySelectorAll<HTMLImageElement>('.mydl-characters [data-character] img').forEach((img, i) => paintOutfit(img, LOBBY_CHARACTERS[i].outfits[0]));
    ctx.root.querySelector<HTMLElement>('.mydl-outfits')!.innerHTML = character.outfits.map(item => `<button type="button" data-outfit="${item.id}" aria-pressed="${item.id === look.outfit}">${esc(item.name)}</button>`).join('');
    ctx.root.querySelector<HTMLElement>('.mydl-backgrounds')!.innerHTML = LOBBY_BACKGROUNDS.map(item => `<button type="button" data-background="${item.id}" aria-pressed="${item.id === look.background}"><img src="${item.id === 'auto' ? (LOBBY_BACKGROUNDS.find(bg => bg.id === auto)!.image) : item.image}" alt="" loading="lazy"><span>${esc(item.name)}</span></button>`).join('');
  }
  ctx.root.addEventListener('click', event => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button');
    if (!button) return;
    if (button.classList.contains('mydl-home')) { ctx.openItem('today'); return; }
    const character = LOBBY_CHARACTERS.find(item => item.id === button.dataset.character);
    const key = button.dataset.background ? 'background' : 'outfit';
    const value = button.dataset.background || button.dataset.outfit || character?.outfits[0].id;
    if (!value) return;
    try {
      saveLobbyLook(key, value);
      status.textContent = '선택을 저장했어요. 홈에도 바로 적용됩니다.';
      paint();
    } catch { status.textContent = '선택을 저장하지 못했어요. 이전 선택은 유지됩니다.'; }
  });
  const motionBox = ctx.root.querySelector<HTMLElement>('.mydl-motion')!;
  motionBox.addEventListener('click', event => {
    const target = event.target as Element;
    const level = target.closest<HTMLElement>('[data-motion-level]')?.dataset.motionLevel;
    if (level === 'full' || level === 'reduced' || level === 'off') setMotionLevel(level);
    else if (target.closest('.mydl-motion-reset')) clearEffectOverrides();
  });
  motionBox.addEventListener('change', event => {
    const input = event.target as HTMLInputElement;
    if (input.dataset.fx) setEffectOn(input.dataset.fx, input.checked);
  });
  const offMotion = onMotionChange(() => { if (ctx.isCurrent()) paintMotion(motionBox); });
  ctx.onDispose(offMotion);
  paintMotion(motionBox);
  const changed = (): void => { if (ctx.isCurrent()) paint(); };
  window.addEventListener('storage', changed);
  window.addEventListener('dash-lobby-change', changed);
  ctx.onDispose(() => {
    window.removeEventListener('storage', changed);
    window.removeEventListener('dash-lobby-change', changed);
  });
  paint();
}
dashRegistry().register({ id: 'appearance', title: '꾸미기', access: 'read', paths: [], render: renderAppearance });
