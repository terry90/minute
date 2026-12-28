import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inflateSync } from 'node:zlib'
import { prepareReport, renderReport } from '../src/pdf'
import type { Client, Entry } from '../src/types'

const client: Client = {
  id: 'a',
  name: 'Édith & Associés',
  color: 'mint',
  plan: 'hourly',
  roundingMin: 0,
  allowanceMin: 0,
  warnMin: 0,
  since: '2026-01',
  carry: false,
  archived: false,
}
const entries: Entry[] = [
  {
    id: 'x',
    clientId: 'b',
    start: new Date(2026, 0, 3).getTime(),
    seconds: 400,
    subject: 'Secret',
    kind: 'work',
  },
  {
    id: 'z',
    clientId: 'a',
    start: new Date(2026, 1, 1).getTime(),
    seconds: 200,
    subject: 'Février',
    kind: 'work',
  },
  {
    id: 'a2',
    clientId: 'a',
    start: new Date(2026, 0, 31, 23, 58).getTime(),
    seconds: 76,
    subject: 'Net-Entreprises',
    kind: 'work',
  },
  {
    id: 'a1',
    clientId: 'a',
    start: new Date(2026, 0, 31, 8).getTime(),
    seconds: 160,
    subject: 'Mutuelle',
    kind: 'call',
  },
  {
    id: 'a0',
    clientId: 'a',
    start: new Date(2026, 0, 1).getTime(),
    seconds: 4,
    subject: 'Relance',
    kind: 'work',
  },
]

function pageText(bytes: Uint8Array) {
  const raw = Buffer.from(bytes).toString('latin1')
  return Array.from(raw.matchAll(/\nstream\n([\s\S]*?)\nendstream/g), (match) =>
    inflateSync(Buffer.from(match[1], 'latin1')).toString('latin1'),
  )
}

test('the exported PDF contains only the requested client, local month and completed hours', () => {
  const report = prepareReport(client, entries, '2026-01', 'sessions', 'Camille')
  assert.deepEqual(
    report.sessions.map((e) => e.id),
    ['a0', 'a1', 'a2'],
  )
  assert.equal(report.rows.length, 3)
  assert.equal(report.seconds, 240)
  const { bytes, name } = renderReport(report)
  assert.equal(name, 'Releve-Edith-Associes-2026-01.pdf')
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), '%PDF-')
  const [text] = pageText(bytes)
  assert.match(text, /Édith & Associés/)
  assert.match(text, /Camille/)
  assert.match(text, /4 min/)
  assert.match(text, /Relance[\s\S]+Appel · Mutuelle[\s\S]+Net-Entreprises/)
  assert.doesNotMatch(text, /Secret|Février/)
})

test('per-client rounding precedes grouping by day and preserves actual seconds', () => {
  const report = prepareReport({ ...client, roundingMin: 5 }, entries, '2026-01', 'days', 'Camille')
  assert.equal(report.actual, 240)
  assert.equal(report.seconds, 900)
  assert.deepEqual(
    report.rows.map((r) => [r.date, r.seconds]),
    [
      ['2026-01-01', 300],
      ['2026-01-31', 600],
    ],
  )
  assert.deepEqual(report.rows[1].subjects, ['Appel · Mutuelle', 'Net-Entreprises'])
  assert.equal(entries[3].seconds, 160)
  const [text] = pageText(renderReport(report).bytes)
  assert.match(text, /Arrondi par activité/)
  assert.match(text, /15 min/)
})

test('an empty report or blank subject cannot be shared accidentally', () => {
  const blank = prepareReport(client, [{ ...entries[2], subject: '   ' }], '2026-01', 'days', 'Camille')
  assert.equal(blank.incomplete.length, 1)
  assert.throws(() => renderReport(blank), /objets/)
  assert.throws(
    () => renderReport(prepareReport(client, entries, '2025-12', 'sessions', 'Camille')),
    /Aucune/,
  )
})

test('a single grouped day can span pages without losing lines or duplicating totals', () => {
  const long = Array.from({ length: 60 }, (_, i) => ({
    ...entries[2],
    id: String(i),
    subject: 'Rappel-' + i + ' ' + 'W'.repeat(90),
  }))
  const report = prepareReport({ ...client, name: 'W'.repeat(80) }, long, '2026-01', 'days', 'A'.repeat(80))
  const { pages, bytes } = renderReport(report)
  const texts = pageText(bytes)
  assert.ok(pages.length > 3)
  assert.equal(pages.length, texts.length)
  assert.equal(texts.join(' ').match(/Rappel-\d+/g)?.length, 60)
  assert.equal(texts.join(' ').match(/1 h 16/g)?.length, pages.length + 1)
  for (const [i, page] of pages.entries()) {
    assert.ok(texts[i].includes('Page ' + (i + 1) + ' / ' + pages.length))
    assert.ok(page.every((element) => element.y <= 803))
  }
})
