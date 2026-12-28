import { jsPDF } from 'jspdf'
import { reportSeconds } from './balance'
import { dateKey, duration, monthKey, monthLabel } from './format'
import type { Client, Entry } from './types'

export type Grouping = 'sessions' | 'days'

export interface ReportRow {
  date: string
  subjects: string[]
  seconds: number
  sessions: Entry[]
}

export function prepareReport(
  client: Client,
  entries: Entry[],
  month: string,
  grouping: Grouping,
  issuer: string,
) {
  const sessions = entries
    .filter((entry) => entry.clientId === client.id && monthKey(entry.start) === month)
    .sort((a, b) => a.start - b.start)
  const rows: ReportRow[] = []
  let seconds = 0
  let actual = 0
  for (const entry of sessions) {
    const date = dateKey(entry.start)
    if (grouping === 'sessions' || rows.at(-1)?.date !== date) {
      rows.push({ date, subjects: [], seconds: 0, sessions: [] })
    }
    const row = rows.at(-1)!
    const counted = reportSeconds(client, entry)
    row.sessions.push(entry)
    const subject = clean(entry.subject)
    const labelCall = entry.kind === 'call' && !/^appels?\b/i.test(subject)
    row.subjects.push(labelCall ? 'Appel · ' + subject : subject)
    row.seconds += counted
    seconds += counted
    actual += entry.seconds
  }
  return {
    client,
    month,
    issuer: issuer.trim(),
    rows,
    sessions,
    grouping,
    actual,
    seconds,
    incomplete: sessions.filter((entry) => !clean(entry.subject)),
  }
}

export type Report = ReturnType<typeof prepareReport>

type Label = {
  kind: 'label'
  text: string
  size: number
  bold: boolean
  x: number
  y: number
  color: string
  end: boolean
}
type Box = { kind: 'box'; x: number; y: number; w: number; h: number; color: string; radius: number }
type Dot = { kind: 'dot'; x: number; y: number; radius: number; color: string }
export type Page = (Label | Box | Dot)[]

const ink = '#142f2b'
const green = '#006451'
const pale = '#e2f5eb'
const muted = '#506962'
const line = '#d7e2dc'
const edge = 48
const right = 547
const tableEnd = 764
const dateFormatter = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' })

export function rowDate(row: ReportRow) {
  return dateFormatter.format(row.sessions[0].start)
}

function clean(s: string) {
  return s
    .normalize('NFC')
    .replace(/[\p{Cc}\s]+/gu, ' ')
    .trim()
}

const standardText = /^[\x20-\x7e\xa0-\xffŒœŠšŸŽžƒˆ˜–‘’‚“”„†‡•…‰‹›€™]*$/u

function paintUnicode(doc: jsPDF, label: Label) {
  const scale = 3
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Impossible de préparer le texte du relevé.')
  const font = (label.bold ? 'bold ' : '') + label.size * scale + 'px Arial, sans-serif'
  context.font = font
  canvas.width = Math.ceil(context.measureText(label.text).width) + 2
  canvas.height = Math.ceil(label.size * 1.5 * scale)
  context.font = font
  context.fillStyle = label.color
  context.fillText(label.text, 1, label.size * scale)
  doc.addImage(
    canvas.toDataURL(),
    'PNG',
    label.x,
    label.y - label.size,
    canvas.width / scale,
    canvas.height / scale,
  )
}

function filename(report: Report) {
  const name = report.client.name
    .normalize('NFD')
    .replace(/\p{Mark}+/gu, '')
    .replace(/[^a-z0-9]+/gi, '-')
    .slice(0, 60)
    .replace(/^-|-$/g, '')
  return 'Releve-' + (name || 'client') + '-' + report.month + '.pdf'
}

export function renderReport(report: Report) {
  if (!report.sessions.length) throw new Error('Aucune activité à exporter.')
  if (report.incomplete.length) throw new Error('Complétez les objets avant de partager le relevé.')
  const { client, seconds, rows, grouping, issuer } = report
  const month = monthLabel(report.month)
  const doc = new jsPDF({ unit: 'pt', format: 'a4', putOnlyUsedFonts: true, compress: true })
  doc.setProperties({ title: 'Relevé d’activité · ' + client.name + ' · ' + month, author: issuer })
  doc.setLanguage('fr-FR')

  const pages: Page[] = []
  let page: Page = []
  const font = (size: number, bold: boolean) =>
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size)
  const label = (
    text: string,
    x: number,
    y: number,
    size: number,
    color = ink,
    bold = false,
    end = false,
  ) => {
    page.push({ kind: 'label', text: clean(text), x, y, size, color, bold, end })
  }
  const box = (x: number, y: number, w: number, h: number, color: string, radius = 0) => {
    page.push({ kind: 'box', x, y, w, h, color, radius })
  }
  const dot = (x: number, y: number, radius: number, color: string) => {
    page.push({ kind: 'dot', x, y, radius, color })
  }
  const graphemes = new Intl.Segmenter('fr', { granularity: 'grapheme' })
  const wrap = (text: string, size: number, width: number, bold = false) => {
    font(size, bold)
    // WinAnsi underestimates ligatures and cannot represent every contact name.
    const measure = (s: string) => {
      const safe = s.replace(/[œŒ]/gu, 'W')
      if (standardText.test(safe)) return doc.getStringUnitWidth(safe, { doKerning: false }) * size
      return (
        Array.from(graphemes.segment(safe), ({ segment }) =>
          standardText.test(segment) ? doc.getStringUnitWidth(segment) : 1.2,
        ).reduce((sum, units) => sum + units, 0) * size
      )
    }
    const lines: string[] = []
    let current = ''
    for (const word of clean(text).split(' ')) {
      const appended = current ? current + ' ' + word : word
      if (measure(appended) <= width) {
        current = appended
        continue
      }
      if (current) lines.push(current)
      current = ''
      for (const { segment } of graphemes.segment(word)) {
        if (measure(current + segment) > width) {
          lines.push(current)
          current = ''
        }
        current += segment
      }
    }
    if (current) lines.push(current)
    return lines
  }

  const begin = () => {
    page = []
    pages.push(page)
    dot(edge + 11, 51, 11, green)
    dot(edge + 11, 51, 8, '#ffffff')
    box(edge + 10, 45, 2, 7, green, 1)
    box(edge + 10, 50, 6, 2, green, 1)
    label('RELEVÉ D’ACTIVITÉ', right, 55, 10, green, true, true)
    const nameLines = wrap(issuer || 'Suivi du temps', 12, 300, true)
    nameLines.forEach((s, i) => label(s, edge + 32, 55 + i * 15, 12, ink, true))
    let y = 104 + (nameLines.length - 1) * 15
    const clientLines = wrap(client.name, 24, 488, true)
    clientLines.forEach((s) => {
      label(s, edge, y, 24, ink, true)
      y += 29
    })
    box(edge, y - 6, right - edge, 64, pale, 9)
    label('PÉRIODE', edge + 16, y + 16, 9, green, true)
    label('TEMPS TOTAL', right - 16, y + 16, 9, green, true, true)
    label(month, edge + 16, y + 40, 16, green, true)
    label(duration(seconds), right - 16, y + 40, 18, green, true, true)
    y += 91
    label('DATE', edge, y, 9, muted, true)
    label(grouping === 'days' ? 'ACTIVITÉ PAR JOUR' : 'OBJET', 147, y, 9, muted, true)
    label('DURÉE', right, y, 9, muted, true, true)
    box(edge, y + 10, right - edge, 1, green)
    return y + 11
  }

  let y = begin()
  for (const row of rows) {
    const lines = row.subjects.flatMap((s) => wrap(s, 10.5, 277))
    if (y + Math.min(lines.length * 15 + 20, 220) > tableEnd) y = begin()
    let offset = 0
    while (offset < lines.length) {
      const capacity = Math.floor((tableEnd - y - 20) / 15)
      if (capacity < 1) throw new Error('Nom trop long pour le relevé.')
      const part = lines.slice(offset, offset + capacity)
      label(offset ? 'Suite' : rowDate(row), edge, y + 21, 10, muted)
      if (!offset) label(duration(row.seconds), right, y + 21, 10.5, ink, true, true)
      part.forEach((s, i) => label(s, 147, y + 21 + i * 15, 10.5))
      offset += part.length
      y += part.length * 15 + 20
      box(edge, y, right - edge, 0.6, line)
      if (offset < lines.length) y = begin()
    }
  }

  for (const [index, sheet] of pages.entries()) {
    page = sheet
    box(edge, 782, right - edge, 0.8, line)
    const count = report.sessions.length
    const unit = count > 1 ? 'activités' : 'activité'
    const rounding =
      client.roundingMin > 0
        ? ' · Arrondi par activité au palier supérieur de ' + client.roundingMin + ' min'
        : ''
    label(count + ' ' + unit + rounding, edge, 803, 9, muted)
    label('Page ' + (index + 1) + ' / ' + pages.length, right, 803, 9, muted, false, true)
    if (index) doc.addPage()
    for (const item of sheet) {
      const { x, y, color } = item
      if (item.kind === 'label') {
        font(item.size, item.bold).setTextColor(color)
        if (standardText.test(item.text)) doc.text(item.text, x, y, { align: item.end ? 'right' : 'left' })
        else paintUnicode(doc, item)
      } else if (item.kind === 'dot') {
        doc.setFillColor(color).circle(x, y, item.radius, 'F')
      } else {
        doc.setFillColor(color).roundedRect(x, y, item.w, item.h, item.radius, item.radius, 'F')
      }
    }
  }
  return { pages, name: filename(report), bytes: new Uint8Array(doc.output('arraybuffer')) }
}
