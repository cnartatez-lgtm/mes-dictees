import {readFileSync,writeFileSync} from 'node:fs'
const ids = 'calendar-days book-open book-open-text library-big headphones pencil-line list-restart timer play pause repeat rotate-ccw rotate-cw check circle-check lock-keyhole chevron-right chevron-down x share-2 gauge globe pen-line arrow-right copy circle-help send volume-2 list-music book-check clock-3 circle check-check calendar-clock'.split(' ')
const entries = ids.map(id => {
  const icon = readFileSync('node_modules/lucide-static/icons/'+id+'.svg','utf8')
  return '<symbol id="'+id+'" viewBox="0 0 24 24">'+icon.split(/<svg[^>]*>/)[1].split('</svg>')[0].trim()+'</symbol>'
})
writeFileSync('public/icons.svg','<svg xmlns="http://www.w3.org/2000/svg"><!-- Lucide, ISC license in lucide-license.txt -->'+entries.join('\n')+'</svg>')
