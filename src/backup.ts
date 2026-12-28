import type { Data, Entry, Timer } from './types'

export const maxBackupBytes = 16 * 1024 * 1024

function check(valid: boolean) {
  if (!valid) throw new Error('Ce fichier ne contient pas une sauvegarde Minute valide.')
}

function shape(value: object, fields: string[]) {
  check(
    value !== null &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      Object.keys(value).every((key) => fields.includes(key)),
  )
}

function identifier(value: string) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value)
}

function name(value: string) {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 80
}

function timestamp(ms: number | null) {
  return ms !== null && Number.isFinite(ms) && ms >= -62135596800000 && ms < 253402300800000
}

function interval(seconds: number) {
  return Number.isSafeInteger(seconds) && seconds > 0 && seconds <= 3_155_760_000
}

export function parseData(json: string): Data {
  let data: Data
  try {
    data = JSON.parse(json)
  } catch {
    throw new Error('Impossible de lire ce fichier. Choisissez une sauvegarde Minute au format JSON.')
  }
  shape(data, ['version', 'issuer', 'clients', 'entries', 'timer', 'call', 'pending'])
  check(data.version === 1 && name(data.issuer))
  check(Array.isArray(data.clients) && Array.isArray(data.entries) && Array.isArray(data.pending))

  const ids = new Set<string>()
  function remember(id: string) {
    check(identifier(id) && !ids.has(id))
    ids.add(id)
  }
  const names = new Set<string>()
  for (const c of data.clients) {
    shape(c, [
      'id',
      'name',
      'color',
      'plan',
      'allowanceMin',
      'carry',
      'since',
      'warnMin',
      'roundingMin',
      'archived',
    ])
    remember(c.id)
    check(name(c.name))
    const key = c.name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr')
    check(!names.has(key))
    names.add(key)
    check(['mint', 'peach', 'sky', 'lilac', 'honey'].includes(c.color))
    check(['hourly', 'monthly', 'prepaid'].includes(c.plan))
    check(typeof c.carry === 'boolean' && typeof c.archived === 'boolean')
    check(typeof c.since === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(c.since) && c.since >= '1900-01')
    check(
      Number.isInteger(c.allowanceMin) &&
        c.allowanceMin <= 599999 &&
        (c.plan === 'hourly' ? c.allowanceMin === 0 : c.allowanceMin > 0),
    )
    check([0, 15, 30, 60, 90, 120, 180, 300].includes(c.warnMin))
    check([0, 5, 10, 15, 30].includes(c.roundingMin))
  }

  const clients = new Set(ids)
  function activity(item: Timer | Entry) {
    remember(item.id)
    check(clients.has(item.clientId) && ['work', 'call'].includes(item.kind))
    check(typeof item.subject === 'string' && item.subject.length <= 280)
  }
  for (const entry of data.entries) {
    shape(entry, ['id', 'clientId', 'kind', 'start', 'seconds', 'subject'])
    activity(entry)
    check(timestamp(entry.start) && interval(entry.seconds))
  }
  for (const gap of data.pending) {
    shape(gap, ['id', 'timerId', 'start', 'seconds', 'uncertain'])
    remember(gap.id)
    check(timestamp(gap.start) && interval(gap.seconds))
    check(gap.uncertain === undefined || typeof gap.uncertain === 'boolean')
    check(gap.timerId === undefined || identifier(gap.timerId))
  }

  const { call, timer } = data
  if (call !== null) {
    shape(call, ['ids', 'start'])
    check(Array.isArray(call.ids) && call.ids.length > 0 && call.ids.every(identifier))
    check(new Set(call.ids).size === call.ids.length && timestamp(call.start))
  }
  if (timer !== null) {
    shape(timer, [
      'id',
      'clientId',
      'kind',
      'subject',
      'startedAt',
      'elapsedMs',
      'runningSince',
      'pausedAt',
      'reason',
    ])
    activity(timer)
    check(
      timestamp(timer.startedAt) &&
        Number.isFinite(timer.elapsedMs) &&
        timer.elapsedMs >= 0 &&
        timer.elapsedMs <= 3_155_760_000_000,
    )
    if (timer.reason === null) {
      check(timestamp(timer.runningSince) && timer.pausedAt === null)
    } else {
      check(['manual', 'call', 'break'].includes(timer.reason))
      check(timestamp(timer.pausedAt) && timer.runningSince === null)
      check(timer.reason !== 'call' || call !== null)
    }
  }
  return data
}

export function parseBackup(json: string): Data {
  const snapshot = parseData(json)
  if (snapshot.timer || snapshot.call) {
    throw new Error(
      'Une activité ou un appel est en cours dans cette sauvegarde. Choisissez un autre fichier.',
    )
  }
  return snapshot
}
