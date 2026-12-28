import { test } from 'node:test'
import assert from 'node:assert/strict'
import { balance, entriesWithTimer, reportSeconds } from '../src/balance'
import { emptyData, finish, pause, start } from '../src/time'
import type { Client, Entry } from '../src/types'

const account: Client = {
  id: 'cabinet',
  name: 'Cabinet',
  color: 'mint',
  plan: 'monthly',
  allowanceMin: 600,
  carry: false,
  since: '2025-12',
  warnMin: 90,
  roundingMin: 0,
  archived: false,
}

function work(month: string, seconds: number, clientId = account.id): Entry {
  return {
    id: month,
    clientId,
    start: new Date(month + '-01T00:00:00').getTime(),
    seconds,
    subject: 'Suivi',
    kind: 'work',
  }
}

const dec = '2025-12'
const jan = '2026-01'
const hour = 3600
const ten = hour * 10

test('No balance before a contract starts or for hourly clients', () => {
  assert.equal(balance(account, [], '2025-11'), null)
  assert.equal(balance({ ...account, plan: 'hourly' }, [], jan), null)
})

test('Month boundary, 8h30 elapsed and inclusive 1h30 warning on a 10h package', () => {
  const entries = [
    work(dec, ten),
    work(jan, hour * 8),
    work(jan, hour / 2),
    work(jan, ten, 'autre'),
    work('2026-02', ten),
  ]
  assert.deepEqual(balance(account, entries, jan), {
    used: hour * 8.5,
    available: ten,
    remaining: hour * 1.5,
    low: true,
  })
})

test('Monthly unused hours accumulate across empty months but deficits expire', () => {
  const monthly = { ...account, carry: true }
  assert.equal(balance(monthly, [], dec)?.available, ten)
  assert.equal(balance(monthly, [], jan)?.available, 2 * ten)
  const entries = [work('2026-03', hour * 4), work(jan, ten * 3), work(dec, hour * 2)]
  assert.deepEqual(balance(monthly, entries, '2026-03'), {
    used: hour * 4,
    available: ten * 2,
    remaining: hour * 16,
    low: false,
  })
  assert.equal(balance(monthly, entries, jan)?.remaining, -12 * hour)
  entries[1].seconds = 14 * hour
  assert.equal(balance(monthly, entries, '2026-03')?.available, 24 * hour)
})

test('Prepaid balance spans months, excluding other contracts and future sessions', () => {
  const prepaid: Client = { ...account, plan: 'prepaid', carry: true, archived: true }
  const entries = [
    work(dec, hour * 8),
    work(jan, hour * 3),
    work('2025-11', hour * 10),
    work('2026-02', hour),
    work(jan, hour, 'other'),
  ]
  assert.deepEqual(balance(prepaid, entries, jan), {
    used: hour * 11,
    available: ten,
    remaining: -hour,
    low: true,
  })
  entries.pop()
  entries.splice(1, 1)
  assert.equal(balance(prepaid, entries, '2026-02')?.remaining, hour)
})

test('Rounding for reports never increases package consumption', () => {
  const entry = work(jan, 601)
  const rounded = { ...account, roundingMin: 10 }
  assert.equal(reportSeconds(account, entry), 601)
  assert.equal(reportSeconds(rounded, entry), 1200)
  assert.equal(reportSeconds(rounded, work(jan, 600)), 600)
  assert.equal(balance(rounded, [entry], jan)?.used, 601)
  assert.equal(entry.seconds, 601)
})

test('After edits, transfers and deletions a past session affects the correct package', () => {
  const monthly = { ...account, carry: true }
  const previous = work(dec, hour)
  assert.equal(balance(monthly, [previous], jan)?.remaining, 19 * hour)
  previous.start = work('2025-11', hour).start
  assert.equal(balance(monthly, [previous], jan)?.remaining, 20 * hour)
  previous.start = work(dec, hour).start
  previous.clientId = 'elsewhere'
  assert.equal(balance(monthly, [previous], jan)?.remaining, 20 * hour)
  assert.equal(balance(monthly, [], jan)?.remaining, 20 * hour)
})

test('A small unused package starts clear and an exhausted balance always shows a warning', () => {
  const small = { ...account, allowanceMin: 60 }
  assert.equal(balance(small, [], dec)?.low, false)
  const warnAtZero = { ...small, warnMin: 0 }
  assert.equal(balance(warnAtZero, [work(dec, hour - 1)], dec)?.low, false)
  assert.equal(balance(warnAtZero, [work(dec, hour)], dec)?.low, true)
  assert.equal(balance(warnAtZero, [work(dec, hour + 1)], dec)?.low, true)
})

test('Live usage reflects pause and stop without duplicating the active session', () => {
  const now = new Date('2026-01-03T08:00:00').getTime()
  const data = { ...emptyData(), clients: [account], entries: [work(jan, 8 * hour)] }
  const running = start(data, account.id, now)
  const later = now + 30 * 60 * 1000
  const preview = entriesWithTimer(running, later)
  assert.equal(balance(account, preview, jan)?.low, true)
  assert.equal(running.entries.length, 1)
  const paused = pause(running, later, 'manual')
  const after = later + hour * 1000
  assert.deepEqual(entriesWithTimer(paused, after), preview)
  const done = finish(paused, after)
  assert.equal(entriesWithTimer(done, after), done.entries)
  assert.equal(balance(account, done.entries, jan)?.used, hour * 8.5)
})
