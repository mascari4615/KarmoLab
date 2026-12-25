// Lucide (ISC) 에서 쓰는 아이콘만 골라 src/kit/icons.mjs 로. 사용: node scripts/icons.mjs <lucide-static/icons 경로>
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ICONS } from './icon-names.mjs'
const dir = process.argv[2]
const out = {}
for (const [name, file] of Object.entries(ICONS)) {
  const svg = readFileSync(join(dir, file + '.svg'), 'utf8')
  out[name] = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[\s\S]*?>/, '').replace(/<\/svg>[\s\S]*$/, '').replace(/\s*\n\s*/g, '').replace(/ \/>/g, '/>')
}
writeFileSync(new URL('../src/kit/icons.mjs', import.meta.url), `// Lucide 1.96 (ISC, https://lucide.dev/license). scripts/icons.mjs 가 만듦\nexport default ${JSON.stringify(out, null, 1)}\n`)
console.log(Object.keys(out).length + '개')
