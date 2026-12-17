import { derive, fromURL, toURL, open, decode } from './keys.js'
import { mountWave } from './wave.js'
import { showCalendar } from './calendar-ui.js?v=2'
import { languages, preferredLanguage, releaseDate } from './i18n.js'
import { setupGuide } from './guide.js'

const $ = id => document.getElementById(id)
const all = selector => [...document.querySelectorAll(selector)]
const audio = $('audio'), dialog = $('sheet'), body = $('body')
const params = new URLSearchParams(location.hash.slice(1))
const memory = new Map()
const save = (key, value) => {
  memory.set(key,String(value))
  try { localStorage.setItem('dict-a2:'+key,value) } catch { /* Private browsing */ }
}
const read = key => {
  try { return localStorage.getItem('dict-a2:'+key) ?? memory.get(key) } catch { return memory.get(key) }
}
let lang = preferredLanguage(read('lang'), navigator.languages || [navigator.language], params.has('p'))
let controls = languages[lang].messages
let lessons = [], lesson, student, calendar, blobURL, current = 0, chapter = -1
let speed = Number(read('speed')) || 1, loop = false, loading = false, notice, frame, selected = 0
const dateFormat = new Intl.DateTimeFormat('fr-FR', {day:'numeric', month:'short',year:'numeric'})
const date = item => dateFormat.format(new Date(item.date+'T12:00:00'))
const time = seconds => Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')
const label = (target,text) => {
  const button = typeof target === 'string' ? $(target) : target
  button.title=text
  button.setAttribute('aria-label',text)
}
const icon = name => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  svg.setAttribute('class','ico '+name)
  svg.setAttribute('aria-hidden','true')
  const use = document.createElementNS(svg.namespaceURI,'use')
  use.setAttribute('href','icons.svg#'+name)
  svg.append(use)
  return svg
}
all('[data-icon]').forEach(node => node.replaceWith(icon(node.dataset.icon)))
const wave = mountWave($('wave'), value=>seek(value))
wave.setLabel('Position de lecture')
setupGuide($, icon, () => controls)
const done = item => read('done-'+item.id)==='1'
const availableKey = item => read('text-'+item.id)
const positionKey = () => 'seconds-'+lesson.id
const notify = message => {
  clearTimeout(notice)
  const toast = $('toast')
  if (dialog.open) dialog.append(toast)
  else document.querySelector('main').append(toast)
  toast.textContent = message
  notice = setTimeout(()=>toast.textContent='',2800)
}
function updateButtons(){
  if(!lesson) return
  const completed = done(lesson)
  $('done').setAttribute('aria-pressed',String(completed))
  $('done').lastElementChild.textContent = completed ? controls.done : controls.mark
  $('done').firstElementChild.replaceWith(icon(completed?'check-check':'circle-check'))
  $('text').firstElementChild.replaceWith(icon(calendar || availableKey(lesson) ? 'book-open-text':'lock-keyhole'))
  $('repeat').setAttribute('aria-pressed',String(loop))
  $('manage').hidden = !calendar
  $('date').textContent = date(lesson)
  $('date').dateTime = lesson.date
  $('play').replaceChildren(icon(audio.paused ? 'play':'pause'))
  label('play',audio.paused ? controls.play : controls.pause)
}
// The lesson, dates, instructions and all non-button text remain French.
function localize(button, code=lang){
  button.lang = code
  button.dir = code === 'ar' ? 'rtl' : 'ltr'
  return button
}
function translate(){
  controls = languages[lang].messages
  document.documentElement.dataset.controls = lang
  $('lang').querySelector('span').textContent=lang.toUpperCase()
  all('header button, #player button, #help, #tour button, #close').forEach(button=>localize(button))
  label('lang', controls.language)
  for(const id of ['close','share','repeat','back','forward','previous','next']) label(id,controls[id])
  label('stop', controls.close)
  label('hold', controls.pause)
  all('button [data-i]').forEach(node=>node.textContent=controls[node.dataset.i])
  all('[data-speed]').forEach(node=>{
    node.dir='ltr'
    label(node, controls.speed+' '+node.textContent)
  })
  updateButtons()
}
$('lang').onclick = () => {
  modal('Langue des boutons')
  add('p','Seuls les boutons changent de langue. Le reste de l’application est en français.')
  const list=add('div','','languages')
  for(const [code,info] of Object.entries(languages)){
    const button=localize(document.createElement('button'),code)
    button.dataset.lang=code
    button.setAttribute('aria-pressed',String(code===lang))
    button.textContent=info.name
    if(code===lang)button.append(icon('check'))
    button.onclick=()=>{
      lang=code
      save('lang',lang)
      translate()
      dialog.close()
    }
    list.append(button)
  }
}
function gate(error){
  $('gate').querySelector('h1').textContent=error==='link'?'Accès au cours':'Cours indisponible'
  $('gate').querySelector('p').textContent=error==='link'?
    'Ouvrez le lien complet du cours pour écouter la dictée. Aucun compte n’est nécessaire.':
    'Vérifiez votre connexion et ouvrez de nouveau le lien complet du cours.'
}
async function load(path) {
  const res = await fetch(path)
  if(!res.ok) throw Error('Unavailable')
  return res.arrayBuffer()
}
function speedTo(value) {
  const rates=all('[data-speed]')
  speed=rates.some(el=>Number(el.dataset.speed)===value)?value:1
  audio.defaultPlaybackRate=speed
  audio.playbackRate=speed
  audio.preservesPitch=true
  rates.forEach(el=>el.setAttribute('aria-pressed',String(Number(el.dataset.speed)===speed)))
  save('speed',speed)
}
all('[data-speed]').forEach(el=>el.onclick=()=>speedTo(Number(el.dataset.speed)))
function paint(value) {
  current = value
  const index = value >= lesson.chapters[2]?2:value >= lesson.chapters[1]?1:0
  if(chapter!==index){
    chapter=index
    all('[data-chapter]').forEach((el,i)=>el.setAttribute('aria-pressed',String(i===index)))
  }
  $('elapsed').textContent=time(value)
  wave.update(value)
}
function seek(value) {
  value = Math.min(lesson.duration,Math.max(0,value))
  if (audio.readyState>0) audio.currentTime=value
  paint(value)
  save(positionKey(),value)
}
function track(){
  if(!lesson || !audio.readyState) return
  const end=lesson.chapters[chapter+1]??lesson.duration
  if(loop && !audio.paused && audio.currentTime>=end) seek(lesson.chapters[chapter])
  else paint(audio.currentTime)
}
function animate() {
  track()
  if(!audio.paused) frame=requestAnimationFrame(animate)
}
const playError = () => notify('Lecture impossible. Touchez ▶ pour réessayer.')
async function play(){
  try {
    if(audio.ended || current>=lesson.duration-.05) seek(0)
    await audio.play()
    audio.playbackRate=speed
  } catch(e){ if(e.name!=='AbortError') playError() }
}
$('play').onclick = () => {
  if(!blobURL || audio.error) return select(lesson)
  if(audio.paused) play()
  else audio.pause()
}
$('back').onclick=()=>seek(current-10)
$('forward').onclick=()=>seek(current+10)
$('repeat').onclick=()=>{
  loop=!loop
  updateButtons()
  notify(loop?'La partie en cours sera répétée':'Répétition désactivée')
}
all('[data-chapter]').forEach((el,i)=>el.onclick=()=>{
  seek(lesson.chapters[i])
  if(!loading && audio.paused && blobURL) play()
})
audio.onloadedmetadata=()=>{
  if (!lesson || audio.currentSrc!==blobURL) return
  audio.currentTime=current
  audio.playbackRate=speed
  $('play').disabled=false
  loading=false
}
audio.onplay=()=>{updateButtons();cancelAnimationFrame(frame);animate()}
audio.onpause=()=>{
  cancelAnimationFrame(frame)
  if(!loading && lesson) save(positionKey(),audio.ended?0:audio.currentTime)
  updateButtons()
}
audio.ontimeupdate=()=>{ if(!loading) track() }
audio.onended=()=>{
  if(loop){seek(lesson.chapters[2]);play()}
  else save(positionKey(),0)
}
audio.onerror=()=>{if(blobURL){loading=false;$('play').disabled=false;playError()}}
function storePosition(){
  if(lesson && !loading) save(positionKey(),audio.ended?0:current)
}
window.addEventListener('pagehide',storePosition)
document.addEventListener('visibilitychange',()=>{if(document.hidden)storePosition()})
async function select(item){
  const token=++selected
  storePosition()
  audio.pause()
  loading=true
  $('play').disabled=true
  audio.removeAttribute('src')
  audio.load()
  if(blobURL) URL.revokeObjectURL(blobURL)
  blobURL=null
  lesson=item
  loop=false
  chapter=-1
  save('last',item.id)
  $('gate').hidden=true
  $('player').hidden=$('library').hidden=$('help').hidden=false
  for(const name of ['title','place','teacher','level']) $(name).textContent=item[name]
  $('art').src=item.art
  $('duration').textContent=time(item.duration)
  document.title=item.title+' · Mes dictées'
  wave.setData(item.peaks,item.duration)
  const resume=Number(read(positionKey()))
  paint(resume>0 && resume<item.duration-.5?resume:0)
  speedTo(speed)
  updateButtons()
  try {
    const buffer=await open(student,await load('media/'+item.id+'.m4a.bin'),'audio:'+item.id)
    if(token!==selected)return
    blobURL=URL.createObjectURL(new Blob([buffer],{type:'audio/mp4'}))
    audio.src=blobURL
    audio.load()
    // iOS may defer loadedmetadata until a user gesture.
    $('play').disabled=false
    loading=false
  } catch {
    if(token===selected){ $('play').disabled=false;loading=false;playError() }
  }
}
$('done').onclick=()=>{
  save('done-'+lesson.id,done(lesson)?0:1)
  updateButtons()
  notify(done(lesson)?'Bravo ! Enregistré sur cet appareil.':'Dictée à faire')
}
function modal(title){
  body.replaceChildren()
  $('heading').textContent=title
  if(!dialog.open)dialog.showModal()
  dialog.scrollTop=0
}
$('close').onclick=()=>dialog.close()
dialog.onclick=e=>{if(e.target===dialog)dialog.close()}
function add(tag,text,cls=''){
  const node=document.createElement(tag)
  node.className=cls
  node.textContent=text
  if(tag==='button' && cls!=='lesson') localize(node)
  body.append(node)
  return node
}
$('library').onclick=()=>{
  modal('Mes cours')
  const n=lessons.filter(done).length
  add('p','Dictées terminées sur cet appareil · '+n+' / '+lessons.length)
  for(const item of lessons){
    const row=add('button','','lesson')
    const img=new Image()
    img.src=item.art;img.alt=''
    const title=document.createElement('span')
    title.textContent=item.title
    const details=document.createElement('small')
    details.textContent=[date(item),item.level,time(item.duration)].join(' · ')
    title.append(details)
    row.append(img,title,icon(done(item)?'circle-check':'chevron-right'))
    row.onclick=()=>{dialog.close();if(lesson!==item)select(item)}
  }
}
const lessonURL = () => location.origin+location.pathname+'#c='+toURL(student)+'&l='+lesson.id
async function copyLink(url){
  try{
    await navigator.clipboard.writeText(url)
    notify('Lien copié')
  }catch{
    modal('Copier le lien')
    const field=add('input','')
    field.setAttribute('aria-label','Lien à copier')
    field.value=url;field.readOnly=true;field.select()
  }
}
async function share(url){
  if(navigator.share){
    try {await navigator.share({title:lesson.title,url});return} catch(e){if(e.name==='AbortError')return}
  }
  await copyLink(url)
}
$('share').onclick=async()=>{
  // Always share the learner link, even when opened from a teacher or correction URL.
  const url=lessonURL()
  modal('Partager la dictée')
  add('p','Toute personne disposant du lien peut écouter la dictée sans se connecter.')
  const qr=add('canvas','','class-qr')
  qr.hidden=true
  qr.setAttribute('aria-hidden','true')
  if(navigator.share){
    const send=add('button',controls.share,'primary')
    send.prepend(icon('share-2'))
    send.onclick=()=>share(url)
  }
  const copy=add('button',controls.copy,'secondary')
  copy.id='copy-link'
  copy.prepend(icon('copy'))
  copy.onclick=()=>copyLink(url)
  try {
    const {encode}=await import('./vendor/uqr.js')
    const {size,data}=encode(url,{ecc:'M',border:4})
    qr.width=qr.height=size*8
    const ctx=qr.getContext('2d')
    ctx.fillStyle='white'
    ctx.fillRect(0,0,qr.width,qr.height)
    ctx.fillStyle='#172b4d'
    data.forEach((row,y)=>row.forEach((cell,x)=>{if(cell)ctx.fillRect(x*8,y*8,8,8)}))
    qr.hidden=false
  } catch { /* Copy and native sharing are still available. */ }
}
async function getStatus(){
  const url='https://raw.githubusercontent.com/cnartatez-lgtm/mes-dictees/calendar/calendar.json'
  const response=await fetch(url+'?v='+Math.floor(Date.now()/30000),{cache:'no-store',signal:AbortSignal.timeout(7000)})
  if(!response.ok)throw Error('Calendar unavailable')
  return (await response.json())[lesson.id]
}
async function solution(key){
  const raw=await load('media/'+lesson.id+'.text.bin')
  const wrapped=await open(student,raw,'wrapper:'+lesson.id)
  return JSON.parse(decode(await open(fromURL(key),wrapped,'solution:'+lesson.id)))
}
async function showText(){
  modal('Texte de la dictée')
  const msg=add('p','Vérification du corrigé…')
  try{
    let key=calendar?toURL(await derive(calendar,'solution:'+lesson.id)):availableKey(lesson)
    if(!key){
      const status=await getStatus()
      key=status?.key
      if(!key){
        msg.textContent=status?.at ? releaseDate(status.at):
          'Votre professeure n’a pas encore publié le texte. Écoutez et écrivez la dictée dans votre cahier.'
        if(body.contains(msg))add('button',controls.listenAgain,'secondary').onclick=()=>dialog.close()
        return
      }
    }
    const paragraphs=await solution(key)
    if(!calendar)save('text-'+lesson.id,key)
    updateButtons()
    if(!body.contains(msg)) return
    msg.remove()
    paragraphs.forEach((text,i)=>{add(i===0?'h3':'p',text,i?'fr-text':'').lang='fr'})
  }catch{
    msg.textContent='Impossible de charger le corrigé. Vérifiez votre connexion.'
    if(body.contains(msg))add('button',controls.retry,'secondary').onclick=showText
  }
}
$('text').onclick=showText
$('manage').onclick=()=>{
  modal('Programmer le corrigé')
  showCalendar({lesson,key:calendar,controls,localize,body,getStatus,notify,
    share:async()=>share(lessonURL()+'&r='+toURL(await derive(calendar,'solution:'+lesson.id)))})
}
async function start(){
  translate()
  if(!params.has('p')&&!params.has('c')&&!read('class'))return gate('link')
  try {
    if(params.has('p')){
      const master=fromURL(params.get('p'))
      student=await derive(master,'class')
      calendar=await derive(master,'calendar')
    } else student=fromURL(params.get('c')||read('class'))
    lessons=JSON.parse(decode(await open(student,await load('media/index.bin'),'index')))
    save('class',toURL(student))
    const entry=lessons.find(x=>x.id===(params.get('l')||read('last')))||lessons[0]
    const loadingLesson=select(entry)
    if(params.has('r')){
      try{
        await solution(params.get('r'))
        save('text-'+lesson.id,params.get('r'))
        updateButtons()
        await showText()
      } catch { notify('Lien de correction invalide') }
    }
    await loadingLesson
  }catch{gate('error')}
}
window.addEventListener('hashchange',()=>location.reload())
start()
