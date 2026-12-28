import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseBackup, parseData } from '../src/backup'
import {
  classify,
  correct,
  elapsed,
  elapsedMs,
  emptyData,
  event,
  finish,
  pause,
  resume,
  start,
} from '../src/time'
import type { Client, Data, Entry, Interruption } from '../src/types'

const at = (seconds: number) => Date.UTC(2026, 0, 28, 9) + seconds * 1000
const reload = (d: Data) => parseData(JSON.stringify(d))

function initial(): Data {
  const account: Client = {
    id: 'a',
    name: 'Cabinet',
    color: 'mint',
    plan: 'hourly',
    allowanceMin: 0,
    carry: false,
    since: '2026-01',
    warnMin: 0,
    roundingMin: 0,
    archived: false,
  }
  return {
    ...emptyData(),
    clients: [
      account,
      { ...account, id: 'b', name: 'Atelier' },
      { ...account, id: 'c', name: 'Archives', archived: true },
    ],
  }
}

function answer(d: Data, seconds: number, callId = 'c1') {
  return event(d, { id: 'in-' + callId, type: 'callStart', at: at(seconds), callId })
}

function hangUp(d: Data, seconds: number, callId = 'c1', unknownDuration = false) {
  return event(d, { id: 'out-' + callId, type: 'callEnd', at: at(seconds), callId, unknownDuration })
}

function callForB(gap: Interruption): Entry {
  return { id: gap.id, clientId: 'b', subject: '', kind: 'call', start: gap.start, seconds: gap.seconds }
}

test('Starting requires one active client and only one clock can run', () => {
  const d = initial()
  assert.equal(start(d, 'absent', at(0)), d)
  assert.equal(start(d, 'c', at(0)), d)
  const work = start(d, 'a', at(0))
  assert.equal(start(work, 'b', at(60)), work)
  const paused = pause(work, at(60), 'manual')
  assert.equal(start(paused, 'b', at(90)), paused)
  assert.equal(d.timer, null)
})

test('Pausing preserves fractional seconds and manual breaks create no pending call', () => {
  const work = start(initial(), 'a', at(0))
  const paused = reload(pause(work, at(40.875), 'manual'))
  assert.equal(elapsedMs(paused.timer!, at(60)), 40875)
  assert.equal(pause(paused, at(70), 'manual'), paused)
  assert.equal(resume(paused, at(40)), paused)
  const resumed = resume(paused, at(100))
  assert.equal(resume(resumed, at(101)), resumed)
  assert.equal(elapsed(resumed.timer!, at(100.125)), 41)
  const saved = finish(resumed, at(100.125))
  assert.equal(saved.timer, null)
  assert.equal(saved.entries[0].seconds, 41)
  assert.equal(saved.pending.length, 0)
  assert.equal(finish(saved, at(110)), saved)
})

test('A 12-minute call for B splits 45 minutes into 33 for A and 12 for B across reloads', () => {
  const work = start(initial(), 'a', at(0))
  const onCall = reload(answer(work, 600))
  assert.equal(onCall.timer!.reason, 'call')
  assert.equal(elapsed(onCall.timer!, at(1200)), 600)
  assert.equal(resume(onCall, at(1200)), onCall)
  assert.equal(finish(onCall, at(1200)), onCall)
  assert.throws(() => parseBackup(JSON.stringify(onCall)))
  const resumed = reload(hangUp(onCall, 1320))
  assert.equal(resumed.timer!.runningSince, at(1320))
  assert.equal(resumed.call, null)
  const [gap] = resumed.pending
  assert.equal(gap.start, at(600))
  assert.equal(gap.seconds, 720)
  const logged = classify(resumed, gap, callForB(gap), 720)
  assert.equal(classify(logged, gap, callForB(gap), 720), logged)
  const saved = finish(logged, at(2700))
  assert.deepEqual(
    saved.entries.map((e) => [e.clientId, e.kind, e.seconds]),
    [
      ['a', 'work', 1980],
      ['b', 'call', 720],
    ],
  )
  assert.equal(saved.pending.length, 0)
  assert.deepEqual(parseBackup(JSON.stringify(saved)), saved)
})

test('A personal call subtracts the interruption without leaving call details', () => {
  const interrupted = hangUp(answer(start(initial(), 'a', at(0)), 30), 90)
  const done = finish(classify(interrupted, interrupted.pending[0], null, 60), at(180))
  assert.equal(done.entries.length, 1)
  assert.equal(done.entries[0].seconds, 120)
  assert.equal(done.pending.length, 0)
  assert.equal(done.call, null)
  assert.deepEqual(reload(done), done)
})

test('Overlapping calls, repeated callbacks and unrelated hang-ups count a single interval', () => {
  const first = answer(start(initial(), 'a', at(0)), 30)
  assert.equal(answer(first, 31), first)
  assert.equal(hangUp(first, 35, 'other'), first)
  const overlapping = answer(first, 50, 'c2')
  const stillPaused = hangUp(overlapping, 60)
  assert.equal(stillPaused.timer!.reason, 'call')
  assert.equal(stillPaused.pending.length, 0)
  const last = hangUp(stillPaused, 120, 'c2')
  assert.equal(hangUp(last, 121, 'c2'), last)
  assert.deepEqual(
    last.pending.map((g) => g.seconds),
    [90],
  )
  assert.equal(elapsed(last.timer!, at(130)), 40)
})

test('Independent calls are assignable without a timer, even after backup restoration', () => {
  const idle = answer(initial(), 10)
  assert.equal(start(idle, 'a', at(20)), idle)
  const saved = parseBackup(JSON.stringify(hangUp(idle, 80)))
  const [gap] = saved.pending
  assert.equal(gap.timerId, undefined)
  const assigned = classify(saved, gap, callForB(gap), 70)
  assert.equal(assigned.timer, null)
  assert.equal(assigned.entries[0].seconds, 70)
  assert.equal(assigned.pending.length, 0)
})

test('A timed outgoing call includes time on hold and never generates a second call', () => {
  const dialling = start(initial(), 'a', at(0), 'call')
  const held = answer(dialling, 30)
  const saved = finish(hangUp(held, 1000), at(1010))
  assert.equal(saved.entries[0].kind, 'call')
  assert.equal(saved.entries[0].seconds, 1010)
  assert.equal(saved.pending.length, 0)
})

test('Lock Screen actions ignore stale timers and one manual interruption produces one gap', () => {
  const running = start(initial(), 'a', at(0))
  const timerId = running.timer!.id
  const stop = { type: 'pause', at: at(30), id: 'pause', timerId } as const
  assert.equal(event(running, { ...stop, timerId: 'previous' }), running)
  const paused = event(running, stop)
  const observed = hangUp(answer(paused, 32), 75)
  assert.equal(observed.pending.length, 0)
  const play = { type: 'resume', at: at(80), id: 'play', timerId } as const
  const resumed = reload(event(observed, play))
  assert.equal(event(resumed, play), resumed)
  assert.deepEqual(
    resumed.pending.map((g) => g.seconds),
    [50],
  )
  assert.equal(elapsed(resumed.timer!, at(90)), 40)
  const nextClient = start(finish(resumed, at(90)), 'b', at(100))
  assert.equal(event(nextClient, stop), nextClient)
})

test('Ending directly during an interruption leaves one assignable gap', () => {
  const work = pause(start(initial(), 'a', at(0)), at(30), 'break')
  const recorded = finish(work, at(100))
  assert.equal(recorded.entries[0].seconds, 30)
  assert.equal(recorded.pending[0].timerId, recorded.entries[0].id)
  assert.equal(recorded.pending[0].seconds, 70)
  assert.equal(recorded.timer, null)
})

test('A call during a manual pause does not automatically resume paused work', () => {
  const paused = pause(start(initial(), 'a', at(0)), at(30), 'manual')
  const connected = answer(paused, 50)
  assert.equal(resume(connected, at(55)), connected)
  const after = reload(hangUp(connected, 110))
  assert.equal(after.timer!.reason, 'manual')
  assert.equal(elapsed(after.timer!, at(200)), 30)
  assert.equal(after.pending[0].timerId, undefined)
  assert.equal(after.pending[0].seconds, 60)
})

test('A shorter confirmed interruption credits the running timer or its saved entry exactly once', () => {
  const d = hangUp(answer(start(initial(), 'a', at(0)), 100), 200, 'c1', true)
  const [gap] = d.pending
  assert.equal(gap.uncertain, true)
  const before = finish(classify(d, gap, callForB(gap), 60, true), at(240))
  const saved = parseBackup(JSON.stringify(finish(d, at(240))))
  const after = classify(saved, gap, callForB(gap), 60, true)
  for (const result of [before, after]) {
    assert.equal(result.entries.find((e) => e.clientId === 'a')!.seconds, 180)
    assert.equal(result.entries.find((e) => e.clientId === 'b')!.seconds, 60)
    assert.equal(classify(result, gap, null, 60), result)
  }
})

test('Retroactive deduction preserves running or paused state and cannot overdraw an entry', () => {
  const d = start(initial(), 'a', at(0))
  const id = d.timer!.id
  for (const invalid of [-1, 0, 0.1, 100, 101, NaN]) assert.equal(correct(d, id, invalid, at(100)), d)
  assert.equal(correct(d, id, 100, at(100.99)), d)
  assert.equal(elapsed(correct(d, id, 99, at(100)).timer!, at(100)), 1)
  const running = reload(correct(d, id, 40, at(100)))
  assert.equal(elapsed(running.timer!, at(110)), 70)
  const paused = reload(correct(pause(d, at(100), 'manual'), id, 40, at(150)))
  assert.equal(elapsed(paused.timer!, at(200)), 60)
  assert.equal(paused.pending[0].start, at(60))
  const saved = finish(d, at(100))
  assert.equal(correct(saved, id, 100, at(200)), saved)
  const corrected = parseBackup(JSON.stringify(correct(saved, id, 40, at(200))))
  const [gap] = corrected.pending
  assert.equal(gap.start, at(60))
  const reallocated = classify(corrected, gap, callForB(gap), 40)
  assert.deepEqual(
    reallocated.entries.map((e) => [e.clientId, e.seconds]),
    [
      ['b', 40],
      ['a', 60],
    ],
  )
  assert.equal(saved.entries[0].seconds, 100)
})

test('An interruption cannot be reallocated for longer than its original deduction', () => {
  const d = hangUp(answer(start(initial(), 'a', at(0)), 100), 200, 'c1', true)
  const [gap] = d.pending
  for (const invalid of [-1, 0, 0.1, 101, NaN, Infinity]) {
    assert.equal(classify(d, gap, callForB(gap), invalid), d)
  }
  const personal = classify(d, gap, null, 25, true)
  assert.equal(personal.pending.length, 0)
  assert.equal(elapsed(personal.timer!, at(240)), 215)
  assert.equal(personal.entries.length, 0)
})

test('Late classification of a prior client interruption leaves a newer timer untouched', () => {
  const d = hangUp(answer(start(initial(), 'a', at(0)), 100), 200, 'c1', true)
  const saved = finish(d, at(250))
  const otherClient = start(saved, 'b', at(260))
  const confirmed = classify(otherClient, d.pending[0], null, 45, true)
  assert.equal(confirmed.entries[0].seconds, 205)
  assert.equal(confirmed.timer, otherClient.timer)
  assert.equal(elapsed(confirmed.timer!, at(300)), 40)
  assert.equal(confirmed.pending.length, 0)
})

test('Unobserved time after a call is credited only after explicit confirmation', () => {
  const d = hangUp(answer(start(initial(), 'a', at(0)), 100), 7300, 'c1', true)
  const [gap] = d.pending
  const discarded = classify(d, gap, null, 90)
  assert.equal(elapsed(discarded.timer!, at(7300)), 100)
  assert.equal(discarded.entries.length, 0)
  const restored = classify(d, gap, null, 90, true)
  assert.equal(elapsed(restored.timer!, at(7300)), 7210)
})
