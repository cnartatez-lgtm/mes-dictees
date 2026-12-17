// The guide highlights real controls without changing playback or the student's work.
const steps = [
  ['[data-chapter="0"]', 'Écoutez le texte une première fois.'],
  ['[data-chapter="1"]', 'Écrivez dans votre cahier pendant les pauses.'],
  ['[data-speed="0.75"]', 'Pour ralentir la voix, choisissez 0,75× ou 0,5×.'],
  ['#back', 'Revenez dix secondes en arrière.'],
  ['#text', 'Comparez vos notes au texte dès sa publication.']
]
const duration = 3000

export function setupGuide($, icon, controls) {
  const panel = $('tour')
  let index, target, timer, paused
  function place() {
    if (panel.hidden || !target) return
    const box = target.getBoundingClientRect()
    const {width,height} = panel.getBoundingClientRect()
    const center = box.left + box.width/2
    const left = Math.max(12, Math.min(center-width/2,innerWidth-width-12))
    const above = box.top > height+24
    panel.classList.toggle('above',above)
    panel.style.top = (above ? box.top-height-14 : box.bottom+14)+'px'
    panel.style.left = left+'px'
    panel.style.setProperty('--pointer',Math.max(20,Math.min(width-20,center-left))+'px')
  }
  function stop(){
    clearTimeout(timer)
    panel.hidden = true
    target?.classList.remove('guided')
    if(target) target.removeAttribute('aria-describedby')
    target=null
    $('help').setAttribute('aria-expanded','false')
  }
  function schedule(){
    clearTimeout(timer)
    const hold=$('hold')
    hold.replaceChildren(icon(paused?'play':'pause'))
    hold.title=paused?controls().play:controls().pause
    hold.setAttribute('aria-label',hold.title)
    if(!paused) timer=setTimeout(()=>show(index+1),duration)
  }
  function show(step){
    if(step>=steps.length) return stop()
    if(step<0) return
    target?.classList.remove('guided')
    if(target) target.removeAttribute('aria-describedby')
    index=step
    const [selector,tip]=steps[step]
    target=document.querySelector(selector)
    target.classList.add('guided')
    target.setAttribute('aria-describedby','tip')
    $('tip').textContent=tip
    $('counter').textContent=(step+1)+' / '+steps.length
    $('previous').disabled=step===0
    $('next').disabled=step===steps.length-1
    panel.hidden=false
    const rect=target.getBoundingClientRect()
    if(rect.top<16 || rect.bottom>innerHeight-16) target.scrollIntoView({block:'center',behavior:'instant'})
    place()
    schedule()
  }
  $('help').onclick=()=>{
    if(!panel.hidden)return stop()
    paused=matchMedia('(prefers-reduced-motion: reduce)').matches
    $('help').setAttribute('aria-expanded','true')
    show(0)
  }
  $('hold').onclick=()=>{paused=!paused;schedule()}
  $('previous').onclick=()=>show(index-1)
  $('next').onclick=()=>show(index+1)
  $('stop').onclick=stop
  document.addEventListener('click',event=>{
    if(!panel.hidden && !panel.contains(event.target) && !$('help').contains(event.target)) stop()
  },true)
  document.addEventListener('keydown',event=>{
    if(!panel.hidden && event.key==='Escape')stop()
  })
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()})
  window.addEventListener('scroll',place,{passive:true})
  window.addEventListener('resize',place)
}
