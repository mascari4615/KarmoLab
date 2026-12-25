// 무대 (방송에 나가는 화면) 의 모양. 숫자 뒤 u 는 1920x1080 기준 1칸이고 화면 크기에 따라 같이 커지고 작아짐
// 규칙: 바탕, 글자, 뒤집힌 판 셋뿐. 뒤집히는 것은 지금 볼 것 하나 (앞선 줄, 뽑힌 이름, 차례). 색은 채팅을 받는 중이라는 네모에만
export const px = css => css.replace(/(-?\d*\.?\d+)u\b/g, 'calc($1 * var(--u))')

export const stageCss = px(`
.stage { position: absolute; inset: 0; background: var(--bg); color: var(--fg); letter-spacing: -.03em; line-height: 1; font-weight: 600; --pad: 96u; --hair: max(1px, 2u); --bar: max(4px, 24u);
  --key: var(--ink); --on: var(--ink-on); --w1: #1c1e21; --w2: #282a2f; --w3: #222428; --line: #303238; --fill: #2b2d32; }
[data-theme=light] .stage { --w1: #dddee2; --w2: #cfd0d5; --w3: #d6d7db; --line: #c6c7cd; --fill: #d2d3d8; }
.stage[data-plate=clear] { background: none; }
/* 브라우저는 단추와 입력 칸의 그늘을 지움. 판 없이 띄울 때 숫자만 그늘이 빠지지 않게 */
.stage :is(button, input, textarea) { text-shadow: inherit; }
.green .stage[data-plate=clear], .green .stage[data-plate=clear] * { text-shadow: none; filter: none; }
.in { position: absolute; inset: 0; }
.cam { position: absolute; top: 0; bottom: 0; background: var(--w1); display: grid; place-items: center; font-size: 120u; color: var(--fg3); }

/* 뒤집힌 판. 이 안에서는 바탕과 글자가 서로 바뀜. 띠, 결과 화면, 한 줄 화면이 함께 씀 */
.inv { --bg: var(--ink); --fg: var(--ink-on); --key: var(--ink-on); --on: var(--ink); --fg2: color-mix(in srgb, var(--ink-on) 68%, var(--ink)); --fg3: color-mix(in srgb, var(--ink-on) 46%, var(--ink));
  --line: color-mix(in srgb, var(--ink-on) 18%, var(--ink)); --fill: color-mix(in srgb, var(--ink-on) 14%, var(--ink)); --w1: color-mix(in srgb, var(--ink-on) 6%, var(--ink)); --w2: color-mix(in srgb, var(--ink-on) 14%, var(--ink)); --w3: color-mix(in srgb, var(--ink-on) 10%, var(--ink));
  background: var(--bg); color: var(--fg); }
/* 뒤집힌 화면 안에서 한 번 더. 처음 톤으로 돌아옴 */
.inv .inv { --bg: var(--ink-on); --fg: var(--ink); --key: var(--ink); --on: var(--ink-on); --fg2: color-mix(in srgb, var(--ink) 68%, var(--ink-on)); --fg3: color-mix(in srgb, var(--ink) 46%, var(--ink-on)); --line: color-mix(in srgb, var(--ink) 18%, var(--ink-on)); --fill: color-mix(in srgb, var(--ink) 14%, var(--ink-on)); --w1: color-mix(in srgb, var(--ink) 6%, var(--ink-on)); --w2: var(--fill); }

/* 한 장 */
.fr { position: absolute; inset: 0; padding: 72u 96u 60u; display: grid; grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr); }
.fr-h, .fr-f { display: flex; justify-content: space-between; align-items: baseline; gap: 48u; position: relative; z-index: 2; }
.fr-h { font-size: 72u; min-height: 76u; line-height: 76u; }
.fr-h > :first-child { min-width: 0; flex: 1; }
.fr-h > :first-child > .cut { display: block; }
.fr-h .sd { white-space: nowrap; }
.fr-h .say { font-size: .78em; }
.fr-h .say:not(:last-child) { margin-right: .7em; }
.fr-h > :first-child > .ed { vertical-align: top; }
.tall .fr-h { flex-direction: column; align-items: stretch; justify-content: flex-start; gap: 4u; min-height: 156u; }
.tall .fr-h > * { flex: none !important; }
.fr-f { font-size: 52u; color: var(--fg2); letter-spacing: -.02em; min-height: 52u; white-space: nowrap; }
.fr-f > .r { margin-left: auto; }
.fr-f > .l { min-width: 0; overflow: hidden; text-overflow: ellipsis; padding-block: .1em; margin-block: -.1em; }
.fr-b { min-height: 0; min-width: 0; position: relative; }
.ar { position: absolute; inset: 56u 0 28u; }
.trial { position: absolute; z-index: 5; left: 50%; top: 0; transform: translateX(-50%); font-style: normal; font-size: 44u; line-height: 1; padding: 10u 24u; background: var(--bg); color: var(--fg2); text-shadow: none; }
.stage[data-plate=clear] .trial { background: #131416; }
.mini .trial { font-size: 30u; padding: 2u 14u; }
.band .trial { left: auto; right: 0; top: 0; transform: none; display: grid; align-content: center; font-size: 34u; padding: 0 14u; }
.stage.band:has(> .trial) > .in { right: 96u; }
.sig { display: inline-block; width: 28u; height: 28u; background: var(--live); margin-right: 22u; vertical-align: .13em; }
.sig:last-child { margin-right: 0; }
/* 고른 색은 띠에만 쓰고 글자에는 쓰지 않음. 밝은 바탕의 노란 글자처럼 묻히지 않게 */
.k { color: var(--fg); }
.d2 { color: var(--fg2); }
.d3 { color: var(--fg3); }
.cut { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; padding-block: .1em; margin-block: -.1em; }
.stage svg { display: block; overflow: visible; }
.stage svg text { font-family: CueNum, Cue, sans-serif; letter-spacing: -.03em; font-weight: 600; }
.stage svg.i { stroke-width: 2; width: 1em; height: 1em; overflow: hidden; }

/* 결과. 띠가 왼쪽에서 들어와 화면 전체로 자람 */
.flip { animation: flip .8s linear; }
.flip .pin { animation: grow .8s linear; transform-origin: 0 50%; }
@keyframes flip {
  0% { clip-path: inset(36% 76% 36% 0); animation-timing-function: cubic-bezier(.2, .8, .3, 1); }
  36% { clip-path: inset(36% 0 36% 0); animation-timing-function: cubic-bezier(.6, 0, .1, 1); }
  100% { clip-path: inset(0); }
}
.flip.grow { animation: spread .5s cubic-bezier(.6, 0, .1, 1); }
.flip.grow .pin { animation: none; }
@keyframes spread { from { clip-path: inset(35% 0); } to { clip-path: inset(0); } }
@keyframes grow { 0%, 36% { transform: scale(.52); animation-timing-function: cubic-bezier(.6, 0, .1, 1); } 100% { transform: none; } }

/* 게임 구석에 얹는 작은 화면. 960x540 기준이라 글자가 두 배로 크고, 바닥 줄은 뺌 */
.mini .fr { padding: 34u 44u 40u; }
.mini .fr-h { font-size: 52u; min-height: 52u; line-height: 52u; }
.mini .fr-f { display: none; }
.mini .fr-h { gap: 28u; }
.mini .ar { inset: 40u 0 0; }
.stage.mini { --pad: 44u; --bar: max(3px, 16u); overflow: hidden; }
.mini .sig { width: 22u; height: 22u; margin-right: 16u; }
.mini .sig:last-child { margin-right: 0; }

/* 찬 만큼 뒤집히는 칸 (Fill) */
.fl { position: relative; height: 100%; }
.fl > .f0, .fl > .f1 { height: 100%; }
.fl > .f0 { position: relative; }
.fl > .f1 { position: absolute; inset: 0; pointer-events: none; user-select: none; transition: clip-path .5s var(--ease); }
.fl > .f2 { position: absolute; inset: 0; background: var(--fill); transition: transform .5s var(--ease); }
.fl.x > .f1 { clip-path: inset(0 calc(100% - var(--p) * 100%) 0 0); }
.fl.y > .f1 { clip-path: inset(calc(100% - var(--p) * 100%) 0 0 0); }
.fl.x > .f2 { transform: scaleX(var(--p)); transform-origin: 0 50%; }
.fl.y > .f2 { transform: scaleY(var(--p)); transform-origin: 50% 100%; }
.fl:has(> .f0 :is(input, textarea):focus) > .f1 { opacity: 0; }

/* 게임 위에 얹는 한 줄 (Band). 높이 96 */
.stage.band { overflow: hidden; }
.bnd { position: absolute; inset: 0; display: grid; column-gap: 8u; }
.bnd .fl > .f0, .bnd .fl > .f1 { display: flex; align-items: center; justify-content: space-between; gap: calc(24u * var(--k, 1)); padding: 0 32u; min-width: 0; }
.bnd .one > .f0, .bnd .one > .f1 { justify-content: center; }
.bnd span { padding-block: .2em; flex: 0 1 auto; }
.bnd b { font-weight: 600; white-space: nowrap; letter-spacing: -.04em; flex: none; max-width: 100%; overflow: hidden; text-overflow: ellipsis; line-height: 1.2; }
.bnd > .sig { position: absolute; left: 0; top: 0; width: 14u; height: 100%; margin: 0; z-index: 3; }

/* 판 없이 게임 위에 바로. 글자 뒤에만 그늘. 뒤집힌 띠는 그대로 불투명 */
.stage[data-plate=clear] { --ink: var(--pick, #ebebed); --ink-on: var(--pick-on, #131416); --fg: #fff; --fg2: rgb(255 255 255 / .84); --fg3: rgb(255 255 255 / .74); --line: rgb(255 255 255 / .3); --fill: rgb(19 20 22 / .55); --w1: rgb(24 25 29 / .84); --w2: rgb(38 40 45 / .84); --w3: rgb(31 33 37 / .84); text-shadow: 0 2u 10u rgb(0 0 0 / .55), 0 0 3u rgb(0 0 0 / .5); }
.stage[data-plate=clear] svg { filter: drop-shadow(0 2u 6u rgb(0 0 0 / .5)); }
.stage[data-plate=clear] .inv { text-shadow: none; }
.stage[data-plate=clear] .inv svg { filter: none; }

/* 초록 배경은 방송 프로그램이 지우므로 고른 색이 함께 지워지지 않게 */
.green .stage[data-plate=clear] { --ink: #ebebed; --ink-on: #131416; }

/* 무대 위 글자를 그 자리에서 고침 */
/* 오른쪽 .06em 은 자간에 끝 글자가 잘리지 않을 자리. 방송 화면의 글과 자리가 같게 도로 뺌 */
.ed { display: inline-block; max-width: calc(100% + .06em); field-sizing: content; min-width: .6em; font: inherit; letter-spacing: inherit; line-height: inherit; padding: .1em .06em .1em 0; margin: -.1em -.06em -.1em 0; text-overflow: ellipsis; caret-color: var(--key); cursor: text; }
.ed::placeholder { color: var(--fg3); opacity: 1; }
.ed.def::placeholder { color: inherit; }
.ed:hover:not(:focus) { background: linear-gradient(var(--fg3), var(--fg3)) 0 100% / 100% max(1px, 3u) no-repeat; }
.ed:focus { background: linear-gradient(var(--key), var(--key)) 0 100% / 100% max(2px, 4u) no-repeat; }

/* 선으로 나눈 목록. 길면 아래가 흐려지며 이어짐 */
.rows { list-style: none; padding: 0 0 70u; margin: 0; overflow-y: auto; scrollbar-width: none; mask: linear-gradient(#000 calc(100% - 90u), transparent); }
.rows > li { display: flex; align-items: baseline; gap: 24u; border-bottom: var(--hair) solid var(--line); padding: .3em 0 .34em; }
.rows > li > :first-child { flex: 1; min-width: 0; }
.rows .plus { text-align: left; color: var(--fg3); }
.rows .plus:hover { color: var(--fg); }

/* 칠 말 (Call), 결과 한 줄 (Win), 두 칸 (Split) */
.call { position: absolute; inset: auto 0 -10u; }
.call p { font-size: 84u; color: var(--fg2); margin-bottom: 20u; }
.mini .call p { font-size: 52u; }
.winr { position: absolute; inset: 0; display: grid; grid-template-columns: minmax(0, 1fr); align-content: center; }
.winr .big { font-variant-numeric: proportional-nums; }
.winr p { margin-top: 48u; font-size: 104u; letter-spacing: -.04em; }
.mini .winr p { font-size: 60u; margin-top: 28u; }
.spl { position: absolute; inset: 0; display: grid; grid-template-rows: minmax(0, 1fr); }
.spl > div, .slab > div { position: relative; min-width: 0; min-height: 0; }
.slab > div { height: 100%; }
.slab > i { position: absolute; inset: -28u 0 0 -96u; bottom: -140u; }
.mini .slab > i { inset: -20u 0 -40u -44u; }
.slab.all > i { right: -96u; }
.tall .slab > i { right: -96u; bottom: -20u; }
.fr-b:has(+ .fr-f > .l) .slab > i { bottom: -4u; }

/* 나란한 큰 수 (Blocks) */
.blks { position: absolute; inset: 28u -96u -112u; display: grid; grid-auto-rows: minmax(0, 1fr); }
.mini .blks { inset: 22u -44u -40u; }
.blks > div { min-width: 0; min-height: 0; }
.blks .f0, .blks .f1 { display: flex; flex-direction: column; padding: var(--t) calc(var(--l) * .5) var(--t) var(--l); }
.blks p { display: flex; justify-content: space-between; align-items: baseline; gap: .4em; line-height: 1.2; padding-right: calc(var(--l) * .5); }
.blks p > :first-child { min-width: 0; }
.blks small { font-size: .8em; color: var(--fg2); }
.blks button { flex: 1; min-height: 0; display: grid; align-items: center; text-align: left; line-height: .86; letter-spacing: -.045em; margin-left: -.03em; opacity: 1; white-space: nowrap; }
.blks button span { display: inline-block; font-variant-numeric: proportional-nums; }

/* 글 한 마디만 뒤집을 때 */
.hit { background: var(--key); color: var(--on); box-shadow: 0 0 0 .16em var(--key); margin-inline: .16em; text-shadow: none; }

/* 줄 목록 (Rows). --bl 은 띠가 글 바깥으로 나가는 폭 */
.rws { list-style: none; padding: 0; display: grid; align-content: start; scrollbar-width: none; }
.rws.long { overflow-y: auto; mask: linear-gradient(#000 calc(100% - 1.6em), transparent); padding-bottom: 1em; }
.rws > li { min-width: 0; min-height: 0; position: relative; line-height: 1.2; }
.rws .f0, .rws .f1 { display: flex; align-items: center; min-width: 0; padding: 0 var(--bl); }
.rws > .lvl { padding: 4u 0; }
.rws.rule > li:not(.k)::after { content: ""; position: absolute; left: var(--bl); right: var(--bl); bottom: 0; height: var(--hair); background: var(--line); }
.rws .cut, .rws em, .rws b, .bnd span, .wall span { letter-spacing: -.03em; }
.rws em { font-variant-numeric: proportional-nums; font-style: normal; color: var(--fg2); flex: none; }
.rws .t { flex: 1; min-width: 0; display: flex; align-items: baseline; gap: .4em; }
.rws .t > .cut { flex: 0 1 auto; }
.rws small { color: var(--fg2); letter-spacing: -.02em; white-space: nowrap; min-width: 0; flex-shrink: 9; overflow: hidden; text-overflow: ellipsis; }
.rws .d3 small { color: inherit; }
.rws b { font-weight: 600; padding-left: .4em; white-space: nowrap; }
.rws .tap { cursor: pointer; }
.rws .tap:hover:not(.k) { background: var(--w1); }
.rws .end { position: absolute; right: var(--bl); top: 0; bottom: 0; display: flex; align-items: center; gap: .2em; font-size: .62em; color: var(--fg2); padding-left: .5em; background: var(--bg); opacity: 0; pointer-events: none; }
/* 단추가 나오면 오른쪽 값이 비켜섬 */
.rws li:hover:has(.end):has(b) :is(.f0, .f1) { padding-right: calc(var(--bl) + 1.5em); }
.rws li:hover:has(.end button:nth-child(2)):has(b) :is(.f0, .f1) { padding-right: calc(var(--bl) + 2.7em); }
.rws li:hover .end, .rws .end:focus-within { opacity: 1; pointer-events: auto; }
.rws .end button { min-width: 1.7em; height: 1.7em; display: grid; place-items: center; }
.rws .end button:hover { color: var(--fg); }
.rws .plus { width: 100%; height: 100%; text-align: left; color: var(--fg3); padding: 0 var(--bl); }
.rws .plus:hover { color: var(--fg); }

/* 둘 중 하나 (Versus). 화면을 반으로 갈라 끝까지 */
.fr-b:has(+ .fr-f > *) .vs { bottom: 0; }
.fr-b:has(+ .fr-f > *) .vs .f0, .fr-b:has(+ .fr-f > *) .vs .f1 { padding-bottom: 48u; }
.vs { position: absolute; inset: -28u -96u -140u; display: grid; grid-template-columns: 1fr 1fr; gap: 8u; }
.mini .vs { inset: -14u -44u -40u; gap: 6u; }
.vs > div { min-width: 0; min-height: 0; }
.vs .f0, .vs .f1 { display: flex; flex-direction: column; padding: 60u 96u 150u 96u; }
.vs > div + div .f0, .vs > div + div .f1 { padding-left: 88u; }
.mini .vs .f0, .mini .vs .f1 { padding: 30u 24u 30u 44u; }
.vs .w { flex: 1; min-height: 0; display: flex; align-items: flex-start; }
.tall .vs { grid-template: 1fr 1fr / 1fr; inset: -4u -96u -60u; }
.tall .vs .f0, .tall .vs .f1, .tall .vs > div + div .f0, .tall .vs > div + div .f1 { padding: 40u 96u 48u; }
.vs b { white-space: nowrap; font-weight: 600; line-height: 1; letter-spacing: -.045em; }
.vs .tap { cursor: pointer; }

/* 칸에 맞춘 여러 줄 글 (Text) */
.txt { word-break: keep-all; overflow-wrap: anywhere; text-wrap: balance; white-space: pre-wrap; margin: 0; }
textarea.txt { resize: none; display: block; overflow: hidden; padding: 0; margin: 0; field-sizing: content; }

/* 정답처럼 가린 글 (Secret) */
.sec { display: inline-flex; align-items: center; gap: .3em; min-width: 0; max-width: 100%; }
.sec.hid .ed:not(:placeholder-shown), .sec.hid > span { -webkit-text-security: disc; }
.sec button { color: var(--fg3); font-size: .7em; flex: none; }
.sec button:hover { color: var(--fg); }

/* 이름 벽 */
/* 바깥 여백 .14em 은 뒤집힌 이름의 띠가 잘리지 않을 자리 */
.wall { position: absolute; inset: 56u 0 auto; overflow: hidden; margin: -.14em; padding: .14em; display: flex; flex-wrap: wrap; align-content: flex-start; gap: .42em .85em; line-height: 1.12; }
.wall:has(.k) { color: var(--fg2); }
.wall .k { background: var(--key); color: var(--on); box-shadow: 0 0 0 .14em var(--key); text-shadow: none; }
.wall span { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.wall .k { overflow: visible; }

/* 차는 띠 */
.ln { display: block; position: relative; height: var(--bar); background: var(--fill); overflow: hidden; }
.ln::after { content: ""; position: absolute; inset: 0; background: var(--fg3); transform-origin: 0 50%; transform: scaleX(var(--p, 0)); transition: transform .5s var(--ease), background-color .3s; }
.ln.on::after { background: var(--key); }
.ln.now::after { transition: none; }

/* 화면을 채우는 시각과 수 (Huge). 띠는 화면 바닥을 끝에서 끝까지 */
.huge { position: absolute; inset: 0; display: grid; align-content: center; }
.huge > div:first-child { letter-spacing: -.045em; line-height: .84; white-space: nowrap; margin-left: -.03em; }
.huge > .own:first-child { font-variant-numeric: proportional-nums; }
.huge > .one:first-child { margin-left: -.13em; }
.huge > .one:has(> .ed) { margin-left: -.03em; }
.huge > .one > .ed { text-indent: -.1em; text-overflow: clip; }
.huge .ed { padding: 0; margin: 0; height: .84em; }
.huge > .ln, .huge > .segs { position: absolute; left: -96u; right: -96u; bottom: -112u; height: 44u; }
.huge > .segs .ln { height: 100%; }
.mini .huge > .ln, .mini .huge > .segs { left: -44u; right: -44u; bottom: -40u; height: 24u; }
.segs { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 10u; }

/* 늘어선 막대 (Bars) 와 큰 수 (Tall) */
.bars { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); column-gap: calc(200u / var(--n)); align-items: end; }
/* 배경 없이 게임 위에 떠도 보이게 글자색에서 냄 */
.bars i { background: color-mix(in srgb, var(--fg) 30%, transparent); min-height: var(--hair); }
.bars .on { background: var(--key); }
.tl { position: absolute; inset: 30u 0 0; display: grid; row-gap: 40u; }
.mini .tl { inset: 10u 0 0; row-gap: 22u; }
.tl .hd { display: flex; align-items: flex-end; justify-content: space-between; gap: 60u; min-height: 0; }
.tall .tl .hd { flex-direction: column; align-items: flex-start; justify-content: center; gap: 80u; }
.tl .n { font-variant-numeric: proportional-nums; line-height: .86; letter-spacing: -.045em; white-space: nowrap; margin-left: -.03em; }
.tl .n i { font-style: normal; font-size: .34em; letter-spacing: -.03em; margin-left: .16em; }
.tl .t { display: grid; grid-template-columns: minmax(0, 1fr); gap: 22u; font-size: 92u; min-width: 0; }
.tl .n { flex: none; }
.tl .t p { min-width: 0; display: flex; justify-content: flex-end; align-items: baseline; gap: .3em; }
.tl .t i { font-style: normal; font-size: .54em; color: var(--fg2); letter-spacing: -.02em; order: -1; }
.mini .tl .t { font-size: 54u; }
.mini .tl .t i { font-size: .7em; }
.tall .tl .t p { justify-content: flex-start; }
.tall .tl .t { max-width: 100%; }

/* 세로로 긴 화면에서는 큰 글자를 가운데로 */
.tall .call { top: 0; bottom: 0; display: grid; align-content: center; }

/* 빈 방송 화면의 제목 (Only) */
.only { position: absolute; left: 0; right: 0; bottom: 0; }
.only p:not(.txt) { color: var(--fg2); font-size: 84u; margin-bottom: 28u; }
.mini .only p:not(.txt) { font-size: 52u; margin-bottom: 14u; }
.tall .only { top: 0; display: grid; align-content: center; }

/* 결과를 크게 */
.big { display: block; margin-left: -.03em; white-space: nowrap; letter-spacing: -.045em; word-spacing: .04em; line-height: 1.08; }
.pin { animation: pin .4s var(--ease); }
@keyframes pin { from { opacity: 0; transform: translateY(.1em); } }
@media (prefers-reduced-motion: reduce) { .pin, .flip, .flip.grow, .flip .pin { animation: none; } .fl > .f1, .fl > .f2 { transition: none; } }
`)
