export type Color = 'mint' | 'peach' | 'sky' | 'lilac' | 'honey'
export interface Client {
  id: string
  name: string
  color: Color
  plan: 'hourly' | 'monthly' | 'prepaid'
  allowanceMin: number
  carry: boolean
  since: string // YYYY-MM
  warnMin: number
  roundingMin: number // 0 exact, >0 ceil per entry for report only
  archived: boolean
}
export interface Entry {
  id: string
  clientId: string
  start: number // epoch milliseconds
  seconds: number
  subject: string // blank needs completion
  kind: 'work' | 'call'
}
export interface Timer {
  id: string
  clientId: string
  startedAt: number
  elapsedMs: number
  runningSince: number | null
  subject: string
  kind: Entry['kind']
  pausedAt: number | null
  reason: 'manual' | 'call' | 'break' | null
}
export interface Interruption {
  uncertain?: boolean
  timerId?: string
  id: string
  start: number
  seconds: number
}
export interface NativeEvent {
  id: string
  at: number
  type: 'callStart' | 'callEnd' | 'pause' | 'resume'
  callId?: string
  unknownDuration?: boolean
  timerId?: string
}
export interface Data {
  version: 1
  clients: Client[]
  entries: Entry[]
  timer: Timer | null
  pending: Interruption[]
  call: { ids: string[]; start: number } | null
  issuer: string
}
export type Commit = (fn: (previous: Data) => Data) => void
export type Notify = (message: string) => void
