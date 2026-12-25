// 무대를 PNG 로. 바깥 서비스 없이 화면을 SVG 안에 다시 그려 옮김
const asData = async src => { const b = await (await fetch(src)).blob(); return new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(b) }) }
const fonts = {}
const FONTS = ['a', 'b'].map(k => `Pretendard-${k}.woff2`)
const styles = async () => {
  const css = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules].map(r => r.cssText) } catch { return [] } }).join('\n')
  for (const f of FONTS) fonts[f] ??= await asData(new URL('../fonts/' + f, import.meta.url))
  return css.replace(/url\([^)]*(Pretendard-[ab]\.woff2)[^)]*\)/g, (_, f) => `url(${fonts[f]})`) + '\n*{animation:none!important;transition:none!important}'
}
/** 화면에 있는 el 을 그 크기 그대로. scale 은 배율 */
export async function shot(el, scale = 1) {
  const [w, h] = [el.clientWidth, el.clientHeight]
  const copy = el.cloneNode(true)
  const drawn = [...el.querySelectorAll('canvas')]
  ;[...copy.querySelectorAll('canvas')].forEach((c, i) => { const g = document.createElement('img'); g.src = drawn[i].toDataURL(); g.className = c.className; g.style.cssText = c.style.cssText; c.replaceWith(g) })
  await Promise.all([...copy.querySelectorAll('img')].map(async g => { if (!g.src.startsWith('data:')) g.src = await asData(g.src) }))
  const root = document.documentElement
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w * scale}" height="${h * scale}" viewBox="0 0 ${w} ${h}" data-theme="${root.dataset.theme ?? 'dark'}" style="${root.style.cssText.replace(/"/g, "'")}"><style><![CDATA[${await styles()}]]></style><foreignObject width="${w}" height="${h}"><body xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${w}px;height:${h}px;background:none">${new XMLSerializer().serializeToString(copy)}</body></foreignObject></svg>`
  const img = new Image()
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg)
  await img.decode()
  const c = Object.assign(document.createElement('canvas'), { width: w * scale, height: h * scale })
  const g = c.getContext('2d')
  // 글꼴과 그림이 한 박자 늦게 풀리는 브라우저가 있어 두 번 그림
  for (let i = 0; i < 2; i++) { g.clearRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0); await new Promise(ok => setTimeout(ok, 120)) }
  return new Promise(ok => c.toBlob(ok, 'image/png'))
}
export function download(blob, name) {
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: name })
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}
