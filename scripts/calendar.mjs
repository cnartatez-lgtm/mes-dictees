import { createHmac, timingSafeEqual } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { pathToFileURL } from 'node:url'

const REPO = 'cnartatez-lgtm/mes-dictees'
const FILE = '/contents/calendar.json'
const CLOCK = '/actions/workflows/clock.yml'
const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
const validId = id => /^[a-z0-9-]{1,60}$/.test(id) && !['constructor', 'prototype'].includes(id)
const validTime = n => Number.isSafeInteger(n) && n >= 0 && n <= 8_640_000_000_000_000
const mac = (key, text) => createHmac('sha256', key).update(text).digest('base64url')

export function verifyIssue(event, key, now) {
  const issue = event?.issue
  if (event?.action !== 'opened' || issue?.state !== 'open' || issue.pull_request ||
      issue.title !== 'Calendrier des dictées' || typeof issue.body !== 'string' ||
      !Number.isSafeInteger(issue.number) || issue.number < 1) return null

  const body = issue.body.trim()
  if (body.length > 150) return null
  const parts = body.split('.')
  const [version, id, issuedText, atText, signature] = parts
  if (parts.length !== 5 || version !== 'dictee-v1' || !validId(id) ||
      !/^[A-Za-z0-9_-]{43}$/.test(signature)) return null
  const issued = Number(issuedText)
  const at = Number(atText)
  if (!validTime(issued) || String(issued) !== issuedText || issued < now - DAY ||
      issued > now + 5 * MINUTE || !validTime(at) || String(at) !== atText ||
      (at > 1 && at < now - DAY)) return null
  const expected = mac(key, parts.slice(0, 4).join('.'))
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null
  return { id, issued, at }
}

// Keep cancellations in the ledger so a copied, older issue cannot undo them.
export function advance(calendar, command, key, now) {
  if (!calendar || typeof calendar !== 'object' || Array.isArray(calendar)) throw new Error('Invalid calendar')
  for (const [id, row] of Object.entries(calendar)) {
    if (!validId(id) || !validTime(row?.issued) || !validTime(row.at) ||
        ('key' in row && !/^[A-Za-z0-9_-]{43}$/.test(row.key))) throw new Error('Invalid entry')
  }
  const result = { ...calendar }
  if (command) {
    const { id, issued, at } = command
    const previous = result[id]
    if (previous && (previous.key || previous.issued >= issued)) return null
    result[id] = { issued, at }
  }
  let changed = Boolean(command)
  let next = Infinity
  for (const [id, row] of Object.entries(result)) {
    if (row.at === 0 || row.key) continue
    if (row.at > now) {
      next = Math.min(next, row.at)
    } else {
      result[id] = { ...row, key: mac(key, 'solution:' + id) }
      changed = true
    }
  }
  return { result, changed, next }
}

function github(token) {
  return async (path, method = 'GET', body) => {
    for (let attempt = 0; ; attempt++) {
      const response = await fetch('https://api.github.com/repos/' + REPO + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(15_000),
        headers: {
          Authorization: 'Bearer ' + token,
          Accept: 'application/vnd.github+json',
          'Content-Type': 'application/json',
          'X-GitHub-Api-Version': '2026-03-10',
        },
        body: JSON.stringify(body),
      }).catch(() => null)
      if (response?.ok) return response.status === 204 ? null : response.json()
      const status = response?.status || 0
      if (attempt >= 2 || (status && status < 500 && status !== 429)) {
        throw Object.assign(new Error('GitHub API'), { status })
      }
      await sleep(1000 * (2 ** attempt))
    }
  }
}

export async function runCalendar({ api, key, event, now = Date.now, wait = sleep }) {
  const deadline = now() + 10 * MINUTE
  let command = event ? verifyIssue(event, key, now()) : null
  if (event && !command) return false
  let closeIssue = Boolean(command)
  let writeAttempted = false
  for (let attempt = 0; attempt < 12; attempt++) {
    const { content, sha } = await api(FILE + '?ref=calendar')
    if (!sha || !content) throw new Error('Missing calendar')
    const calendar = JSON.parse(Buffer.from(content, 'base64').toString('utf8'))
    // A timed-out PUT can have succeeded before its retry reported a conflict.
    // Only resume a write from this run. An unrelated replay still fails.
    if (command && writeAttempted && calendar[command.id]?.issued === command.issued &&
        calendar[command.id].at === command.at) command = null
    const update = advance(calendar, command, key, now())
    if (!update) return false
    const { result, changed, next } = update
    if (changed) {
      // Arm the clock before persisting a future request. If scheduling is not
      // available, the teacher can retry without consuming the signed request.
      if (command && command.at > now() && (await api(CLOCK)).state !== 'active') {
        await api(CLOCK + '/enable', 'PUT')
      }
      try {
        // The blob SHA prevents a concurrent issue or clock tick from being lost.
        writeAttempted = true
        await api(FILE, 'PUT', {
          branch: 'calendar', sha, message: 'Mettre à jour le calendrier des corrections',
          content: Buffer.from(JSON.stringify(result, null, 2) + '\n').toString('base64'),
        })
        command = null
      } catch (error) {
        if (![409, 422].includes(error.status)) throw error
        await wait(300 * (attempt + 1))
      }
      continue
    }

    // Always read again after switching the clock. A teacher may have requested
    // a new date while another run was disabling an apparently idle workflow.
    const active = (await api(CLOCK)).state === 'active'
    if (active !== Number.isFinite(next)) {
      await api(CLOCK + (active ? '/disable' : '/enable'), 'PUT')
      await wait(500)
      continue
    }
    if (closeIssue) {
      await api('/issues/' + event.issue.number, 'PATCH', { state: 'closed' })
      closeIssue = false
    }
    if (next > deadline) return true
    // Sleep only within this run's ten-minute window. Never reuse the previous
    // snapshot after waiting, as the teacher may have cancelled the release.
    await wait(Math.max(0, next - now()))
  }
  throw new Error('Concurrent calendar changes')
}

async function main() {
  const env = process.env
  const key = Buffer.from(env.CALENDAR_KEY || '', 'base64url')
  if (key.length !== 32 || key.toString('base64url') !== env.CALENDAR_KEY ||
      !env.GITHUB_TOKEN || env.GITHUB_REPOSITORY !== REPO || env.GITHUB_REF !== 'refs/heads/main') {
    throw new Error('Invalid configuration')
  }
  let event
  if (env.GITHUB_EVENT_NAME === 'issues') {
    event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH, 'utf8'))
    if (!event) throw new Error('Missing event')
  } else if (!['schedule', 'workflow_dispatch'].includes(env.GITHUB_EVENT_NAME)) {
    throw new Error('Unexpected trigger')
  }
  const ok = await runCalendar({ api: github(env.GITHUB_TOKEN), key, event })
  console.log(ok ? 'Calendrier vérifié.' : 'Demande non applicable.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    // GitHub errors and malformed issue bodies may contain untrusted text.
    const status = Number.isInteger(error.status) ? ' (HTTP ' + error.status + ')' : ''
    console.error('Échec de la mise à jour du calendrier' + status + '.')
    process.exitCode = 1
  })
}
