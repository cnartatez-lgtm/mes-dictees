// Offline mobile checks. Only the local packer knows the class and teacher URLs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const links = JSON.parse(readFileSync('.local/links.json', 'utf8'))
const languages = ['es', 'fr', 'en', 'pt', 'it', 'zh', 'ja', 'ko', 'ar', 'hi']
const origin = 'http://127.0.0.1:4183'
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const errors = []

async function visit(link, width, locale) {
  const page = await browser.newPage({
    locale, viewport: { width, height: width === 320 ? 640 : 844 },
    isMobile: true, hasTouch: true, serviceWorkers: 'block'
  })
  page.setDefaultTimeout(7000)
  page.on('pageerror', error => errors.push(error.name))
  await page.route('**/*', route => {
    const url = new URL(route.request().url())
    if (url.hostname === 'raw.githubusercontent.com' && url.pathname.endsWith('/calendar.json')) {
      return route.fulfill({ json: {} })
    }
    if (url.origin !== origin) return route.abort()
    const path = url.pathname === '/' ? '/index.html' : url.pathname
    return route.fulfill({ path: 'public' + path })
  })
  // Don't touch the user's clipboard. Never include a private link in an assertion.
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async link => { window.copiedLink = link }
    } })
  })
  await page.goto(origin + '/' + new URL(link).hash)
  await page.waitForFunction(() => document.querySelector('audio').readyState >= 2)
  await page.evaluate(() => document.fonts.ready)
  return page
}

async function choose(page, lang) {
  await page.tap('#lang')
  assert.equal(await page.locator('#sheet button[data-lang]').count(), languages.length)
  await page.tap('#sheet button[data-lang="' + lang + '"]')
  await page.locator('#sheet').waitFor({ state: 'hidden' })
  assert.equal(await page.getAttribute('html', 'lang'), 'fr')
  assert.equal(await page.getAttribute('html', 'dir'), 'ltr')
  assert.equal(await page.getAttribute('html', 'data-controls'), lang)
  assert.equal((await page.textContent('#lang span')).trim(), lang.toUpperCase())
  for (const selector of ['#lang', '#play']) {
    assert.equal(await page.getAttribute(selector, 'lang'), lang)
    if (lang === 'ar') assert.equal(await page.getAttribute(selector, 'dir'), 'rtl')
  }
}

async function checkLayout(page, lang) {
  const overflow = await page.evaluate(() => {
    const elements = document.querySelectorAll('html,header,nav,#player,.chapters,.speed,.actions,button')
    return [...elements].filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
      .map(el => el.id || el.className || el.tagName)
  })
  assert.deepEqual(overflow, [], lang + ' at ' + page.viewportSize().width + 'px')
}

async function shareFromTeacher() {
  const page = await visit(links.teacher, 390, 'fr-FR')
  const transcript = async () => {
    await page.tap('#text')
    await page.waitForSelector('#body .fr-text:lang(fr)')
    const paragraphs = await page.locator('#body .fr-text').allTextContents()
    await page.tap('#close')
    return paragraphs.join('\n')
  }
  const french = await transcript()
  await choose(page, 'ar')
  assert.ok(french && french === await transcript(), 'The French transcript should remain unchanged')
  await page.tap('#share')
  await page.tap('#copy-link')
  await page.waitForFunction(() => !!window.copiedLink)
  const link = await page.evaluate(() => window.copiedLink)
  const params = new URLSearchParams(new URL(link).hash.slice(1))
  assert.deepEqual([...params.keys()].sort(), ['c', 'l'])
  assert.ok(params.get('l') && params.get('c') === new URLSearchParams(new URL(links.student).hash.slice(1)).get('c'))
  await page.close()
  return link
}

async function checkStudent(link, width, locale) {
  const page = await visit(link, width, locale)
  assert.equal(await page.getAttribute('html', 'data-controls'), locale.split('-')[0])
  assert.equal(await page.isVisible('#manage'), false)
  assert.equal(await page.isVisible('footer a[href="https://solidarite-migrants-rueil.fr/"]'), true)
  const title = await page.textContent('#title:lang(fr)')
  const frenchDate = await page.locator('#date').evaluate(el => {
    const format = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })
    return format.format(new Date(el.dateTime + 'T12:00:00')).replaceAll('.', '')
  })
  await page.tap('[data-speed="0.75"]')
  await page.tap('#play')
  await page.waitForFunction(() => document.querySelector('audio').currentTime > 0)
  let time = 0
  for (const lang of languages) {
    const { default: messages } = await import('../public/locales/' + lang + '.js')
    await choose(page, lang)
    await checkLayout(page, lang)
    assert.equal(await page.textContent('#title:lang(fr)'), title)
    assert.equal((await page.textContent('#date:lang(fr)')).replaceAll('.', ''), frenchDate)
    assert.equal((await page.textContent('.speed > span:lang(fr)')).trim(), 'Vitesse')
    assert.equal(await page.getAttribute('#play', 'aria-label'), messages.pause)
    for (const key of ['read', 'dictate', 'review', 'text']) {
      assert.equal(await page.textContent('[data-i="' + key + '"]'), messages[key])
    }
    const audio = await page.locator('audio').evaluate(a => [a.currentTime, a.paused, a.playbackRate])
    assert.ok(audio[0] > time && !audio[1] && audio[2] === 0.75, 'Playback interrupted in ' + lang)
    time = audio[0]
  }
  await page.tap('#play')
  await page.reload()
  await page.waitForSelector('#player')
  assert.equal(await page.getAttribute('html', 'data-controls'), languages.at(-1))
  await page.tap('#text')
  await page.locator('#body p:lang(fr)').filter({ hasText: 'Votre professeure' }).waitFor()
  assert.match(await page.textContent('#heading:lang(fr)'), /dictée/i)
  assert.equal(await page.locator('.fr-text').count(), 0)
  await page.close()
}

try {
  const shared = await shareFromTeacher()
  await checkStudent(shared, 320, 'pt-BR')
  await checkStudent(links.student, 390, 'en-GB')
  assert.deepEqual(errors, [])
  console.log('10 button languages, French content, playback, footer and student-only sharing OK')
} catch (error) {
  // Playwright may include the URL being opened in its error log.
  throw new Error(error.message.replace(/#[^\s'"]*(?:c|p|r)=[^\s'"]+/g, '#[redacted]'))
} finally {
  await browser.close()
}
