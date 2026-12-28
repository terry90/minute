import type { Data, Entry, Timer, NativeEvent, Interruption } from './types'
import { uid } from './format'

export const displayName = import.meta.env?.VITE_DISPLAY_NAME?.trim().slice(0, 80) || ''

export function emptyData(): Data {
  return { version: 1, clients: [], entries: [], timer: null, call: null, pending: [], issuer: displayName || 'Minute' }
}
export function start(data: Data, clientId: string, at: number, kind: Entry['kind'] = 'work'): Data {
  if (data.timer || data.call || !data.clients.some((c) => c.id === clientId && !c.archived)) return data
  return {
    ...data,
    timer: {
      id: uid(),
      clientId,
      kind,
      subject: '',
      startedAt: at,
      runningSince: at,
      elapsedMs: 0,
      pausedAt: null,
      reason: null,
    },
  }
}
export function elapsedMs(t: Timer, now: number) {
  return t.elapsedMs + (t.runningSince === null ? 0 : Math.max(0, now - t.runningSince))
}
export function elapsed(t: Timer, now: number) {
  return Math.floor(elapsedMs(t, now) / 1000)
}
export function pause(d: Data, at: number, reason: NonNullable<Timer['reason']>): Data {
  const t = d.timer
  if (!t || t.runningSince === null || at < t.runningSince) return d
  return { ...d, timer: { ...t, runningSince: null, elapsedMs: elapsedMs(t, at), pausedAt: at, reason } }
}
function withGap(d: Data, from: number, at: number, uncertain = false, timerId?: string): Data {
  const seconds = Math.max(0, Math.round((at - from) / 1000))
  if (!seconds) return d
  return { ...d, pending: [...d.pending, { id: uid(), start: from, seconds, uncertain, timerId }] }
}
export function resume(d: Data, at: number): Data {
  const t = d.timer
  if (d.call || !t || t.pausedAt === null || at < t.pausedAt || t.reason === 'call') return d
  const next = t.reason === 'break' ? withGap(d, t.pausedAt, at, false, t.id) : d
  return { ...next, timer: { ...t, reason: null, runningSince: at, pausedAt: null } }
}
export function finish(d: Data, at: number): Data {
  const t = d.timer
  if (!t || t.reason === 'call') return d
  const entry: Entry = {
    id: t.id,
    start: t.startedAt,
    seconds: Math.max(1, elapsed(t, at)),
    kind: t.kind,
    subject: t.subject.trim(),
    clientId: t.clientId,
  }
  const next = t.reason === 'break' ? resume(d, at) : d
  return { ...next, timer: null, entries: [entry, ...next.entries] }
}
export function event(d: Data, e: NativeEvent): Data {
  if (e.timerId && d.timer?.id !== e.timerId) return d
  if (e.type === 'pause') return pause(d, e.at, 'break')
  if (e.type === 'resume') return resume(d, e.at)
  const id = e.callId || e.id
  if (e.type === 'callStart') {
    if (d.call) {
      if (d.call.ids.includes(id)) return d
      return { ...d, call: { ...d.call, ids: [...d.call.ids, id] } }
    }
    if (d.timer?.kind === 'call' || d.timer?.reason === 'break') return d
    const next = pause(d, e.at, 'call')
    return { ...next, call: { ids: [id], start: e.at } }
  }
  if (!d.call?.ids.includes(id)) return d
  const ids = d.call.ids.filter((x) => x !== id)
  if (ids.length) return { ...d, call: { ...d.call, ids } }
  const t = d.timer
  let next: Data = { ...d, call: null }
  const interrupted = t?.reason === 'call'
  if (interrupted) {
    next.timer = { ...t, reason: null, runningSince: Math.max(d.call.start, e.at), pausedAt: null }
  }
  return withGap(next, d.call.start, e.at, e.unknownDuration, interrupted ? t.id : undefined)
}
export function correct(d: Data, target: string, seconds: number, now: number): Data {
  if (!Number.isInteger(seconds) || seconds <= 0) return d
  const id = uid()
  const t = d.timer
  if (t?.id === target) {
    const ms = elapsedMs(t, now)
    if ((seconds + 1) * 1000 > ms) return d
    const end = t.pausedAt ?? now
    const timer = { ...t, runningSince: t.runningSince === null ? null : now, elapsedMs: ms - seconds * 1000 }
    return {
      ...d,
      timer,
      pending: [...d.pending, { id, start: end - seconds * 1000, seconds, timerId: t.id }],
    }
  }
  const saved = d.entries.find((x) => x.id === target)
  if (!saved || saved.seconds <= seconds) return d
  const gap = {
    id,
    start: Math.max(
      saved.start,
      Math.min(saved.start + (saved.seconds - seconds) * 1000, now - seconds * 1000),
    ),
    seconds,
    timerId: saved.id,
  }
  return {
    ...d,
    entries: d.entries.map((x) => (x.id === target ? { ...x, seconds: x.seconds - seconds } : x)),
    pending: [...d.pending, gap],
  }
}
export function classify(
  d: Data,
  gap: Interruption,
  entry: Entry | null,
  seconds: number,
  restoreWork = false,
): Data {
  const prev = d.pending.find((x) => x.id === gap.id)
  if (!prev || !Number.isSafeInteger(seconds) || seconds <= 0 || (prev.timerId && seconds > prev.seconds))
    return d
  const credit = prev.seconds - seconds
  let timer = d.timer
  let entries = d.entries
  if (restoreWork && credit > 0 && prev.timerId) {
    if (timer && timer.id === prev.timerId) timer = { ...timer, elapsedMs: timer.elapsedMs + credit * 1000 }
    else entries = entries.map((x) => (x.id === prev.timerId ? { ...x, seconds: x.seconds + credit } : x))
  }
  if (entry) entries = [{ ...entry, seconds }, ...entries]
  return { ...d, timer, entries, pending: d.pending.filter((x) => x.id !== gap.id) }
}
