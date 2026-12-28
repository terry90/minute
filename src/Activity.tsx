import { useState } from 'react'
import {
  ArrowRight,
  ChevronRight,
  Clock3,
  Phone,
  PhoneCall,
  Plus,
  UserRound,
  NotebookPen,
  Check,
  Search,
} from 'lucide-react'
import type { Client, Data, Entry, Interruption } from './types'
import { Avatar, Sheet } from './ui'
import { dateKey, dayLabel, duration, timeLabel, uid } from './format'

type ActivityProps = { data: Data; edit: (e: Entry) => void }
export function Activities({ entries, data, edit }: { entries: Entry[] } & ActivityProps) {
  return (
    <div className="activities">
      {entries.map((e) => {
        const c = data.clients.find((c) => c.id === e.clientId)!
        return (
          <button key={e.id} className="activity row" onClick={() => edit(e)}>
            <span className={'avatar ' + c.color}>
              {e.kind === 'call' ? <Phone size={19} /> : <NotebookPen size={19} />}
            </span>
            <span className="grow">
              <strong className="line">{c.name}</strong>
              <span className={'small line ' + (e.subject ? 'muted' : 'missing')}>
                {e.subject || 'Ajouter un objet'}
              </span>
            </span>
            <span className="numbers">
              <strong>{duration(e.seconds)}</strong>
              <span className="small muted">{timeLabel(e.start)}</span>
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function Journal({ data, edit, initialMissing }: { initialMissing: boolean } & ActivityProps) {
  const [query, filter] = useState('')
  const [onlyMissing, setMissing] = useState(initialMissing)
  const [client, setClient] = useState('')
  const list = data.entries
    .filter(
      (e) =>
        (!onlyMissing || !e.subject) &&
        (!client || e.clientId === client) &&
        e.subject.toLocaleLowerCase('fr').includes(query.trim().toLocaleLowerCase('fr')),
    )
    .sort((a, b) => b.start - a.start)
  const days = new Map<string, Entry[]>()
  for (const entry of list) {
    const key = dateKey(entry.start)
    if (!days.has(key)) days.set(key, [])
    days.get(key)!.push(entry)
  }
  const missing = data.entries.filter((e) => !e.subject).length
  return (
    <div className="stack">
      <label className="search">
        <Search size={20} />
        <input
          type="search"
          aria-label="Rechercher un objet"
          placeholder="Rechercher un objet"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
      </label>
      <div className="row filters">
        <select
          aria-label="Filtrer par client"
          className="grow"
          value={client}
          onChange={(e) => setClient(e.target.value)}
        >
          <option value="">Tous les clients</option>
          {data.clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          aria-pressed={onlyMissing}
          className={onlyMissing ? 'primary' : 'secondary'}
          onClick={() => setMissing(!onlyMissing)}
        >
          À compléter ({missing})
        </button>
      </div>
      {!days.size && (
        <p className="card muted">
          {!data.entries.length ? 'Vos activités apparaîtront ici.' : 'Aucune activité pour cette sélection.'}
        </p>
      )}
      {Array.from(days, ([day, entries]) => (
        <section className="date-section" key={day}>
          <div className="between small">
            <h3>{dayLabel(entries[0].start)}</h3>
            <span className="muted">{duration(entries.reduce((s, x) => s + x.seconds, 0))}</span>
          </div>
          <Activities entries={entries} data={data} edit={edit} />
        </section>
      ))}
    </div>
  )
}

export function QuickNote({
  entry,
  client,
  onSave,
  onClose,
}: {
  entry: Entry
  client: Client
  onSave: (entry: Entry) => void
  onClose: () => void
}) {
  const [text, set] = useState(entry.subject)
  return (
    <Sheet title={entry.kind === 'call' ? 'Appel enregistré' : 'Activité enregistrée'} onClose={onClose}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) onSave({ ...entry, subject: text.trim() })
        }}
      >
        <div className="row">
          <Avatar client={client} />
          <strong className="grow">{client.name}</strong>
          <strong>{duration(entry.seconds)}</strong>
        </div>
        <label className="field">
          Objet
          <textarea
            rows={3}
            value={text}
            onChange={(e) => set(e.target.value)}
            placeholder="Ex. Demande de devis mutuelle"
            maxLength={280}
          />
        </label>
        <button type="submit" className="primary" disabled={!text.trim()}>
          <Check size={18} />
          Enregistrer
        </button>
        <button type="button" className="secondary" onClick={onClose}>
          Compléter plus tard
        </button>
      </form>
    </Sheet>
  )
}

export function Classifier({
  gap,
  clients,
  close,
  save,
  add,
}: {
  gap: Interruption
  clients: Client[]
  close: () => void
  save: (entry: Entry | null, seconds: number, restore: boolean) => void
  add: () => void
}) {
  const [confirmed, confirm] = useState(false)
  const [restore, setRestore] = useState(false)
  const [minutes, setMin] = useState(String(Math.floor(gap.seconds / 60)))
  const [secs, setSecs] = useState(String(gap.seconds % 60))
  const seconds = Number(minutes) * 60 + Number(secs)
  const verified = confirmed || !gap.uncertain
  const valid = Number.isSafeInteger(seconds) && seconds > 0 && Number(secs) < 60 && seconds <= gap.seconds
  return (
    <Sheet title="À qui attribuer cet appel ?" onClose={close}>
      <div className="stack">
        <div className="row muted small">
          <PhoneCall size={18} />
          <span className="grow">
            {dayLabel(gap.start)} à {timeLabel(gap.start)}
          </span>
          <strong className="gap-time">{duration(gap.seconds)}</strong>
        </div>
        {gap.uncertain && (
          <>
            <p className="small">
              La fin de l’appel n’a pas été détectée. Vérifiez la durée dans Téléphone puis confirmez-la ici.
            </p>
            <div
              className="row"
              onChange={() => {
                confirm(false)
                setRestore(false)
              }}
            >
              <label className="field grow">
                Minutes
                <input
                  inputMode="numeric"
                  value={minutes}
                  onChange={(e) => setMin(e.target.value.replace(/\D/g, ''))}
                />
              </label>
              <label className="field grow">
                Secondes
                <input
                  inputMode="numeric"
                  value={secs}
                  onChange={(e) => setSecs(e.target.value.replace(/\D/g, ''))}
                />
              </label>
            </div>
            {!valid && (
              <span className="missing small">Indiquez une durée entre 1 s et {duration(gap.seconds)}.</span>
            )}
            {valid && gap.timerId && seconds < gap.seconds && (
              <label className="row small card">
                <input type="checkbox" checked={restore} onChange={(e) => setRestore(e.target.checked)} />
                Ajouter {duration(gap.seconds - seconds)} à l’activité interrompue
              </label>
            )}
            {!verified && (
              <button className="primary" disabled={!valid} onClick={() => confirm(true)}>
                Confirmer la durée
              </button>
            )}
          </>
        )}
        {verified && (
          <div className="activities">
            <button className="activity row" disabled={!valid} onClick={() => save(null, seconds, restore)}>
              <span className="avatar neutral">
                <UserRound size={20} />
              </span>
              <span className="grow">
                Personnel<span className="muted small line">Ne pas enregistrer</span>
              </span>
              <ChevronRight size={18} />
            </button>
            {clients.map((c) => (
              <button
                key={c.id}
                className="activity row"
                disabled={!valid}
                onClick={() =>
                  save(
                    { id: uid(), kind: 'call', clientId: c.id, seconds, start: gap.start, subject: '' },
                    seconds,
                    restore,
                  )
                }
              >
                <Avatar client={c} />
                <span className="grow">{c.name}</span>
                <ArrowRight size={18} />
              </button>
            ))}
          </div>
        )}
        {verified && (
          <button className="secondary" onClick={add}>
            <Plus size={18} />
            Nouveau client
          </button>
        )}
        <button className="text-button" onClick={close}>
          <Clock3 size={18} />
          Décider plus tard
        </button>
      </div>
    </Sheet>
  )
}
