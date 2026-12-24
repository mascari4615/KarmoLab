/**
 * mascari4615.com 뿌리. 만든 사이트와 서비스를 소개하는 한 장 (사용자 2026-12-24. 초 미니멀과 지은 문구 금지는 2026-09-22 그대로).
 * text 는 그 사이트가 스스로 쓰는 말만. 그림은 그 사이트의 첫 화면을 찍은 것 (assets/home, 960x600).
 * KarmoGG 는 롤토체스 키 심사 중이라 넣지 않음 (심사 중 공개 이용 금지. memo projects/maple-room/service-launch-prep.md).
 * Dash, Files 는 본인 전용. 화면 앵커는 커맨드 일치 뒤에만. 주소와 커맨드 문자열은 스크립트에 남음.
 * 커맨드 karmo. 소스에 평문이라 암호 자리 아님.
 */
export const SITES = [
  { href: 'https://wm.mascari4615.com/', name: '마녀: 귀찮아!', text: '숲속 마녀 욘과 인형들의 이야기. 개발 중인 게임', shot: '/home/wm.webp' },
  { href: 'https://lab.mascari4615.com/', name: 'KarmoLab', text: '손에 잡히는 도구들이 있는 작업실', shot: '/home/lab.webp' },
  { href: 'https://edit.mascari4615.com/', name: 'KarmoEdit', text: '이미지, 영상, 소리, 자막 도구. 사진은 이 브라우저를 벗어나지 않습니다', shot: '/home/edit.webp' },
  { href: 'https://arrivederci.mascari4615.com/', name: '올해의 막차', text: '새해 자정 정각에 영화, 애니, 노래의 그 순간이 오도록 영상을 맞춰 트는 카운트다운', shot: '/home/arrivederci.webp' },
];

export const LINKS = [
  { href: 'https://blog.mascari4615.com/', name: 'Blog' },
  { href: 'https://blog.mascari4615.com/about/', name: '소개' },
  { href: 'https://help.mascari4615.com/', name: '고객센터' },
  { href: 'https://github.com/Mascari4615', name: 'GitHub' },
];

export const MINE = [
  { href: 'https://dash.mascari4615.com/', name: 'Dash' },
  { href: 'https://files.mascari4615.com/', name: 'Files' },
];

export const COMMAND = 'karmo';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function landingHtml() {
  const cards = SITES.map((s) => `<a class="site" href="${esc(s.href)}"><img src="${esc(s.shot)}" alt="" width="960" height="600"><b>${esc(s.name)}</b><span>${esc(s.text)}</span></a>`).join('');
  const rows = LINKS.map((l) => `<a href="${esc(l.href)}">${esc(l.name)}</a>`).join('');
  const mine = JSON.stringify(MINE.map((l) => [l.href, l.name]));
  const command = JSON.stringify(COMMAND);
  const script = `(function(){
var MINE=${mine};
var COMMAND=${command};
var KEY='mascari4615.mine';
var box=document.getElementById('mine');
var form=document.getElementById('gate');
function show(){
  if(!box.childElementCount){
    for(var i=0;i<MINE.length;i++){
      var a=document.createElement('a');
      a.href=MINE[i][0];
      a.textContent=MINE[i][1];
      box.appendChild(a);
    }
  }
  box.hidden=false;
  form.hidden=true;
}
try{ if(COMMAND && localStorage.getItem(KEY)==='1') show(); }catch(e){}
form.addEventListener('submit',function(ev){
  ev.preventDefault();
  var v=String(new FormData(form).get('command')||'').trim();
  if(!COMMAND || v!==COMMAND){ form.reset(); return; }
  try{ localStorage.setItem(KEY,'1'); }catch(e){}
  show();
});
})();`;
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Mascari4615</title>
<meta name="description" content="${esc(SITES.map((s) => s.name).join(', '))}">
<link rel="canonical" href="https://mascari4615.com/">
<style>
:root{--bg:#f4f6f9;--ink:#182238;--ink3:#66708a}
@media(prefers-color-scheme:dark){:root{--bg:#0f141c;--ink:#f2f4f7;--ink3:#8b96a8}}
html,body{margin:0;min-height:100%;background:var(--bg);color:var(--ink)}
body{font:16px/1.6 "Gothic A1","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;word-break:keep-all}
main{max-width:960px;margin:0 auto;padding:max(48px,8vh) 24px 64px}
h1{font-size:13px;font-weight:400;letter-spacing:.2em;text-transform:uppercase;color:var(--ink3);margin:0 0 28px}
a{color:var(--ink);text-decoration:none}
a:hover,.site:hover b{text-decoration:underline}
a:focus-visible,input:focus-visible{outline:2px solid var(--ink);outline-offset:4px}
#sites{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:36px 28px}
.site{display:block}
.site:hover{text-decoration:none}
.site img{display:block;width:100%;height:auto;aspect-ratio:15/8;object-fit:cover;object-position:top;border-radius:10px;background:var(--ink3)}
.site b{display:block;font-size:22px;line-height:1.3;font-weight:900;margin-top:14px}
.site span{display:block;color:var(--ink3);font-size:15px;margin-top:4px}
#links{display:flex;flex-wrap:wrap;gap:4px 28px;margin-top:48px}
#links a{font-size:18px;font-weight:700;padding:8px 0}
@media(max-width:620px){#sites{grid-template-columns:1fr}}
#mine{display:flex;gap:28px;margin-top:22px}
#mine[hidden]{display:none}
#mine a{font-size:16px;font-weight:400;color:var(--ink3)}
form{margin-top:22px;display:flex;align-items:center;gap:8px}
form[hidden]{display:none}
.p{color:var(--ink3);font-size:16px;font-weight:400}
input{background:transparent;border:0;border-bottom:1px solid var(--ink3);color:var(--ink);font:16px/1.6 "Gothic A1","Apple SD Gothic Neo","Malgun Gothic",system-ui,sans-serif;font-weight:400;width:10em;padding:2px 0;outline:none}
</style></head><body><main><h1>Mascari4615</h1><div id="sites">${cards}</div><nav id="links" aria-label="링크">${rows}</nav><form id="gate"><span class="p">&gt;</span><input name="command" autocomplete="off" spellcheck="false" aria-label="커맨드" enterkeyhint="done"></form><div id="mine" hidden></div><script>${script}</script></main></body></html>`;
}
