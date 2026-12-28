import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBackup, parseData } from '../src/backup'
import { emptyData, event, finish, start } from '../src/time'
import type { Client, Data, Entry } from '../src/types'

const client: Client = {
  id: 'client-a',
  name: 'Éditions du Parc',
  color: 'peach',
  plan: 'monthly',
  allowanceMin: 600,
  carry: true,
  since: '2025-03',
  warnMin: 90,
  roundingMin: 15,
  archived: false,
}
const at = new Date('2026-03-07T08:30:00Z').getTime()
const entry: Entry = {
  id: 'work-1',
  clientId: client.id,
  start: at,
  seconds: 375,
  kind: 'call',
  subject: 'Demande de devis',
}
const original: Data = { ...emptyData(), clients: [client], entries: [entry] }

test('Round-trip an empty store and a complete export with an archived client and an unassigned call', () => {
  const snapshot = {
    ...original,
    clients: [{ ...client, archived: true }],
    pending: [{ id: 'p', start: at, seconds: 20, uncertain: true, timerId: entry.id }],
  }
  for (const data of [emptyData(), snapshot]) assert.deepEqual(parseBackup(JSON.stringify(data)), data)
})

test('Validate the full timer lifecycle on restart while rejecting in-progress imports', () => {
  const running = start(original, client.id, at)
  const call = event(running, { type: 'callStart', callId: 'abc', at: at + 2500.5, id: '01' })
  const interrupted = event(call, {
    type: 'callEnd',
    callId: 'abc',
    at: at + 72500.5,
    id: '02',
    unknownDuration: true,
  })
  const paused = event(interrupted, { type: 'pause', at: at + 73500.5, id: '03' })
  const resumed = event(paused, { type: 'resume', at: at + 103500.5, id: '04' })
  const solo = event(emptyData(), { type: 'callStart', callId: 'def', at, id: '05' })
  for (const data of [running, call, interrupted, paused, resumed, solo]) {
    const json = JSON.stringify(data)
    assert.deepEqual(parseData(json), data)
    assert.throws(() => parseBackup(json), /en cours/)
  }
  const done = finish(resumed, at + 105000)
  assert.deepEqual(parseBackup(JSON.stringify(done)), done)
})

test('Reject damaged or incompatible backup files and unsupported fields', () => {
  for (const json of [
    '',
    '{',
    '[]',
    'null',
    'true',
    '{"version":1}',
    JSON.stringify({ ...original, version: 2 }),
    JSON.stringify({ ...original, entries: null }),
    JSON.stringify({ ...original, issuer: ' ' }),
    JSON.stringify({ ...original, clients: [null] }),
    JSON.stringify({ ...original, entries: [null] }),
    JSON.stringify({ ...original, pending: [3] }),
    JSON.stringify({ ...original, ['__proto__']: { unsafe: true } }),
  ]) {
    assert.throws(() => parseBackup(json), /sauvegarde/)
  }
})

test('Validate all client and activity identifiers and package fields before replacing user data', () => {
  const badlyFormed: unknown[] = [
    { clients: [] },
    { clients: [client, client] },
    { clients: [client, { ...client, id: 'b', name: ' ÉDITIONS  du parc' }] },
    { clients: [{ ...client, since: '2025-13' }] },
    { clients: [{ ...client, allowanceMin: 0 }] },
    { clients: [{ ...client, carry: 1 }] },
    { clients: [{ ...client, plan: 'invalid' }] },
    { clients: [{ ...client, roundingMin: -5 }] },
    { clients: [{ ...client, warnMin: 99 }] },
    { entries: [entry, entry] },
    { entries: [{ ...entry, start: 'mars' }] },
    { entries: [{ ...entry, seconds: 0 }] },
    { entries: [{ ...entry, seconds: 1.5 }] },
    { entries: [{ ...entry, subject: 'a'.repeat(281) }] },
    { entries: [{ ...entry, clientId: entry.id }] },
    { pending: [{ start: at, id: entry.id, seconds: 30 }] },
    { pending: [{ start: at, id: 'pending', seconds: 30, uncertain: 'oui' }] },
  ]
  for (const extra of badlyFormed) {
    assert.throws(() => parseData(JSON.stringify(Object.assign({}, original, extra))), /sauvegarde/)
  }
})

test('Do not resume an invalid timer or an unrecoverable call', () => {
  const data = start(original, client.id, at)
  for (const extra of [
    { pausedAt: at },
    { runningSince: null },
    { elapsedMs: -5 },
    { clientId: 'unknown' },
    { runningSince: null, pausedAt: at, reason: 'call' },
  ]) {
    assert.throws(() => parseData(JSON.stringify({ ...data, timer: { ...data.timer, ...extra } })))
  }
  assert.throws(() => parseData(JSON.stringify({ ...data, call: { ids: [], start: at } })))
})
