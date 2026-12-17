// End-to-end smoke test against the published app. Never write class links to test output.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const links = JSON.parse(readFileSync('.local/links.json','utf8'))
const browser = await chromium.launch({ channel:'chrome', headless:true })
const errors = []
try {
  const page = await browser.newPage({ viewport:{width:375,height:812}, locale:'es-ES', isMobile:true, hasTouch:true })
  page.on('pageerror', e => errors.push(e.message))
  page.setDefaultTimeout(12000)
  const tap = selector => page.locator(selector).tap()
  const state = () => page.locator('audio').evaluate(a=>({ time:a.currentTime, paused:a.paused, rate:a.playbackRate, pitch:a.preservesPitch }))
  await page.goto(links.student)
  await page.waitForFunction(()=>document.querySelector('audio').readyState>=2)
  await tap('[data-chapter="1"]')
  await page.waitForFunction(()=>document.querySelector('audio').currentTime >=48)
  for(const speed of [0.5,0.75,0.9,1]){
    await tap('[data-speed="'+speed+'"]')
    const before = await state()
    assert.equal(before.rate,speed)
    assert.equal(before.paused,false)
    assert.equal(before.pitch,true)
    const start = Date.now()
    await page.waitForTimeout(1100)
    const elapsed = (await state()).time - before.time
    const observed = elapsed*1000/(Date.now()-start)
    console.log('Selected',speed,'Measured',observed.toFixed(2))
    assert.ok(Math.abs(observed-speed)<0.2)
  }
  await tap('#play')
  const paused = (await state()).time
  await tap('#forward')
  assert.ok(Math.abs((await state()).time-paused-10)<0.1)
  await tap('#back')
  assert.ok(Math.abs((await state()).time-paused)<0.1)
  await tap('#repeat')
  await page.locator('audio').evaluate(a=>a.currentTime=228.7)
  await tap('#play')
  await page.waitForFunction(()=>document.querySelector('audio').currentTime<50)
  assert.ok((await state()).time>=48)
  await tap('#play')
  await tap('#done')
  await tap('[data-speed="0.75"]')
  await page.reload()
  await page.waitForFunction(()=>document.querySelector('audio').currentTime>=48)
  assert.equal((await state()).rate,0.75)
  assert.equal(await page.locator('#done').getAttribute('aria-pressed'),'true')
  await tap('#library')
  assert.ok(await page.locator('.lesson').count()>=1)
  await tap('#close')
  await tap('#lang')
  await tap('[data-lang="fr"]')
  assert.equal(await page.locator('html').getAttribute('lang'),'fr')
  assert.equal(await page.locator('html').getAttribute('data-controls'),'fr')
  await tap('[data-chapter="2"]')
  assert.ok((await state()).time>=229)
  assert.deepEqual(errors,[])
  console.log('Playback, loop, navigation, language and saved progress OK')
} finally { await browser.close() }
