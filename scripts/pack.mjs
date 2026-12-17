import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { toURL, fromURL, derive, seal, utf8 } from '../public/keys.js'

const lessons = JSON.parse(readFileSync('.local/lessons.json','utf8'))
const master = '.local/teacher.key'
if (!existsSync(master)) {
  if (existsSync('public/media/index.bin')) throw Error('Recover the original teacher key before updating the catalogue.')
  writeFileSync(master, toURL(randomBytes(32)), {flag:'wx',mode:0o600})
}
const teacher = fromURL(readFileSync(master,'utf8').trim())
const student = await derive(teacher,'class')
const calendar = await derive(teacher,'calendar')
const catalog = []
mkdirSync('public/media', {recursive:true})
for (const { audio, paragraphs, ...item } of lessons) {
  const id = item.id
  if (!/^[a-z0-9-]{1,60}$/.test(id) || catalog.some(x=>x.id===id)) throw Error('Invalid or duplicate ID')
  const run = (...args) => execFileSync('ffmpeg', ['-v','error','-i',audio,'-map','0:a:0','-map_metadata','-1',...args],{maxBuffer:80e6})
  const base = 'public/media/' + id
  const path = base + '.m4a.bin'
  if (!existsSync(path) || process.argv.includes('--refresh')) {
    run('-c:a','aac','-b:a','64k','-ac','1','-ar','44100','-movflags','+faststart','-y','.local/normalized.m4a')
    writeFileSync(path, await seal(student, readFileSync('.local/normalized.m4a'), 'audio:'+id))
  }
  const bytes = run('-ac','1','-ar','8000','-f','s16le','pipe:1')
  const samples = new Int16Array(bytes.buffer,bytes.byteOffset,bytes.byteLength / 2)
  const peaks = Array.from({length:900},(_,i) => {
    const start = Math.floor(i*samples.length/900)
    const end = Math.floor((i+1)*samples.length/900)
    let energy = 0
    for (let j=start;j<end;j++) energy += samples[j]**2
    return Math.sqrt(energy / (end-start))
  })
  const reference = [...peaks].sort((a,b)=>a-b)[887]
  item.peaks = peaks.map(value => Math.round(Math.min(1,Math.sqrt(Math.max(0, value/reference-0.017)))*100)/100)
  item.duration = samples.length/8000
  if (item.chapters.length !== 3 || item.chapters[0] !== 0 || !(item.chapters[1] > 0 && item.chapters[1] < item.chapters[2] && item.chapters[2] < item.duration)) throw Error('Invalid chapter offsets')
  const key = await derive(calendar,'solution:'+id)
  const encrypted = await seal(key, utf8(JSON.stringify(paragraphs)), 'solution:'+id)
  writeFileSync(base+'.text.bin', await seal(student, encrypted, 'wrapper:'+id))
  catalog.push(item)
}
catalog.sort((a,b)=>b.date.localeCompare(a.date))
writeFileSync('public/media/index.bin', await seal(student, utf8(JSON.stringify(catalog)), 'index'))
const url = 'https://cnartatez-lgtm.github.io/mes-dictees/'
writeFileSync('.local/links.json', JSON.stringify({student:url+'#c='+toURL(student),teacher:url+'#p='+toURL(teacher)},null,2))
console.log('Packed',catalog.length,'lesson(s). Links stored in .local/links.json')
