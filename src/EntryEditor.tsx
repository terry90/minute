import { useState } from 'react'
import { BriefcaseBusiness, Phone, PhoneMissed, Trash2 } from 'lucide-react'
import type { Data, Entry } from './types'
import { dateKey, duration } from './format'
import { Confirm, Sheet } from './ui'
import './entry.css'

const units = ['h', 'min', 's']
const names = ['Heures', 'Minutes', 'Secondes']

function split(seconds: number) {
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((n) =>
    String(n).padStart(2, '0'),
  )
}

function total(parts: string[]) {
  return parts.reduce((sum, part) => sum * 60 + Number(part), 0)
}

function DurationPicker({
  parts,
  setParts,
  max,
}: {
  parts: string[]
  setParts: (value: string[]) => void
  max?: number
}) {
  const seconds = total(parts)
  const presets =
    max === undefined
      ? [300, 900, 1800, 3600]
      : [1, 5, 15, 30, 60, 120, 300, 600, 900, 1800].filter((n) => n <= max).slice(-4)
  return (
    <fieldset className="entry-duration">
      <legend>Durée</legend>
      <div className="entry-parts">
        {parts.map((part, i) => (
          <label key={units[i]}>
            <input
              aria-label={names[i]}
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={3}
              value={part}
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
              onChange={(e) => {
                const next = e.target.value
                if (/^\d*$/.test(next)) setParts(parts.map((p, index) => (i === index ? next : p)))
              }}
              onBlur={() => setParts(split(seconds))}
            />
            <span aria-hidden="true">{units[i]}</span>
          </label>
        ))}
      </div>
      <div className="entry-presets">
        {presets.map((n) => (
          <button type="button" key={n} aria-pressed={seconds === n} onClick={() => setParts(split(n))}>
            {duration(n)}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function timeKey(epoch: number) {
  const d = new Date(epoch)
  return [d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join(':')
}

type EntryProps = {
  entry: Entry
  data: Data
  onClose: () => void
  onSave: (entry: Entry) => void
  onDelete?: () => void
  onCorrect?: () => void
}

export function EntryEditor({ entry, data, onClose, onSave, onDelete, onCorrect }: EntryProps) {
  const clients = data.clients.filter((c) => !c.archived || c.id === entry.clientId)
  const [clientId, setClient] = useState(entry.clientId || (clients.length === 1 ? clients[0].id : ''))
  const [kind, setKind] = useState(entry.kind)
  const [parts, setParts] = useState(() => split(entry.seconds))
  const [date, setDate] = useState(() => dateKey(entry.start))
  const [time, setTime] = useState(() => timeKey(entry.start))
  const [subject, setSubject] = useState(entry.subject)
  const [deleting, setDeleting] = useState(false)
  const seconds = total(parts)
  const changedTime = date !== dateKey(entry.start) || time !== timeKey(entry.start)
  const start = changedTime ? new Date(date + 'T' + time).getTime() : entry.start
  const invalidTime = !Number.isFinite(start) || dateKey(start) !== date || timeKey(start) !== time
  const future = start > Date.now()
  const changed =
    changedTime ||
    subject !== entry.subject ||
    clientId !== entry.clientId ||
    kind !== entry.kind ||
    seconds !== entry.seconds
  const valid = !future && !invalidTime && seconds > 0 && clients.some((c) => c.id === clientId)

  if (deleting && onDelete) {
    return (
      <Confirm
        title="Supprimer cette activité ?"
        detail={`Cette suppression retirera ${duration(entry.seconds)} du suivi et des prochains rapports.`}
        onClose={() => setDeleting(false)}
        onConfirm={onDelete}
      />
    )
  }

  return (
    <Sheet title={onDelete ? 'Modifier l’activité' : 'Ajouter une activité'} onClose={onClose}>
      <form
        className="stack entry-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onSave({ ...entry, kind, seconds, clientId, start, subject: subject.trim() })
        }}
      >
        <div className="entry-kind" role="group" aria-label="Type d’activité">
          <button type="button" aria-pressed={kind === 'work'} onClick={() => setKind('work')}>
            <BriefcaseBusiness size={18} aria-hidden /> Travail
          </button>
          <button type="button" aria-pressed={kind === 'call'} onClick={() => setKind('call')}>
            <Phone size={18} aria-hidden /> Appel
          </button>
        </div>
        <label className="field">
          Client
          <select value={clientId} onChange={(e) => setClient(e.target.value)}>
            <option value="" disabled>
              Choisir un client
            </option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
                {c.archived && ' (archivé)'}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>
            Objet <span className="small muted">· facultatif</span>
          </span>
          <textarea
            value={subject}
            maxLength={280}
            onChange={(e) => setSubject(e.target.value)}
            rows={2}
            placeholder="Ex. Demande de devis"
            aria-label="Objet"
          />
        </label>
        <DurationPicker parts={parts} setParts={setParts} />
        <div className="entry-date">
          <label className="field">
            Date
            <input
              type="date"
              value={date}
              max={dateKey(Date.now())}
              onChange={(e) => setDate(e.target.value)}
            />
          </label>
          <label className="field">
            Début
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
        {invalidTime && (
          <p className="small entry-error" role="alert">
            Choisissez une date et une heure valides.
          </p>
        )}
        {future && (
          <p className="small entry-error" role="alert">
            Le début de l’activité doit être dans le passé.
          </p>
        )}
        <button type="submit" className="primary wide" disabled={!valid}>
          Enregistrer
        </button>
        {(onDelete || onCorrect) && (
          <div className="entry-actions">
            {onCorrect && entry.kind === 'work' && entry.seconds > 1 && (
              <button type="button" className="secondary" disabled={changed} onClick={onCorrect}>
                <PhoneMissed size={18} aria-hidden /> Déduire un appel
              </button>
            )}
            {onDelete && (
              <button
                type="button"
                className="danger icon"
                aria-label="Supprimer l’activité"
                onClick={() => setDeleting(true)}
              >
                <Trash2 size={20} aria-hidden />
              </button>
            )}
          </div>
        )}
      </form>
    </Sheet>
  )
}

export function Correction({
  maxSeconds,
  onClose,
  onCorrect,
}: {
  maxSeconds: number
  onClose: () => void
  onCorrect: (seconds: number) => void
}) {
  const [parts, setParts] = useState(() => split(0))
  const seconds = total(parts)
  const valid = seconds > 0 && seconds <= maxSeconds
  return (
    <Sheet title="Déduire un appel" onClose={onClose}>
      <form
        className="stack entry-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (valid) onCorrect(seconds)
        }}
      >
        <p>
          Cette durée sera retirée de l’activité. Vous pourrez ensuite attribuer l’appel à un client ou le
          marquer comme personnel.
        </p>
        <DurationPicker parts={parts} setParts={setParts} max={maxSeconds} />
        <p aria-live="polite" className={seconds > maxSeconds ? 'small entry-error' : 'small muted'}>
          Vous pouvez déduire jusqu’à {duration(maxSeconds)}.
        </p>
        <button type="submit" className="primary wide" disabled={!valid}>
          {valid ? `Déduire ${duration(seconds)}` : 'Déduire l’appel'}
        </button>
      </form>
    </Sheet>
  )
}
