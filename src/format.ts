const two = (n: number) => String(n).padStart(2, '0')
export function uid() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (x) => x.toString(16).padStart(2, '0')).join('')
}
export function monthKey(ms: number) {
  const d = new Date(ms)
  return d.getFullYear() + '-' + two(d.getMonth() + 1)
}
export const dateKey = (ms: number) => monthKey(ms) + '-' + two(new Date(ms).getDate())
const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('fr-FR', options)
const dayFmt = fmt({ day: 'numeric', month: 'long', weekday: 'long' })
const monthFmt = fmt({ month: 'long', year: 'numeric' })
const shortFmt = fmt({ hour: '2-digit', minute: '2-digit' })
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const monthLabel = (ym: string) => cap(monthFmt.format(new Date(ym + '-01T12:00:00')))
export const dayLabel = (ms: number) => cap(dayFmt.format(ms))
export const timeLabel = (ms: number) => shortFmt.format(ms)
export function duration(seconds: number) {
  const n = Math.floor(Math.abs(seconds))
  const h = Math.floor(n / 3600),
    m = Math.floor((n % 3600) / 60),
    s = n % 60
  let text = h ? h + ' h ' + two(m) : m + ' min'
  if (s && (h || m)) text += (h ? ' min ' : ' ') + two(s) + ' s'
  if (s && !h && !m) text = s + ' s'
  return (seconds < 0 ? '−' : '') + text
}
export function clock(seconds: number) {
  const n = Math.max(0, Math.floor(seconds))
  return [Math.floor(n / 3600), Math.floor((n % 3600) / 60), n % 60].map(two).join(':')
}
export function initials(name: string) {
  const words = name.trim().split(/\s+/)
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return (words[0][0] + words[words.length - 1][0]).toUpperCase()
}
