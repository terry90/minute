import { emptyData, event } from './time'
import type { Data, NativeEvent, Commit } from './types'
import { parseData } from './backup'

type Saved = { data: string | null; events: NativeEvent[] }
type Bridge = { postMessage: (message: object) => Promise<unknown> }
const native = (window as Window & { webkit?: { messageHandlers?: { minute?: Bridge } } }).webkit
  ?.messageHandlers?.minute
export const isNative = !!native
const key = 'minute.local.v1'

export async function shareFile(bytes: Uint8Array, name: string): Promise<boolean> {
  const pdf = name.toLowerCase().endsWith('.pdf')
  if (native) {
    let binary = ''
    for (let i = 0; i < bytes.length; i += 0x8000)
      binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return (await native.postMessage({ op: 'share', base64: btoa(binary), name })) as boolean
  }
  const file = new File([new Uint8Array(bytes)], name, { type: pdf ? 'application/pdf' : 'application/json' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (e) {
      if (e instanceof Error && e.name === 'AbortError') return false
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60000)
  return true
}
export const sharePDF = shareFile

type Snapshot = { data: Data; error: boolean }
export async function createStore() {
  const initial: Saved = native
    ? ((await native.postMessage({ op: 'load' })) as Saved)
    : { data: localStorage.getItem(key), events: [] }
  const data = initial.data === null ? emptyData() : parseData(initial.data)
  let state: Snapshot = { data, error: false }
  const subscribers = new Set<() => void>()
  const seen = new Set<string>()
  const processed = new Set<string>()
  let saving = false,
    dirty = false,
    again = false
  let reading: Promise<boolean> | undefined
  const publish = () => subscribers.forEach((cb) => cb())
  const save = async () => {
    dirty = true
    if (saving) return
    saving = true
    try {
      while (dirty) {
        dirty = false
        const data = JSON.stringify(state.data),
          ack = [...seen]
        if (native) await native.postMessage({ op: 'save', data, ack })
        else localStorage.setItem(key, data)
        ack.forEach((id) => seen.delete(id))
        if (state.error) {
          state = { ...state, error: false }
          publish()
        }
      }
    } catch {
      state = { ...state, error: true }
      publish()
    } finally {
      saving = false
    }
  }
  const commit: Commit = (fn) => {
    const data = fn(state.data)
    if (data === state.data) return
    state = { ...state, data }
    void save()
    publish()
  }
  function apply(events: NativeEvent[]) {
    let data = state.data,
      changed = false
    for (const e of events) {
      if (processed.has(e.id)) continue
      processed.add(e.id)
      changed = true
      seen.add(e.id)
      data = event(data, e)
    }
    if (!changed) return
    state = { ...state, data }
    void save()
    publish()
  }
  async function drain(bridge: Bridge) {
    try {
      do {
        again = false
        const events = (await bridge.postMessage({ op: 'events' })) as NativeEvent[]
        apply(events)
      } while (again)
      return true
    } catch {
      state = { ...state, error: true }
      publish()
      return false
    }
  }
  function refresh() {
    if (!native) return Promise.resolve(true)
    if (reading) {
      again = true
      return reading
    }
    reading = drain(native).finally(() => {
      reading = undefined
    })
    return reading
  }
  let changing = false
  async function control(action: () => void) {
    if (changing) return
    changing = true
    try {
      if (!native || (await refresh())) action()
    } finally {
      changing = false
    }
  }
  apply(initial.events)
  if (native) {
    window.addEventListener('minute-events', refresh)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void refresh()
    })
    void refresh()
  }
  return {
    commit,
    control,
    get: () => state,
    subscribe: (listener: () => void) => {
      subscribers.add(listener)
      return () => {
        subscribers.delete(listener)
      }
    },
    retry: () => {
      void save()
      void refresh()
    },
  }
}
export type Store = Awaited<ReturnType<typeof createStore>>
