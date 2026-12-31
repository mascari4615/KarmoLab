/** 흥 화면 규칙. 위젯 본체에서 떼어 낸 문자열 하나 (TASK-KL-220). 동작은 없다. */
export const HEUNG_CSS = `
    .hu-root { --hu-head:172px; --hu-beat:72px; display:flex; flex-direction:column; width:100%; user-select:none;
      height:calc(100dvh - 150px); min-height:620px; overflow:hidden auto; color:var(--text-primary);
      /* 박자 줄은 눈금이라 남기되 아주 옅게 */
      --border:rgba(248,245,236,.055); --border-hover:rgba(248,245,236,.12); --hu-loop:var(--k-orange2); }
    .hu-root input,.hu-root textarea { user-select:text; }
    .hu-toolbar { display:flex; align-items:center; gap:7px 6px; padding:10px 14px; flex-wrap:wrap; flex:none;
      background:var(--k-solid); position:relative; z-index:8; }
    .hu-toolbar > * { width:auto; flex:0 0 auto; margin:0; }
    .hu-brand { display:grid; place-items:center; width:30px; height:30px; border-radius:50%; font:700 14px/1 var(--font-sans); margin-right:4px !important; color:var(--k-n0); background:var(--k-line); }
    #ktMain .hu-root .btn { --ic:16px; min-height:34px; padding:0 11px; gap:6px; border-radius:17px; font-size:13px; }
    #ktMain .hu-root .btn-tool { background:var(--k-faint); color:var(--text-primary); }
    #ktMain .hu-root .btn-tool:hover { background:var(--k-faint-hi); }
    #ktMain .hu-root .btn-tool.is-on { border-radius:0; background:var(--ke-on); box-shadow:var(--ke-on-line); }
    #ktMain .hu-root .btn-tool.is-recording { border-radius:0; color:var(--k-red2); background:var(--k-core); }
    #ktMain .hu-toolbar :is([data-act=undo],[data-act=redo],[data-act=back],[data-act=stop],[data-act=zoom-out],[data-act=zoom-in],[data-act=help]) { width:34px; padding:0; }
    #ktMain .hu-toolbar [data-act=play] { width:40px; height:40px; border-radius:50%; padding:0; --ic:18px; }
    /* 곡을 내보내는 것 하나만 크림 */
    #ktMain .hu-root :is([data-act=export-wav],[data-export-act=go]) { color:var(--k-on-line); background:var(--k-line); font-weight:700; box-shadow:0 4px 10px rgba(0,0,0,.36); }
    #ktMain .hu-root :is([data-act=export-wav],[data-export-act=go]):hover { background:#fff; }
    .hu-toolbar label { display:inline-flex; align-items:center; gap:8px; font:600 13px/1.2 var(--font-sans); color:var(--k-sub); }
    #ktMain .hu-root :is(select,input:is([type=number],[type=text],:not([type]))) { min-height:32px; font-size:13px; }
    #ktMain .hu-root select.hu-number { padding:0 26px 0 10px; background-position:right 8px center; }
    #ktMain .hu-root [data-overlap-mode] { width:84px !important; }
    #ktMain .hu-project-name { width:150px; background:transparent; font-size:15px; font-weight:700; }
    .hu-number { width:74px !important; min-width:74px; flex:none; }
    .hu-time { min-width:82px; font:700 15px var(--font-sans); font-variant-numeric:tabular-nums; text-align:center; color:var(--text-primary); }
    .hu-spacer { flex:1 1 20px !important; }
    /* 창이 낮으면 편집기가 자리를 다 차지해 트랙 칸 높이가 0 이 됨. 최소 높이를 지키고 넘치면 판이 구름 */
    .hu-work { display:grid; grid-template-columns:minmax(0, 1fr) 260px; min-height:470px; flex:1 0 0; }
    .hu-arranger { min-width:0; min-height:0; display:flex; flex-direction:column; }
    .hu-scroll { position:relative; overflow:auto; min-height:0; flex:1; background:var(--k-n0); }
    .hu-scroll { touch-action:pan-x pan-y; }
    .hu-ruler { position:sticky; top:0; z-index:7; height:30px; min-width:100%; background:var(--k-solid); }
    .hu-ruler { cursor:text; }
    .hu-loop { cursor:grab; }
    .hu-loop-grip { position:absolute; top:0; bottom:0; width:7px; left:0; cursor:ew-resize; background:var(--hu-loop); }
    .hu-loop-grip.is-end { left:auto; right:0; }
    .hu-ruler-head { position:sticky; left:0; z-index:2; width:var(--hu-head); height:30px; background:var(--k-solid); }
    .hu-mark { position:absolute; top:0; height:30px; border-left:1px solid var(--border); color:var(--text-tertiary); font:600 12px var(--font-sans); padding:6px; }
    .hu-track-row { display:grid; grid-template-columns:var(--hu-head) auto; min-height:var(--hu-row,84px); box-shadow:0 2px 0 rgba(13,14,17,.9); }
    .hu-track-head { position:relative; }
    .hu-track-resize { position:absolute; left:0; right:0; bottom:-3px; height:7px; cursor:ns-resize; z-index:6; }
    .hu-track-resize:hover { background:var(--k-line); }
    .hu-track-head { position:sticky; left:0; z-index:5; padding:7px 8px; background:#1b1d21; }
    .hu-track-title { display:flex; align-items:center; gap:5px; }
    .hu-track-color { width:9px; height:9px; border-radius:50%; flex:none; }
    #ktMain .hu-track-title input { min-width:0; width:100%; min-height:20px; padding:0 2px; background:transparent; color:var(--text-primary); font-size:13px; }
    .hu-track-actions { display:flex; gap:3px; margin:5px 0; }
    /* 높이 24px (WCAG 2.5.8). 23px 이라 1px 모자랐다 */
    .hu-mini { --ic:13px; width:25px; height:24px; padding:0; border:0; background:var(--k-faint); color:var(--text-secondary); font:700 12px var(--font-sans); cursor:pointer; }
    .hu-mini:hover { background:var(--k-faint-hi); }
    .hu-mini:disabled { opacity:.36; }
    .hu-mini.is-on { background:var(--k-core-hi); color:var(--text-primary); box-shadow:inset 0 -2px 0 var(--k-line); }
    .hu-mini[data-meter-reset] { width:auto; margin-top:6px; padding:0 10px; }
    .hu-mini { white-space:nowrap; }
    #ktMain .hu-track-head input[type=range] { width:120px; height:14px; background-size:100% 5px; }
    #ktMain .hu-track-head input[type=range]::-webkit-slider-runnable-track { height:14px; }
    #ktMain .hu-track-head input[type=range]::-webkit-slider-thumb { width:5px; height:14px; }
    .hu-lane { position:relative; height:84px; background-image:linear-gradient(to right, var(--border) 1px, transparent 1px);
      background-size:var(--hu-beat) 100%; }
    .hu-lane,.hu-clip,.hu-handle,.hu-note,.hu-note-handle,[data-piano],[data-velocity],.hu-loop,.hu-loop-grip,.hu-track-resize,.hu-track-grip { touch-action:none; }
    .hu-lane::after { content:""; position:absolute; inset:0; pointer-events:none; background-image:linear-gradient(to right, transparent calc(100% - 1px), color-mix(in srgb, var(--border) 55%, transparent) 1px); background-size:calc(var(--hu-beat) / 4) 100%; opacity:.45; }
    .hu-clip { position:absolute; top:9px; height:64px; min-width:8px;
      background:color-mix(in srgb, var(--clip) 46%, var(--k-n0)); overflow:hidden; cursor:grab; z-index:2; user-select:none; }
    .hu-root[data-tool="slice"] .hu-clip { cursor:col-resize; }
    .hu-root[data-tool="select"] .hu-lane { cursor:default; }
    .hu-root[data-tool="draw"] .hu-lane[data-kind="midi"] { cursor:crosshair; }
    .hu-clip.is-selected { box-shadow:inset 0 -4px 0 var(--k-line); background:color-mix(in srgb, var(--clip) 72%, var(--k-n0)); }
    .hu-clip-name { height:20px; padding:3px 7px; font:650 12px var(--font-sans); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
    .hu-midi-notes { position:absolute; inset:23px 5px 5px; }
    .hu-midi-note { position:absolute; height:4px; border-radius:var(--radius-sm); background:color-mix(in srgb, var(--clip) 55%, white); }
    .hu-wave-svg { position:absolute; inset:23px 4px 4px; width:calc(100% - 8px); height:calc(100% - 27px); overflow:visible; color:color-mix(in srgb,var(--clip) 52%,white); }
    .hu-wave-svg path { fill:none; stroke:currentColor; stroke-width:1; vector-effect:non-scaling-stroke; }
    .hu-wave-missing { position:absolute; inset:26px 6px 5px; display:grid; place-items:center; color:var(--text-tertiary); font:12px var(--font-sans); }
    .hu-audio-editor { flex:1; min-height:0; position:relative; display:flex; flex-direction:column; padding:16px; gap:12px; }
    .hu-audio-wave { position:relative; flex:1; min-height:110px; background:rgba(0,0,0,.44); overflow:hidden; }
    .hu-audio-wave .hu-wave-svg { inset:12px; width:calc(100% - 24px); height:calc(100% - 24px); }
    .hu-audio-zero { position:absolute; left:0; right:0; top:50%; border-top:1px solid var(--border-hover); opacity:.55; }
    .hu-audio-controls { display:grid; grid-template-columns:repeat(4,minmax(110px,1fr)); gap:10px; }
    .hu-audio-controls .hu-field { grid-template-columns:70px minmax(0,1fr); }
    .hu-handle { position:absolute; top:0; right:0; width:8px; height:100%; cursor:ew-resize; background:linear-gradient(90deg,transparent,color-mix(in srgb,var(--clip) 70%,white)); }
    .hu-playhead { position:absolute; top:30px; bottom:0; width:2px; background:var(--k-line); z-index:6; pointer-events:none; box-shadow:0 0 8px rgba(0,0,0,.6); }
    .hu-guide { display:flex; align-items:center; gap:8px 18px; flex-wrap:wrap; padding:8px 14px; background:var(--bg-tertiary); color:var(--text-secondary); font:500 13px var(--font-sans); }
    .hu-guide[hidden] { display:none; }
    .hu-guide b { color:var(--accent-ink); }
    .hu-guide em { font-style:normal; color:var(--text-primary); }
    .hu-guide small { color:var(--text-tertiary); font:500 13px/1.35 var(--font-sans); }
    .hu-lane-hint { position:absolute; left:12px; top:50%; transform:translateY(-50%); color:var(--text-tertiary); font:500 13px var(--font-sans); pointer-events:none; white-space:nowrap; }
    .hu-lane { position:relative; }
    .hu-track-row.is-folded .hu-lane-hint { display:none; }
    .hu-track-row.is-folded { min-height:22px; }
    .hu-track-row.is-folded .hu-track-resize { display:none; }
    .hu-track-row.is-folded .hu-track-head { padding:2px 7px; overflow:hidden; }
    .hu-track-row.is-folded .hu-track-head input[type=range] { display:none; }
    .hu-track-row.is-folded .hu-lane { height:20px; }
    .hu-track-row.is-folded .hu-clip { height:20px; }
    .hu-track-row.is-folded .hu-clip-name, .hu-track-row.is-folded .hu-midi-notes, .hu-track-row.is-folded .hu-wave-svg, .hu-track-row.is-folded .hu-wave-missing { display:none; }
    .hu-track-row.is-dragging { opacity:.45; }
    .hu-track-row.is-drop-before { box-shadow:inset 0 3px 0 var(--k-line); }
    .hu-track-row.is-drop-after { box-shadow:inset 0 -3px 0 var(--k-line); }
    .hu-track-grip { cursor:grab; padding:0 3px; color:var(--text-tertiary); font:11px var(--font-mono); }
    .hu-marker { position:absolute; top:0; height:30px; z-index:8; display:flex; align-items:center; gap:3px; padding:0 5px 0 3px; border-left:3px solid var(--k-orange1); background:color-mix(in srgb,var(--k-orange1) 26%,var(--k-solid)); color:var(--text-primary); font:600 12px var(--font-sans); white-space:nowrap; cursor:grab; }
    .hu-marker:hover { background:color-mix(in srgb,var(--k-orange1) 42%,var(--k-solid)); }
    .hu-auto { position:relative; height:46px; background:rgba(248,245,236,.035); cursor:crosshair; }
    .hu-auto svg { position:absolute; inset:0; width:100%; height:100%; overflow:visible; }
    .hu-auto path { fill:none; stroke:var(--accent); stroke-width:1.5; }
    .hu-auto i { position:absolute; width:9px; height:9px; margin:-5px 0 0 -5px; border-radius:50%; background:var(--accent); border:1px solid var(--bg-primary); cursor:grab; }
    .hu-clip.is-muted { opacity:.4; filter:saturate(.3); }
    .hu-clip.is-locked { cursor:not-allowed; }
    .hu-clip.is-locked .hu-clip-name::after { content:', 잠금'; }
    .hu-clip.is-locked .hu-handle { display:none; }
    .hu-clip.is-muted .hu-clip-name::before { content:'소리 끔, '; }
    /* 셸이 상태줄 옆에 붙이는 이어서 줄. 다섯 단추가 390px 를 넘겨 화면 밖으로 나갔다 . 
       내 판 안에 들어온 것이니 여기서 접거나 굴러가게 한다. */
    .hu-root .tool-next-row { max-width:100%; overflow-x:auto; flex-wrap:nowrap; }
    .hu-root .tool-next-btn { flex:none; }
    /* 트랙 이름칸은 좁은 머리에서 늘 길다. 최소폭을 풀어 머리 안에 들어오게 한다. */
    .hu-track-title { min-width:0; }
    .hu-track-title input { min-width:0; width:100%; }
    .hu-auto-pick { display:flex; gap:3px; margin-top:4px; }
    .hu-auto-tag { position:sticky; float:left; left:6px; top:2px; width:max-content; font:12px var(--font-sans); color:var(--text-tertiary); pointer-events:none; }
    .hu-lane.is-drop { box-shadow:inset 0 0 0 2px var(--accent); }
    .hu-help { position:fixed; left:50%; top:8%; transform:translateX(-50%); z-index:1000; width:min(620px,94vw); max-height:84dvh; overflow:auto; padding:22px 24px; background:var(--k-solid); box-shadow:0 24px 60px rgba(0,0,0,.6); }
    .hu-help-head { display:flex; align-items:center; justify-content:space-between; margin-bottom:14px; font:700 17px var(--font-sans); color:var(--text-primary); }
    .hu-help-body { display:grid; grid-template-columns:repeat(auto-fit,minmax(240px,1fr)); gap:10px 18px; }
    .hu-help h5 { margin:0 0 4px; font:650 13px var(--font-sans); color:var(--text-primary); }
    .hu-help p { display:flex; gap:8px; align-items:baseline; margin:0 0 3px; font:500 13px var(--font-sans); color:var(--text-secondary); }
    .hu-help .hu-keys { flex:none; display:flex; gap:3px; }
    .hu-help kbd { padding:2px 7px; background:var(--k-faint); color:var(--text-primary); font:600 12px var(--font-sans); }
    .hu-export { position:fixed; left:50%; top:12%; transform:translateX(-50%); z-index:1000; width:min(420px,92vw); padding:22px 24px; background:var(--k-solid); box-shadow:0 24px 60px rgba(0,0,0,.6); display:grid; gap:8px; }
    .hu-export h2 { margin:0 0 6px; font:700 17px var(--font-sans); color:var(--text-primary); }
    .hu-export label { display:flex; align-items:center; justify-content:space-between; gap:10px; font:600 14px var(--font-sans); color:var(--text-secondary); }
    #ktMain .hu-export select { width:auto; min-width:120px; }
    .hu-export-note { font:500 13px var(--font-sans); color:var(--text-tertiary); line-height:1.5; }
    .hu-export-actions { display:flex; gap:6px; justify-content:flex-end; }
    .hu-piano-tools { flex:none; display:flex; align-items:center; gap:6px; flex-wrap:wrap; padding:7px 14px; background:var(--k-solid); }
    .hu-piano-tools label { display:flex; align-items:center; gap:8px; color:var(--text-secondary); font:600 13px var(--font-sans); }
    .hu-tool-separator { width:8px; }
    .hu-grid-label { color:var(--text-tertiary); font:500 13px var(--font-sans); white-space:nowrap; }
    .hu-range-tools { flex:none; display:flex; gap:5px; align-items:center; padding:5px 14px; overflow-x:auto; background:var(--bg-tertiary); }
    .hu-velocity { position:relative; height:56px; background:var(--k-solid); overflow:hidden; flex:none; }
    .hu-velocity-scale { position:absolute; left:0; top:0; bottom:0; width:68px; color:var(--text-tertiary); font:500 12px var(--font-sans); padding:4px 8px; pointer-events:none; }
    .hu-vel { position:absolute; bottom:0; width:6px; background:var(--k-n3); opacity:.8; cursor:ns-resize; }
    .hu-vel.is-selected { opacity:1; background:var(--k-line); }
    .hu-band { position:absolute; z-index:7; pointer-events:none; border:1px solid var(--k-line); background:rgba(248,245,236,.14); }
    .hu-playhead::before { content:""; position:absolute; top:-5px; left:-4px; border:5px solid transparent; border-top-color:var(--k-line); }
    .hu-loop { position:absolute; top:0; height:4px; background:var(--hu-loop); z-index:3; }
    .hu-side { min-height:0; background:var(--k-solid); display:flex; flex-direction:column; }
    .hu-side-tabs { display:flex; flex:none; }
    #ktMain .hu-side-tabs .btn-tool { flex:1; min-height:42px; border-radius:0; }
    #ktMain .hu-side-tabs .btn-tool:not(.is-on) { background:none; color:var(--k-sub); }
    .hu-side-body { overflow:auto; padding:16px 18px; min-height:0; }
    .hu-section { margin-bottom:22px; }
    .hu-section h2 { margin:0 0 9px; font:700 14px var(--font-sans); color:var(--text-primary); }
    .hu-field { display:grid; grid-template-columns:82px minmax(0,1fr); align-items:center; gap:8px; margin:6px 0; font-size:13px; font-weight:600; color:var(--text-secondary); }
    .hu-field input,.hu-field select { min-width:0; width:100%; margin:0; }
    #ktMain .hu-field input[type=color] { width:100%; }
    .hu-meter { position:relative; height:8px; background:rgba(0,0,0,.5); overflow:hidden; }
    .hu-meter span { position:absolute; left:0; top:0; bottom:0; width:0; background:linear-gradient(90deg,var(--k-green1),var(--k-orange2) 78%,var(--k-red1) 100%); transition:width .05s linear; }
    .hu-meter i { position:absolute; top:0; bottom:0; width:2px; background:white; opacity:.85; left:0; }
    .hu-meter b { position:absolute; right:0; top:0; bottom:0; width:7px; background:var(--k-red1); opacity:0; }
    .hu-meter.is-clipped b { opacity:1; }
    .hu-meter-row { display:flex; align-items:center; gap:6px; }
    .hu-meter-row .hu-meter { flex:1; }
    .hu-meter-db { min-width:52px; text-align:right; font:600 12px var(--font-sans); color:var(--text-tertiary); }
    .hu-editor { flex:none; height:300px; background:var(--k-n0); box-shadow:0 -10px 24px rgba(0,0,0,.45); z-index:7; display:flex; flex-direction:column; }
    .hu-editor.is-expanded { position:fixed; inset:5dvh 3vw; width:auto; height:auto; z-index:1000;
      box-shadow:0 24px 70px rgba(0,0,0,.72); }
    .hu-modal-backdrop { display:none; position:fixed; inset:0; z-index:999; background:rgba(13,14,17,.6); backdrop-filter:blur(6px); }
    .hu-modal-backdrop.is-open { display:block; }
    .hu-context { position:fixed; z-index:1100; min-width:200px; padding:6px 0;
      background:var(--ke-pop); backdrop-filter:blur(18px); box-shadow:0 16px 40px rgba(0,0,0,.55); }
    .hu-context[hidden] { display:none; }
    .hu-context button { display:block; width:100%; min-height:36px; padding:0 16px; border:0;
      background:transparent; color:var(--text-primary); text-align:left; font:600 14px var(--font-sans); cursor:pointer; }
    .hu-context button:hover,.hu-context button:focus-visible { background:var(--bg-hover); outline:none; }
    .hu-editor-head { min-height:44px; display:flex; align-items:center; gap:10px; padding:4px 14px; background:var(--k-solid); font:500 13px var(--font-sans); color:var(--text-tertiary); }
    .hu-editor-head strong { font-size:15px; font-weight:700; color:var(--text-primary); }
    .hu-editor.is-expanded .hu-editor-head { height:auto; min-height:42px; flex-wrap:wrap; }
    .hu-editor-transport { display:flex; align-items:center; gap:5px; }
    .hu-editor-transport span { min-width:70px; color:var(--text-primary); font:700 14px var(--font-sans); }
    .hu-piano { --border:rgba(248,245,236,.09); flex:1 1 0; min-height:96px; overflow:auto; position:relative; background:repeating-linear-gradient(to bottom,#17191d 0 calc(var(--hu-piano-row,16px) - 1px),var(--border) var(--hu-piano-row,16px)),repeating-linear-gradient(to right,transparent 0 calc(var(--hu-piano-grid,18px) - 1px),var(--border) var(--hu-piano-grid,18px)); }
    .hu-key { position:absolute; left:0; width:68px; height:16px; border:0; box-shadow:inset 0 -1px 0 rgba(13,14,17,.24); border-radius:0; text-align:left; cursor:pointer;
      background:var(--k-n4); color:var(--k-n0); font:600 11px/1 var(--font-sans); padding:0 6px; z-index:4; }
    .hu-key.is-black { width:45px; background:var(--k-n1); color:var(--k-n4); z-index:5; }
    /* 타악기 줄. 한 벌에 있는 소리만 폭을 넓혀 이름이 안 잘리게 */
    .hu-off-scale { position:absolute; left:68px; right:0; background:rgba(0,0,0,.28); pointer-events:none; z-index:1; }
    .hu-ghost-note { position:absolute; border-radius:var(--radius-sm); background:var(--text-tertiary); opacity:.22; pointer-events:none; z-index:2; border:0; }
    .hu-grid { display:flex; flex-direction:column; gap:3px; padding:10px; overflow:auto; height:100%; }
    .hu-grid-row { display:flex; align-items:center; gap:3px; }
    .hu-grid-name { width:96px; flex:0 0 96px; font:600 13px var(--font-sans); color:var(--text-secondary); text-align:right; padding-right:6px; }
    .hu-grid-cell { width:var(--hu-grid-cell,34px); height:30px; flex:0 0 var(--hu-grid-cell,34px); border:0; background:var(--k-faint); cursor:pointer; padding:0; }
    .hu-grid-cell.is-strong { background:var(--k-faint-hi); }
    .hu-grid-cell.is-on { background:color-mix(in srgb, var(--k-line) calc(var(--hu-grid-level,1) * 100%), var(--k-core)); }
    .hu-grid-cell:focus-visible { outline:2px solid var(--accent-hover); outline-offset:1px; }
    .hu-grid-tick { width:var(--hu-grid-cell,34px); flex:0 0 var(--hu-grid-cell,34px); text-align:center; font:12px var(--font-sans); color:var(--text-tertiary); }
    .hu-grid-tick.is-strong { color:var(--text-secondary); }
    .hu-hint { margin:2px 10px 8px; font:500 13px var(--font-sans); color:var(--text-tertiary); }
    .hu-key.is-piece { width:68px; background:var(--k-line); color:var(--k-n0); font-weight:700; z-index:6; }
    .hu-piano-ruler { position:absolute; top:0; left:68px; height:24px; z-index:3; background:var(--k-solid); }
    .hu-piano-ruler { cursor:pointer; }
    .hu-after-end { position:absolute; top:0; bottom:0; z-index:2; display:grid; place-items:start center; padding-top:34px; background:rgba(13,14,17,.72); color:var(--text-tertiary); pointer-events:none; font:500 13px var(--font-sans); }
    .hu-clip-end { position:absolute; top:0; bottom:0; z-index:6; width:3px; background:var(--k-n2); pointer-events:none; }
    .hu-piano-playhead { position:absolute; top:0; bottom:0; z-index:7; width:2px; background:var(--k-line); box-shadow:0 0 8px rgba(0,0,0,.6); pointer-events:none; }
    .hu-editor-loop { position:absolute; top:18px; height:10px; z-index:9; display:flex; align-items:center; justify-content:space-between; border-top:3px solid var(--hu-loop); color:var(--hu-loop); pointer-events:none; }
    .hu-editor-loop span { position:absolute; left:50%; top:-18px; translate:-50% 0; white-space:nowrap; font:600 12px var(--font-sans); }
    .hu-editor-loop button { width:14px; height:18px; margin-top:-10px; padding:0; border:0; background:var(--hu-loop); cursor:ew-resize; pointer-events:auto; touch-action:none; }
    .hu-time-range { position:absolute; top:0; bottom:0; z-index:2; box-shadow:inset 2px 0 0 var(--k-line),inset -2px 0 0 var(--k-line); background:rgba(248,245,236,.1); pointer-events:none; }
    .hu-time-range span { position:sticky; top:32px; display:inline-block; padding:2px 5px; background:var(--k-n0); color:var(--k-line); font:600 12px var(--font-sans); white-space:nowrap; }
    .hu-piano-bar { position:absolute; top:0; height:24px; border-left:1px solid var(--border-hover); padding:4px 7px; color:var(--text-tertiary); font:600 12px var(--font-sans); }
    .hu-note { position:absolute; height:12px; background:var(--k-n4); cursor:grab; min-width:5px; z-index:3; }
    .hu-note-handle { position:absolute; right:0; top:0; bottom:0; width:7px; cursor:ew-resize; background:rgba(13,14,17,.3); }
    .hu-note.is-selected { background:var(--k-core-hi); box-shadow:0 0 0 2px var(--k-line); }
    .hu-note.is-muted { filter:grayscale(1); opacity:.28!important; background:var(--text-tertiary); }
    .hu-note.is-overlap { box-shadow:0 0 0 2px var(--k-orange1); }
    .hu-drag-feedback { position:fixed; z-index:1300; pointer-events:none; padding:7px 12px; background:var(--ke-pop); color:var(--text-primary); font:600 13px var(--font-sans); }
    .hu-empty { padding:18px 8px; text-align:center; color:var(--text-tertiary); font-size:var(--font-size-3xs); line-height:1.6; }
    .hu-status { margin-left:auto; width:260px; max-width:260px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--text-tertiary); font:500 13px var(--font-sans); }
    /* 저장 실패는 잘리지 않고 좁은 창에서도 보임 */
    .hu-status.is-alert { width:auto; max-width:none; }
    @media(max-width:850px) { .hu-root{height:auto;min-height:720px;--hu-head:132px}.hu-toolbar{flex-wrap:nowrap;overflow-x:auto;overscroll-behavior-x:contain}.hu-toolbar .hu-spacer{display:none}.hu-track-head{padding:5px 4px}.hu-track-head input[type=range]{height:18px}.hu-track-title input{font-size:var(--font-size-3xs)}.hu-track-actions .hu-mini{width:32px;height:32px}.hu-editor.is-empty{height:96px}.hu-work{grid-template-columns:1fr;min-height:760px}.hu-side{max-height:250px}.hu-scroll{height:420px}.hu-editor{height:340px}.hu-editor.is-expanded{inset:2dvh 2vw;height:auto}.hu-audio-controls{grid-template-columns:1fr 1fr}.hu-toolbar .hu-status:not(.is-alert){display:none}.hu-toolbar .hu-status.is-alert{order:-1;display:flex;align-items:center;align-self:stretch;position:sticky;left:0;z-index:1;padding:0 6px;background:var(--bg-secondary)}.hu-guide{align-items:flex-start;gap:7px}.hu-guide span,.hu-guide small{flex:1 0 100%}.hu-note-handle,.hu-handle{width:16px} }
`;
