import { useState } from 'react'
import type { FormEvent } from 'react'
import {
  Archive,
  ArchiveRestore,
  Check,
  ChevronDown,
  CircleAlert,
  FileText,
  Pencil,
  UserRoundPlus,
} from 'lucide-react'
import { balance, entriesWithTimer } from './balance'
import { duration, monthKey, monthLabel, uid } from './format'
import type { Client, Color, Commit, Data, Notify } from './types'
import { Avatar, Confirm, Sheet } from './ui'
import './clients.css'

const plans: Record<Client['plan'], string> = {
  hourly: 'Au temps passé',
  monthly: 'Forfait mensuel',
  prepaid: 'Crédit prépayé',
}

const colors: Record<Color, string> = {
  mint: 'Menthe',
  peach: 'Pêche',
  sky: 'Ciel',
  lilac: 'Lilas',
  honey: 'Miel',
}

const palette = Object.keys(colors) as Color[]

interface ClientProps {
  data: Data
  now?: number
  commit: Commit
  notify: Notify
  add: () => void
  edit: (client: Client) => void
  report: (client: Client) => void
}

function BalanceBar({ value }: { value: NonNullable<ReturnType<typeof balance>> }) {
  const { remaining, used, available, low } = value
  let summary = 'Reste ' + duration(remaining)
  if (remaining === 0) summary = 'Crédit épuisé'
  if (remaining < 0) summary = 'Dépassement de ' + duration(-remaining)

  return (
    <div className={'cl-meter' + (low ? ' cl-low' : '')}>
      <div className="between small">
        <span className="muted">
          {duration(used)} sur {duration(available)}
        </span>
        <strong>
          {low && <CircleAlert role="img" aria-label="Alerte de crédit" size={16} />} {summary}
        </strong>
      </div>
      <div className="cl-track" aria-hidden>
        <span style={{ width: Math.min(100, (used * 100) / available) + '%' }} />
      </div>
    </div>
  )
}

export function Clients({ data, now = Date.now(), commit, notify, add, edit, report }: ClientProps) {
  const month = monthKey(now)
  const measured = entriesWithTimer(data, now)
  const active = data.clients.filter((c) => !c.archived)
  const archived = data.clients.filter((c) => c.archived)

  function restore(client: Client) {
    commit((prev) => ({
      ...prev,
      clients: prev.clients.map((c) => (c.id === client.id ? { ...c, archived: false } : c)),
    }))
    notify('Client réactivé')
  }

  return (
    <div className="stack cl-list">
      {active.length === 0 && (
        <div className="card stack cl-empty">
          <UserRoundPlus size={32} aria-hidden />
          <h2>Un client à suivre ?</h2>
          <p className="muted">Un nom suffit pour commencer. Vous pourrez préciser le forfait plus tard.</p>
          <button type="button" className="primary wide" onClick={add}>
            Ajouter un client
          </button>
        </div>
      )}
      {active.map((c) => {
        const value = balance(c, measured, month)
        const spent =
          c.plan === 'monthly' && value
            ? value.used
            : measured.reduce(
                (total, e) =>
                  e.clientId === c.id && monthKey(e.start) === month ? total + e.seconds : total,
                0,
              )
        return (
          <article key={c.id} className="card stack cl-card" aria-label={c.name}>
            <button
              type="button"
              className="row cl-identity"
              aria-label={'Modifier ' + c.name}
              onClick={() => edit(c)}
            >
              <Avatar client={c} />
              <span className="grow">
                <strong>{c.name}</strong>
                <span className="muted small">{plans[c.plan]}</span>
              </span>
              <Pencil size={18} aria-hidden />
            </button>
            {value && <BalanceBar value={value} />}
            <div className="between cl-footer">
              {c.plan === 'monthly' && value ? (
                <span className="small muted">{monthLabel(month)}</span>
              ) : (
                <span className="small">
                  <strong>{duration(spent)}</strong> ce mois‑ci
                </span>
              )}
              <button
                type="button"
                className="cl-link"
                onClick={() => report(c)}
                aria-label={'Rapport de ' + c.name}
              >
                <FileText size={16} aria-hidden />
                Rapport
              </button>
            </div>
          </article>
        )
      })}
      {archived.length > 0 && (
        <details className="cl-more">
          <summary className="between">
            Clients archivés ({archived.length})<ChevronDown size={20} aria-hidden />
          </summary>
          <div className="stack">
            {archived.map((c) => (
              <div key={c.id} className="row card">
                <Avatar client={c} />
                <strong className="grow cl-name">{c.name}</strong>
                <button
                  type="button"
                  className="icon"
                  aria-label={'Rapport de ' + c.name}
                  onClick={() => report(c)}
                >
                  <FileText size={20} />
                </button>
                <button
                  type="button"
                  className="icon"
                  aria-label={'Réactiver ' + c.name}
                  onClick={() => restore(c)}
                >
                  <ArchiveRestore size={20} />
                </button>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  )
}

interface EditorProps {
  client?: Client
  onClose: () => void
  onSave: (c: Client) => void
  data: Data
}

function nameKey(name: string) {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('fr')
}

function defaultColor(clients: Client[]) {
  return (
    palette.find((tone) => !clients.some((c) => !c.archived && c.color === tone)) ??
    palette[clients.length % palette.length]
  )
}

export function ClientEditor({ client, onClose, onSave, data }: EditorProps) {
  const month = monthKey(Date.now())
  const [name, setName] = useState(client?.name ?? '')
  const [color, setColor] = useState(() => client?.color ?? defaultColor(data.clients))
  const [plan, setPlan] = useState<Client['plan']>(client?.plan ?? 'hourly')
  const allowance = client?.allowanceMin || 600
  const [hours, setHours] = useState(String(Math.floor(allowance / 60)))
  const [minutes, setMinutes] = useState(String(allowance % 60))
  const [since, setSince] = useState(client && client.plan !== 'hourly' ? client.since : month)
  const [carry, setCarry] = useState(client?.carry ?? false)
  const [warnMin, setWarnMin] = useState(client?.warnMin ?? 60)
  const [roundingMin, setRoundingMin] = useState(client?.roundingMin ?? 0)
  const [archiving, setArchiving] = useState(false)
  const [error, setError] = useState('')

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) return setError('Saisissez un nom pour ce client.')
    const conflict = data.clients.find((c) => c.id !== client?.id && nameKey(c.name) === nameKey(name))
    if (conflict?.archived)
      return setError('Ce client est archivé. Réactivez sa fiche dans la liste des clients.')
    if (conflict) return setError('Un client porte déjà ce nom. Précisez le nom pour les distinguer.')
    const allowanceMin = Number(hours) * 60 + Number(minutes)
    if (plan !== 'hourly') {
      if (
        !/^\d{0,4}$/.test(hours) ||
        !/^\d{0,2}$/.test(minutes) ||
        Number(minutes) > 59 ||
        allowanceMin <= 0
      ) {
        return setError('Indiquez une durée positive avec des minutes entre 0 et 59.')
      }
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(since) || since < '1900-01' || since > month) {
        return setError('Choisissez un mois de début jusqu’à ' + monthLabel(month) + ' inclus.')
      }
    }
    onSave({
      id: client?.id ?? uid(),
      name: name.trim(),
      color,
      plan,
      carry,
      roundingMin,
      allowanceMin: plan === 'hourly' ? 0 : allowanceMin,
      since: plan === 'hourly' ? month : since,
      warnMin,
      archived: false,
    })
  }

  if (client && archiving && data.timer?.clientId !== client.id) {
    return (
      <Confirm
        title="Archiver ce client ?"
        detail={`Vous pourrez réactiver ${client.name} à tout moment. Ses activités et ses rapports resteront disponibles.`}
        onClose={() => setArchiving(false)}
        onConfirm={() => onSave({ ...client, archived: true })}
      />
    )
  }

  return (
    <Sheet title={client ? 'Modifier le client' : 'Nouveau client'} onClose={onClose}>
      <form className="cl-editor stack" onSubmit={save} onChange={() => setError('')} noValidate>
        <label className="field">
          Nom du client
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={80}
            placeholder="Ex. Cabinet Dupont"
            autoComplete="off"
            required
          />
        </label>
        <div className="cl-palette" role="group" aria-label="Couleur du client">
          {palette.map((tone) => (
            <button
              type="button"
              className="cl-tone"
              key={tone}
              aria-pressed={tone === color}
              aria-label={colors[tone]}
              onClick={() => setColor(tone)}
            >
              <span className={tone}>{tone === color && <Check size={18} strokeWidth={3} />}</span>
            </button>
          ))}
        </div>
        <label className="field">
          Suivi du temps
          <select value={plan} onChange={(e) => setPlan(e.target.value as Client['plan'])}>
            {Object.entries(plans).map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>
        </label>
        {plan !== 'hourly' && (
          <div className="stack cl-package">
            <fieldset className="cl-length">
              <legend>{plan === 'monthly' ? 'Durée par mois' : 'Crédit total'}</legend>
              <div className="row">
                <label>
                  <input
                    inputMode="numeric"
                    value={hours}
                    maxLength={4}
                    aria-label="Heures"
                    placeholder="0"
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      if (/^\d*$/.test(e.target.value)) setHours(e.target.value)
                    }}
                  />{' '}
                  h
                </label>
                <label>
                  <input
                    inputMode="numeric"
                    value={minutes}
                    maxLength={2}
                    aria-label="Minutes"
                    placeholder="0"
                    onFocus={(e) => e.currentTarget.select()}
                    onChange={(e) => {
                      if (/^\d*$/.test(e.target.value)) setMinutes(e.target.value)
                    }}
                  />{' '}
                  min
                </label>
              </div>
            </fieldset>
            <details className="cl-more">
              <summary className="between">
                {plan === 'monthly' ? 'Options du forfait' : 'Options du crédit'}
                <ChevronDown size={20} aria-hidden />
              </summary>
              <div className="stack">
                <label className="field">
                  Mois de début
                  <input
                    type="month"
                    value={since}
                    max={month}
                    min="1900-01"
                    required
                    placeholder="AAAA-MM"
                    onChange={(e) => setSince(e.target.value)}
                  />
                </label>
                {plan === 'monthly' && (
                  <label className="between cl-carry">
                    Reporter le temps inutilisé au mois suivant
                    <input
                      type="checkbox"
                      role="switch"
                      checked={carry}
                      onChange={(e) => setCarry(e.target.checked)}
                    />
                  </label>
                )}
                <label className="field">
                  Alerte de crédit restant
                  <select value={warnMin} onChange={(e) => setWarnMin(Number(e.target.value))}>
                    <option value="0">À épuisement</option>
                    {[15, 30, 60, 90, 120, 180, 300].map((m) => (
                      <option key={m} value={m}>
                        {duration(m * 60)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </details>
          </div>
        )}
        <details className="cl-more">
          <summary className="between">
            Réglages du rapport
            <ChevronDown size={20} aria-hidden />
          </summary>
          <div className="stack">
            <label className="field">
              Durée de chaque activité
              <select value={roundingMin} onChange={(e) => setRoundingMin(Number(e.target.value))}>
                <option value="0">Durée réelle</option>
                {[5, 10, 15, 30].map((m) => (
                  <option key={m} value={m}>
                    Par tranche de {m} min
                  </option>
                ))}
              </select>
            </label>
            <p className="small muted">
              L’arrondi supérieur s’applique uniquement aux rapports. Le suivi conserve le temps réel.
            </p>
          </div>
        </details>
        {error && (
          <p className="cl-error small" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary wide">
          {client ? 'Enregistrer' : 'Créer le client'}
        </button>
        {client && (
          <button
            type="button"
            className="cl-link"
            disabled={data.timer?.clientId === client.id}
            onClick={() => setArchiving(true)}
          >
            <Archive size={16} aria-hidden />
            Archiver ce client
          </button>
        )}
        {client && data.timer?.clientId === client.id && (
          <p className="muted small">Terminez l’activité en cours avant d’archiver ce client.</p>
        )}
      </form>
    </Sheet>
  )
}
