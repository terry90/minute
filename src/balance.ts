import { monthKey } from './format'
import { elapsed } from './time'
import type { Client, Data, Entry } from './types'

export function entriesWithTimer({ entries, timer }: Data, now: number): Entry[] {
  if (!timer) return entries
  const { id, startedAt, kind, subject, clientId } = timer
  const seconds = elapsed(timer, now)
  if (seconds === 0) return entries
  return [{ id, start: startedAt, kind, subject, clientId, seconds }, ...entries]
}

export function reportSeconds(client: Client, entry: Entry) {
  const step = client.roundingMin * 60
  return step > 0 ? Math.ceil(entry.seconds / step) * step : entry.seconds
}

function monthsBetween(first: string, last: string) {
  const [a, b] = first.split('-').map(Number)
  const [c, d] = last.split('-').map(Number)
  return (c - a) * 12 + d - b
}

export function balance(client: Client, entries: Entry[], month: string) {
  if (client.plan === 'hourly' || month < client.since) return null

  const allowance = client.allowanceMin * 60
  const byMonth = new Map<string, number>()
  let used = 0

  for (const entry of entries) {
    if (entry.clientId !== client.id) continue
    const key = monthKey(entry.start)
    if (key < client.since || key > month) continue
    if (key === month || client.plan === 'prepaid') {
      used += entry.seconds
    } else if (client.carry) {
      byMonth.set(key, (byMonth.get(key) ?? 0) + entry.seconds)
    }
  }

  let available = allowance
  if (client.plan === 'monthly' && client.carry) {
    let previous = -1
    let carry = 0
    for (const key of [...byMonth.keys()].sort()) {
      // Only a positive balance can roll over. Empty months earn their full allowance.
      const index = monthsBetween(client.since, key)
      carry = Math.max(0, carry + (index - previous) * allowance - byMonth.get(key)!)
      previous = index
    }
    available = carry + (monthsBetween(client.since, month) - previous) * allowance
  }

  const remaining = available - used
  return { used, available, remaining, low: used > 0 && remaining <= client.warnMin * 60 }
}
