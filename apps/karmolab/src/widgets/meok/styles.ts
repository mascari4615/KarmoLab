/**
 * 먹의 생김새. 한 벌뿐이라 문서에 한 번만.
 *
 * 왜 갈랐나: `meok.ts` 1,700 줄 중 100 줄이 CSS 문자열. 배선을 읽을 때마다 지나쳐야 하는
 * 덩이였고, 여기 옮겨도 부르는 쪽은 한 줄.
 */
export function injectStyles(): void {
  if (document.getElementById('meok-style')) return;
  const style = document.createElement('style');
  style.id = 'meok-style';
  style.textContent = [
    /* 높이는 **부모가 준 자리**로만. `height:100%` 금지. 부모 높이가 확정이 아닌 자리에서 auto 로
       떨어지고, 자식이 부모를 다시 정하는 순환에 화면이 굳는다 (2026-08-29 실측: 탭 두 개 응답 상실).
       옛 값 min(78vh,820px) 은 1440p 에서 상한에 걸려 화면 절반만 씀. 안 늘어나는 자리는 min-height 가 받음. */
    '.meok{--meok-gap:8px;display:flex;flex-direction:column;flex:1 1 auto;min-height:min(62vh,420px);color:var(--text-primary);overflow:hidden;font-size:var(--font-size-2xs)}',
    '.meok-host{display:flex;flex-direction:column;flex:1;min-height:0}',
    /* 먹 탭에서만 도는 사슬. 셸에서 그림판까지 세로를 흘려 보낸다. 클래스는 탭을 떠날 때 뗀다. */
    '.tool-page.meok-page{display:flex;flex-direction:column;flex:1 1 auto;min-height:0;max-width:none}',
    '.meok-page .tab-panel.active{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}',
    '.meok-page .pf-body{flex:1 1 auto;min-height:0;align-items:stretch}',
    '.meok-page .pf-right{display:flex;flex-direction:column;min-height:0}',
    '.meok-page .pf-mount{display:flex;flex-direction:column;flex:1 1 auto;min-height:0}',
    /* 묶음 머리말은 그림 그리는 동안 자리만 먹는다 (실측 109px). 도구 사이를 오가는 `pf-head` 는 남긴다. */
    '.meok-page > .tool-page-hero{display:none}',
    /* 데스크톱 앱에서만. 상세 장의 머리(길 28px, 번호 제목 129px)와 아래 상세 글(1568px)을 걷고
       그림판이 창 높이를 다 쓴다. 위 여백 40px 는 상단 막대 자리라 둔다. 상세 글 때문에 칸이 세로로 굴렀다 (2026-09-25 실측 1600x900, 굴림 2437/900).
       웹은 tools.css 의 상세 장 규칙(76vh, 아래 글)을 그대로 둔다. 선택자가 길어진 것은 그 규칙보다 세야 해서 */
    'body.tool-detail .main-content:has(.tool-page.layout-full.meok-app.active) > :is(.tool-crumb,.tool-page-hero,.tool-seo){display:none}',
    'body.tool-detail .main-content:has(.tool-page.layout-full.meok-app.active){overflow:hidden}',
    'body.tool-detail .content-body:has(.tool-page.layout-full.meok-app.active){flex:1 1 auto;min-height:0}',
    'body.tool-detail .tool-page.layout-full.meok-app.active{height:auto;min-height:0;flex:1 1 auto}',
    '.meok-app .meok{border:0;border-radius:0}',
    /* 사진 놓는 자리도 접는다 (실측 106px). 먹에는 열기와 붙이기 버튼이 자기 머리줄에 있다. */
    '.meok-page .pf-drop{display:none}',
    '.meok:fullscreen{width:100vw;height:100vh;min-height:0;border:0;border-radius:0}',
    '.meok *{box-sizing:border-box}',
    '.meok button{border:0;background:var(--k-faint);color:var(--text-primary);min-height:32px;padding:0 10px;cursor:pointer;font:600 13px/1.2 var(--font-sans)}',
    '.meok button:hover{background:var(--k-faint-hi)}',
    '.meok button:disabled{opacity:.4;cursor:default}',
    '.meok button.active{color:var(--sel-ink);background:var(--ke-on);box-shadow:var(--ke-on-line)}',
    '.meok-bar{display:flex;align-items:center;gap:10px;min-height:56px;padding:0 16px;background:var(--k-glass);position:relative;z-index:20}',
    '.meok-logo{display:grid;place-items:center;width:30px;height:30px;border-radius:50%;background:var(--text-primary);color:var(--k-n0);font-size:var(--font-size-xs);font-weight:700;flex:0 0 auto}',
    '.meok-name{margin-left:auto;flex:0 1 180px;min-width:90px}',
    '.meok-status{color:var(--text-tertiary);font-size:var(--font-size-3xs);min-width:48px}',
    /* 윗메뉴. 제목은 테두리 없는 글자, 펼친 목록은 제목 아래 띄움 */
    '.meok-menubar{display:flex;align-items:center;gap:2px}',
    '.meok-menu{position:relative}',
    '.meok .meok-menu-title{background:none;padding:0 12px;min-height:40px;font-size:var(--font-size-xs);color:var(--k-sub)}',
    '.meok .meok-menu-title:hover,.meok .meok-menu-title[aria-expanded="true"]{background:var(--k-faint);color:var(--text-primary)}',
    '.meok-menu-list{position:absolute;left:0;top:calc(100% + 8px);min-width:236px;padding:6px 0;display:flex;flex-direction:column;background:var(--ke-pop);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);box-shadow:var(--shadow-float);z-index:30}',
    '.meok-menu-list[hidden]{display:none}',
    '.meok .meok-menu-item{display:flex;align-items:center;justify-content:space-between;gap:18px;width:100%;min-height:36px;padding:0 16px;background:none;text-align:left;font-size:var(--font-size-xs)}',
    '.meok .meok-menu-item:hover:not(:disabled),.meok .meok-menu-item:focus-visible{background:var(--k-faint-hi);outline:none}',
    '.meok .meok-menu-item:disabled{opacity:.4;cursor:default}',
    '.meok-menu-item kbd{font-family:inherit;font-size:var(--font-size-3xs);color:var(--text-tertiary)}',
    '.meok-menu-sep{border:0;height:0;margin:5px 0}',
    '.meok-menu-head{padding:6px 16px 2px;font-size:var(--font-size-3xs);color:var(--text-tertiary)}',
    /* C2 배치 (memo change.meok-app). 도구 | 왼쪽 칸 | 경계 | 굵기 막대 | 캔버스 | 경계 | 오른쪽 칸. 아래 경계와 타임라인은 굵기 막대부터 캔버스까지 */
    '.meok-body{flex:1;display:grid;grid-template-columns:80px var(--meok-dl,0px) 4px 40px minmax(0,1fr) 4px var(--meok-dr,272px);grid-template-rows:minmax(0,1fr) 4px var(--meok-tb,150px);min-height:0}',
    '.meok-tools{grid-column:1;grid-row:1/4}',
    '.meok-dock[data-dock="left"]{grid-column:2;grid-row:1/4}',
    '.meok-split[data-split="left"]{grid-column:3;grid-row:1/4}',
    '.meok-body:not(.meok-has-left) .meok-split[data-split="left"]{display:none}',
    '.meok-body:not(.meok-has-left) .meok-dock[data-dock="left"]{border:0}',
    '.meok-sizebar{grid-column:4;grid-row:1;display:flex;flex-direction:column;align-items:center;gap:8px;padding:12px 0;color:var(--k-sub);font-size:var(--font-size-3xs)}',
    '.meok-sizebar b{font-weight:700;color:var(--text-primary)}',
    ':is(#ke, .ke-look) .meok-sizebar input{flex:1;min-height:0;height:auto;writing-mode:vertical-lr;direction:rtl;width:24px;margin:0;background:linear-gradient(var(--k-faint-hi),var(--k-faint-hi)) 50% 0/8px 100% no-repeat}',
    ':is(#ke, .ke-look) .meok-sizebar input::-webkit-slider-runnable-track{width:24px;height:auto}',
    ':is(#ke, .ke-look) .meok-sizebar input::-webkit-slider-thumb{width:24px;height:6px}',
    ':is(#ke, .ke-look) .meok-sizebar input::-moz-range-thumb{width:24px;height:6px}',
    '.meok-stage{grid-column:5;grid-row:1;position:relative}',
    '.meok-zoombar{position:absolute;right:16px;bottom:16px;display:flex;align-items:center;gap:10px;padding:0 0 0 14px;background:var(--k-glass);-webkit-backdrop-filter:blur(18px);backdrop-filter:blur(18px);color:var(--text-primary);font-size:var(--font-size-xs);font-weight:650}',
    '.meok-split[data-split="right"]{grid-column:6;grid-row:1/4}',
    '.meok-dock[data-dock="right"]{grid-column:7;grid-row:1/4}',
    '.meok-split-h{grid-column:4/6;grid-row:2}',
    '.meok-timeline{grid-column:4/6;grid-row:3;display:grid;grid-template-columns:minmax(180px,34%) minmax(0,1fr);gap:0 8px;min-height:0;background:var(--k-glass)}',
    '.meok-split{background:var(--k-glass);cursor:col-resize;touch-action:none}',
    '.meok-split-h{cursor:row-resize}',
    '.meok-split:hover,.meok-split:focus-visible{background:var(--k-line);outline:none}',
    /* 도킹 칸과 패널. 패널 머리를 끌어 칸 사이로 옮김 (dock.ts) */
    '.meok-dock{display:flex;flex-direction:column;min-width:0;min-height:0;overflow-y:auto;background:var(--k-glass)}',
    '.meok-docking .meok-dock{outline:3px solid var(--k-faint-hi);outline-offset:-3px}',
    
    '.meok-panel>summary{display:flex;align-items:center;gap:6px;min-height:44px;padding:0 18px;cursor:grab;user-select:none;font-size:var(--font-size-xs);font-weight:700;color:var(--text-primary)}',
    '.meok-panel>summary:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}',
    '.meok-panel>summary::-webkit-details-marker{display:none}',
    '.meok-panel>summary::after{content:"";margin-left:auto;width:7px;height:7px;border-right:2px solid currentColor;border-bottom:2px solid currentColor;transform:rotate(-45deg);opacity:.7}',
    '.meok-panel[open]>summary::after{transform:rotate(45deg) translate(-2px,-2px)}',
    '.meok-panel>:not(summary){padding:0 18px 12px}',
    '.meok-panel-body{display:flex;flex-direction:column;gap:8px}',
    '.meok-panel-body>label{display:flex;align-items:center;gap:6px;color:var(--text-secondary);font-weight:600}',
    '.meok-panel-body>label input[type=range]{flex:1;min-width:0}',
    '.meok-panel-body>label b{min-width:30px;text-align:right;color:var(--text-primary);font-weight:700}',
    ':is(#ke, .ke-look) .meok-panel input[type=color]{width:100%;height:48px}',
    '.meok-panel-moving{opacity:.45}',
    '.meok-drop-mark{height:3px;margin:0 6px;border-radius:var(--radius-sm);background:var(--k-line)}',
    '.meok-fix label{display:flex;align-items:center;gap:6px;margin:4px 0;color:var(--text-secondary);font-weight:600}',
    '.meok-fix>:not(summary),.meok-emote>:not(summary){margin-left:18px;margin-right:18px;padding-left:0;padding-right:0}',
    '.meok-tools{display:flex;flex-direction:column;padding:8px 0;background:var(--k-glass);overflow:auto}',
    '.meok-tools button{display:flex;flex:none;flex-direction:column;align-items:center;justify-content:center;gap:5px;min-height:62px;padding:0 2px;background:none;color:var(--k-sub)}',
    '.meok-tools button:hover{background:var(--k-faint);color:var(--text-primary)}',
    '.meok-tools button.active{background:linear-gradient(90deg,transparent -40%,var(--k-core-hi));box-shadow:inset calc(var(--k-mark) * -1) 0 0 var(--k-line);color:var(--text-primary)}',
    '.meok-tools small{font-size:var(--font-size-3xs);color:inherit;white-space:nowrap}',
    '.meok-tools svg{width:22px;height:22px}',
    '.meok-palette{display:grid;grid-template-columns:repeat(8,1fr);gap:3px}',
    '.meok .meok-swatch{aspect-ratio:1;min-height:0;padding:0}',
    /* 누를 곳은 24x24 이상 (WCAG 2.2 2.5.8). 높이가 23px 이었다 */
    '.meok-mini{padding:0 12px!important;white-space:normal}',
    '.meok-presets{display:grid;grid-template-columns:1fr 1fr;gap:3px}',
    '.meok-presets button{font-size:var(--font-size-4xs);padding:0 8px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.meok-stage{display:flex;flex-direction:column;min-width:0;min-height:0}',
    '.meok-canvas{flex:1;min-height:0;position:relative;overflow:hidden;background:var(--ke-under)}',
    '.meok-canvas canvas{position:absolute;inset:0;touch-action:none}',
    '.meok-tl-bar{display:flex;align-items:center;gap:10px;min-height:46px;padding:0 12px}','.meok-tl-bar .meok-onion{margin-right:auto}','.meok-tl-layers{display:flex;flex-direction:column;min-height:0}','.meok-tl-frames{display:flex;flex-direction:column;min-height:0;min-width:0}','.meok-layer-head{display:flex;align-items:center;gap:6px;min-height:46px;padding:0 6px 0 14px}','.meok-layer-head b{flex:1;font-size:var(--font-size-xs);color:var(--text-primary)}','.meok-layer-list{flex:1;min-height:0;overflow:auto;padding:0 6px 8px 10px}','.meok-frames{flex:1;display:flex;gap:8px;overflow:auto;padding:0 12px 8px;align-items:flex-start}','.meok-tl-bar label{display:flex;align-items:center;gap:4px;color:var(--text-secondary);font-weight:600}',
    '.meok-timeline input[type=number]{width:60px!important;min-height:32px!important}',
    '.meok .meok-frame{padding:5px 5px 6px;display:flex;flex-direction:column;align-items:center;gap:3px}',
    '.meok-frame canvas{width:46px;height:46px;image-rendering:pixelated;background:var(--ke-paper);border-radius:var(--radius-sm)}',
    '.meok-frame small{font-size:var(--font-size-4xs);color:var(--text-tertiary)}',
    '.meok-layer-props{display:flex;flex-direction:column;gap:8px;padding:0}',
    '.meok-layer-props label{display:flex;align-items:center;gap:6px;color:var(--text-secondary);font-weight:600}',
    '.meok-layer-props input[type=range]{flex:1}',
    ':is(#ke, .ke-look) .meok-layer-props select{flex:1;min-height:34px}',
    '.meok-fix label{display:flex;align-items:center;gap:6px;margin:4px 0;color:var(--text-secondary);font-weight:600}',
    '.meok-fix>label{margin:6px 18px;padding:0!important}',
    '.meok-fix label input{flex:1;min-width:0}',
    '.meok-fix-row{--ic:17px;display:flex;gap:6px;margin:6px 0;flex-wrap:wrap}',
    '.meok-fix-row button{flex:1 1 0;min-width:0;padding:0 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.meok-fix-row button[disabled]{opacity:.35;cursor:default}',
    '.meok-filters{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}',
    /* 이모트 판. 미리보기는 올라갈 크기 그대로. 키우거나 줄이면 보는 뜻이 없음.
       `meok-fix` 를 같이 걸지 마라. 실브라우저 검사가 `.meok-fix summary` 하나를 집는데
       둘이 되면 그 자리에서 죽는다 (2026-08-29 실측). 생김새만 여기서 따로 맞춘다. */
    '.meok-emote-picks{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:4px 0 10px}',
    '.meok-emote-picks button{font-size:var(--font-size-4xs);padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '.meok-emote-shots{display:flex;align-items:flex-end;gap:10px;flex-wrap:wrap;padding:10px;background:var(--well);min-height:40px}',
    '.meok-emote-shot{display:flex;flex-direction:column;align-items:center;gap:2px}',
    '.meok-emote-shot canvas{background:var(--ke-paper);border-radius:var(--radius-sm);image-rendering:auto}',
    '.meok-emote-shot small{font-size:var(--font-size-4xs);color:var(--text-tertiary)}',
    '.meok-filters button{padding:0 6px}',
    '.meok-layer{display:flex;align-items:center;gap:8px;padding:6px 8px;color:var(--k-sub);cursor:pointer}',
    '.meok-layer:hover{background:var(--k-faint)}',
    '.meok-layer.active{color:var(--text-primary);background:linear-gradient(90deg,var(--k-core-hi),var(--k-core));box-shadow:inset var(--k-mark) 0 0 var(--k-line)}',
    '.meok-layer canvas{width:34px;height:34px;background:var(--ke-paper);border-radius:var(--radius-sm);image-rendering:pixelated}',
    '.meok-layer-name{flex:1;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.meok-maskmark{color:var(--accent);font-weight:400}',
    '.meok .meok-eye,.meok .meok-lock{--ic:17px;padding:0;background:none;color:inherit;min-width:28px;min-height:28px}',
    '.meok .meok-eye:not(.is-on),.meok .meok-lock:not(.is-on){opacity:.5}',
    '[data-adjust=brightness]{--g:linear-gradient(90deg,#0d0e11,#f8f5ec)}[data-adjust=contrast]{--g:linear-gradient(90deg,#97a0a6 20%,#0d0e11 50%,#f8f5ec 50.5%)}',
    '[data-adjust=saturation]{--g:linear-gradient(90deg,#97a0a6,#e29a5e,#c66561)}[data-adjust=hue]{--g:linear-gradient(90deg,#0398a1,#458ace,#8378cd,#c66561,#e29a5e,#329c69,#0398a1)}',
    /* 밟았을 때 그림이 달라져야 한다 (2.4.11). 이 셋은 표시가 없었다 */
    '.meok-menu-title:focus-visible,.meok-tools button:focus,.meok-timeline button:focus,.meok-tools button:focus-visible,.meok-timeline button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}',
    '@media(max-width:860px){.meok-body{grid-template-columns:72px 0 0 36px minmax(0,1fr) 0 0;grid-template-rows:minmax(0,1fr) 0 auto auto}.meok-dock{grid-column:1/-1!important;grid-row:4!important;max-height:40vh}.meok-split{display:none}.meok-timeline{grid-column:1/-1}.meok{height:auto}}'
  ].join('');
  document.head.append(style);
}
