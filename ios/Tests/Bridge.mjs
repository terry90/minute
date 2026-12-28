import assert from 'node:assert/strict'
import { test } from 'node:test'
import { devices, expect, webkit } from '@playwright/test'

test('offline iPhone bundle applies call and Lock Screen events exactly once across reloads', async (t) => {
  const browser = await webkit.launch()
  t.after(() => browser.close())
  const page = await browser.newPage({ ...devices['iPhone 14'], locale: 'fr-FR', offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (request) => {
    if (/^https?:/.test(request.url())) errors.push(request.url())
  })
  const start = Date.parse('2026-02-14T09:00:00Z')
  await page.clock.setFixedTime(start + 300000)
  const client = {
    id: 'a',
    name: 'Agence Églantine',
    color: 'mint',
    plan: 'hourly',
    allowanceMin: 0,
    carry: false,
    since: '2026-01',
    warnMin: 0,
    roundingMin: 0,
    archived: false,
  }
  const second = { ...client, id: 'b', name: 'Les Érables', color: 'peach' }
  let pdf
  let saved = {
    version: 1,
    issuer: 'Camille',
    clients: [client, second],
    entries: [],
    call: null,
    pending: [],
    timer: {
      id: 'timer',
      clientId: client.id,
      startedAt: start,
      elapsedMs: 0,
      runningSince: start,
      pausedAt: null,
      reason: null,
      subject: '',
      kind: 'work',
    },
  }
  let events = [
    { type: 'callStart', id: '1', callId: 'c', at: start + 60000 },
    { type: 'callEnd', id: '2', callId: 'c', at: start + 180000 },
  ]
  const acknowledgements = []
  const initial = events.slice()
  let delayed = true
  await page.exposeFunction('minuteMessage', (message) => {
    switch (message.op) {
      case 'load':
        return { data: JSON.stringify(saved), events }
      case 'events':
        if (!delayed) return events
        delayed = false
        return initial
      case 'save':
        if (message.ack.length) acknowledgements.push(message.ack)
        saved = JSON.parse(message.data)
        events = events.filter((e) => !message.ack.includes(e.id))
        return true
      case 'share':
        pdf = message
        return true
      default:
        throw new Error(message.op)
    }
  })
  await page.addInitScript(() => {
    window.webkit = { messageHandlers: { minute: { postMessage: window.minuteMessage } } }
  })

  await page.goto(new URL('../../dist/index.html', import.meta.url).href)
  await expect.poll(() => !delayed && events.length === 0).toBe(true)
  assert.equal(saved.timer.elapsedMs, 60000)
  assert.equal(saved.timer.runningSince, start + 180000)
  assert.deepEqual(
    saved.pending.map((e) => e.seconds),
    [120],
  )

  events = [
    { type: 'pause', id: '3', timerId: 'timer', at: start + 240000 },
    { type: 'resume', id: '4', timerId: 'timer', at: start + 270000 },
  ]
  await page.evaluate(() => window.dispatchEvent(new Event('minute-events')))
  await expect.poll(() => events.length).toBe(0)
  assert.equal(saved.timer.elapsedMs, 120000)
  assert.equal(saved.timer.runningSince, start + 270000)
  await page.reload()
  const personal = page.getByRole('button', { name: /Personnel/ })
  await expect(personal).toBeVisible()
  assert.deepEqual(
    saved.pending.map((e) => e.seconds),
    [120, 30],
  )
  await personal.click()
  await expect.poll(() => saved.pending.length).toBe(1)
  assert.equal(saved.entries.length, 0)
  await page.getByRole('button', { name: /Les Érables/ }).click()
  await page.getByLabel('Objet', { exact: true }).fill('Demande de devis')
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click()
  await expect.poll(() => saved.entries[0]?.subject).toBe('Demande de devis')
  assert.equal(saved.timer.clientId, 'a')
  assert.equal(saved.pending.length, 0)
  assert.equal(saved.entries.length, 1)
  assert.equal(saved.entries[0].clientId, 'b')
  assert.equal(saved.entries[0].seconds, 30)
  await page.getByRole('button', { name: 'Rapports' }).click()
  await page.getByLabel('Client du rapport').selectOption('b')
  await page.getByRole('button', { name: 'Aperçu du PDF' }).click()
  await page.getByRole('button', { name: 'Partager le PDF' }).click()
  await expect.poll(() => pdf?.name).toMatch(/\.pdf$/)
  assert.equal(Buffer.from(pdf.base64, 'base64').subarray(0, 5).toString(), '%PDF-')
  assert.deepEqual(acknowledgements, [
    ['1', '2'],
    ['3', '4'],
  ])
  assert.deepEqual(errors, [])
})
