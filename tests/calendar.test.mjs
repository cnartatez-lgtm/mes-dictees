import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac, randomBytes } from 'node:crypto'
import { advance, runCalendar, verifyIssue } from '../scripts/calendar.mjs'

const key = randomBytes(32)
const now = Date.UTC(2026, 11, 17, 15)
const later = now + 3_600_000
const sign = text => createHmac('sha256', key).update(text).digest('base64url')
function request(at = later, issued = now, id = 'nice-a2') {
  const text = ['dictee-v1', id, issued, at].join('.')
  const body = '  ' + text + '.' + sign(text) + '\r\n'
  return { action: 'opened', issue: { title: 'Calendrier des dictées', state: 'open', number: 7, body } }
}
const command = (at, issued, id) => verifyIssue(request(at, issued, id), key, now)

test('only accepts a canonical, recent signed request for a safe lesson ID', () => {
  assert.deepEqual(command(), { id: 'nice-a2', issued: now, at: later })
  for (const id of ['constructor', 'prototype', '__proto__', 'x'.repeat(61), '', 'a.b', 'A', 'x\ny']) {
    assert.equal(command(later, now, id), null)
  }
  for (const at of ['01', '-1', '1e3', '2.5', NaN, 2, now - 86_400_001, Number.MAX_SAFE_INTEGER]) {
    assert.equal(command(at), null)
  }
  assert.equal(command(later, now - 86_400_001), null)
  assert.equal(command(later, now + 300_001), null)
  const event = request()
  assert.equal(verifyIssue(event, randomBytes(32), now), null)
  for (const changes of [
    { title: 'calendrier des dictées' }, { state: 'closed' }, { pull_request: {} }, { number: '../' },
    { body: event.issue.body.replace(String(later), '1') }, { body: event.issue.body + 'more' },
  ]) {
    assert.equal(verifyIssue({ ...event, issue: { ...event.issue, ...changes } }, key, now), null)
  }
})

test('a later signed cancellation survives replay and can be superseded', () => {
  const a = advance({}, command(), key, now).result
  assert.equal(advance(a, command(1), key, now), null)
  const b = advance(a, command(0, now + 1), key, now).result
  assert.deepEqual(b, { 'nice-a2': { issued: now + 1, at: 0 } })
  assert.equal(advance(b, command(), key, now), null)
  assert.equal(advance(b, null, key, later).changed, false)
  assert.equal(advance(b, command(later, now + 2), key, now).next, later)
})

test('release occurs at the deadline, never one millisecond earlier, and is irreversible', () => {
  const pending = advance({}, command(), key, now).result
  const before = advance(pending, null, key, later - 1)
  assert.deepEqual(before.result, { 'nice-a2': { issued: now, at: later } })
  assert.equal(before.changed, false)
  const published = advance(pending, null, key, later)
  assert.equal(published.next, Infinity)
  assert.equal(published.result['nice-a2'].key, sign('solution:nice-a2'))
  assert.equal(advance(published.result, command(0, now + 1), key, later), null)
  assert.equal(advance(published.result, null, key, later).changed, false)
  for (const at of [1, now - 60_000]) {
    assert.equal(advance({}, command(at), key, now).result['nice-a2'].key, sign('solution:nice-a2'))
  }
})

// Model the GitHub contents, issues and workflows endpoints without network access.
function mock(calendar = {}, active = false) {
  const db = { calendar, active, time: now, closed: false, writes: 0 }
  const contents = () => Buffer.from(JSON.stringify(db.calendar)).toString('base64')
  db.options = {
    key,
    now: () => db.time,
    wait: async ms => { db.time += ms },
    api: async (path, method = 'GET', body) => {
      if (path === '/contents/calendar.json?ref=calendar') return { sha: contents(), content: contents() }
      if (path === '/contents/calendar.json') {
        assert.equal(method, 'PUT')
        assert.equal(body.branch, 'calendar')
        db.beforeSave?.()
        if (body.sha !== contents()) throw Object.assign(new Error(), { status: 409 })
        db.calendar = JSON.parse(Buffer.from(body.content, 'base64').toString('utf8'))
        db.writes++
      } else if (path === '/actions/workflows/clock.yml') {
        return { state: db.active ? 'active' : 'disabled_manually' }
      } else if (/^\/actions\/workflows\/clock\.yml\/(enable|disable)$/.test(path)) {
        assert.equal(method, 'PUT')
        db.active = path.endsWith('enable')
        db.onSwitch?.()
      } else if (path === '/issues/7') {
        assert.equal(method, 'PATCH')
        assert.deepEqual(body, { state: 'closed' })
        db.closed = true
      } else assert.fail('Unexpected endpoint')
    },
  }
  return db
}

test('invalid request performs no API calls, valid one enables clock and closes the issue', async () => {
  const db = mock()
  assert.equal(await runCalendar({ ...db.options, event: request(), key: randomBytes(32), api: assert.fail }), false)
  assert.equal(await runCalendar({ ...db.options, event: request() }), true)
  assert.ok(db.active && db.closed)
  assert.equal(db.writes, 1)
  assert.deepEqual(db.calendar, { 'nice-a2': { issued: now, at: later } })
  assert.equal(await runCalendar({ ...db.options, event: request() }), false)
  db.time = later - 90_000
  await runCalendar(db.options)
  assert.ok(db.time >= later)
  assert.equal(db.calendar['nice-a2'].key, sign('solution:nice-a2'))
  assert.equal(db.active, false)
})

test('an edit during the wait or just before a write prevents stale publication', async () => {
  for (const trigger of ['wait', 'conflict']) {
    const db = mock({ nice: { issued: now, at: now + 1_000 } }, true)
    const cancel = () => { db.calendar.nice = { issued: now + 500, at: 0 } }
    if (trigger === 'wait') db.options.wait = async ms => { db.time += ms; cancel() }
    else db.beforeSave = cancel
    await runCalendar(db.options)
    assert.equal(db.writes, 0)
    assert.equal(db.active, false)
    assert.equal(db.calendar.nice.key, undefined)
  }
})

test('a new pending date arriving while the clock is disabled reactivates it', async () => {
  const db = mock({}, true)
  db.onSwitch = () => { db.calendar.nice = { issued: now, at: later } }
  await runCalendar(db.options)
  assert.equal(db.active, true)
  assert.equal(db.writes, 0)
})

test('a lost success response can be reconciled without reapplying a command', async () => {
  const db = mock()
  db.beforeSave = () => {
    assert.ok(db.active)
    db.calendar['nice-a2'] = { issued: now, at: later }
  }
  assert.equal(await runCalendar({ ...db.options, event: request() }), true)
  assert.equal(db.writes, 0)
  assert.ok(db.closed)
  assert.equal(await runCalendar({ ...db.options, event: request() }), false)
})

test('a failed clock activation leaves a future request uncommitted', async () => {
  const db = mock()
  const api = (path, method, body) => {
    if (path.endsWith('/enable')) throw new Error('Unavailable')
    return db.options.api(path, method, body)
  }
  await assert.rejects(runCalendar({ ...db.options, api, event: request() }), /Unavailable/)
  assert.equal(db.writes, 0)
  assert.equal(db.closed, false)
})
