import { useMemo, useState } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  FileText,
  Pencil,
  Share,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { sharePDF } from './bridge'
import { duration, monthKey, monthLabel } from './format'
import { prepareReport, renderReport, rowDate } from './pdf'
import type { Grouping, Page, Report } from './pdf'
import type { Commit, Data, Entry, Notify } from './types'
import { Avatar, Sheet } from './ui'
import './reports.css'

interface Props {
  data: Data
  commit: Commit
  notify: Notify
  edit: (entry: Entry) => void
  initialClientId?: string
  onAddClient?: () => void
}

function shiftMonth(month: string, delta: number) {
  const date = new Date(month + '-01T12:00:00')
  date.setMonth(date.getMonth() + delta)
  return monthKey(date.getTime())
}

function PreviewPage({ page }: { page: Page }) {
  return (
    <svg viewBox="0 0 595.28 841.89" fontFamily="Helvetica, Arial, sans-serif" aria-hidden="true">
      {page.map((p, i) => {
        if (p.kind === 'box')
          return <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} rx={p.radius} fill={p.color} />
        if (p.kind === 'dot') return <circle key={i} cx={p.x} cy={p.y} r={p.radius} fill={p.color} />
        return (
          <text
            key={i}
            x={p.x}
            y={p.y}
            fill={p.color}
            fontSize={p.size}
            fontWeight={p.bold ? 700 : 400}
            textAnchor={p.end ? 'end' : 'start'}
          >
            {p.text}
          </text>
        )
      })}
    </svg>
  )
}

type ReportPDF = ReturnType<typeof renderReport>

function Preview({ pdf, close }: { pdf: ReportPDF; close: () => void }) {
  const [zoom, setZoom] = useState(false)
  const [index, setIndex] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function share() {
    setBusy(true)
    setError('')
    try {
      if (await sharePDF(pdf.bytes, pdf.name)) close()
    } catch {
      setError('Partage impossible. Réessayez dans un instant.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet title="Aperçu du PDF" onClose={close}>
      <div className="stack">
        <div className="between">
          <div className="row">
            {pdf.pages.length > 1 && (
              <button
                className="icon"
                aria-label="Page précédente"
                disabled={!index}
                onClick={() => setIndex(index - 1)}
              >
                <ChevronLeft />
              </button>
            )}
            <span className="small" aria-live="polite">
              Page {index + 1} sur {pdf.pages.length}
            </span>
            {pdf.pages.length > 1 && (
              <button
                className="icon"
                aria-label="Page suivante"
                disabled={index === pdf.pages.length - 1}
                onClick={() => setIndex(index + 1)}
              >
                <ChevronRight />
              </button>
            )}
          </div>
          <button className="icon" aria-label={zoom ? 'Réduire' : 'Agrandir'} onClick={() => setZoom(!zoom)}>
            {zoom ? <ZoomOut /> : <ZoomIn />}
          </button>
        </div>
        <div key={index} className="rpt-paper" data-zoom={zoom}>
          <PreviewPage page={pdf.pages[index]} />
        </div>
        {error && (
          <span className="small" role="alert">
            {error}
          </span>
        )}
        <button className="primary wide" disabled={busy} onClick={share}>
          <Share size={19} />
          Partager le PDF
        </button>
      </div>
    </Sheet>
  )
}

export function Reports({ data, notify, commit, edit, initialClientId, onAddClient }: Props) {
  const [clientId, setClientId] = useState(initialClientId)
  const [month, setMonth] = useState(() => monthKey(Date.now()))
  const [grouping, setGrouping] = useState<Grouping>('sessions')
  const [pdf, setPdf] = useState<{ report: Report; file: ReportPDF } | null>(null)
  const [issuerDraft, setIssuerDraft] = useState<string | null>(null)
  const clients = [...data.clients].sort((a, b) => Number(a.archived) - Number(b.archived))
  const client = clients.find((c) => c.id === clientId) || clients[0]
  const report = useMemo(
    () => client && prepareReport(client, data.entries, month, grouping, data.issuer),
    [client, data.entries, month, grouping, data.issuer],
  )
  if (!client || !report)
    return (
      <div className="card stack rpt-empty">
        <FileText size={32} color="var(--green)" />
        <h2>Un relevé par client</h2>
        <p className="muted">
          Ajoutez un client et enregistrez une activité pour préparer votre premier PDF.
        </p>
        {onAddClient && (
          <button className="primary wide" onClick={onAddClient}>
            Ajouter un client
          </button>
        )}
      </div>
    )

  const count = report.sessions.length
  const last = data.entries.reduce(
    (max, entry) => (entry.clientId === client.id ? Math.max(max, entry.start) : max),
    0,
  )
  const latest = monthKey(Math.max(Date.now(), last))
  const ongoing = data.timer?.clientId === client.id && monthKey(data.timer.startedAt) === month
  const pending = data.pending.some((gap) => monthKey(gap.start) === month)
  function preview() {
    try {
      setPdf({ report, file: renderReport(report) })
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Impossible de préparer le PDF.')
    }
  }
  return (
    <div className="stack rpt">
      <div className="between">
        <button
          className="icon"
          aria-label="Mois précédent"
          disabled={month <= '1900-01'}
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft />
        </button>
        <h2 aria-live="polite">{monthLabel(month)}</h2>
        <button
          className="icon"
          aria-label="Mois suivant"
          disabled={month >= latest}
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          <ChevronRight />
        </button>
      </div>
      <section className="card stack">
        <label className="row rpt-client">
          <Avatar client={client} />
          <strong className="grow">
            {client.name}
            {client.archived && ' (archive)'}
          </strong>
          <ChevronDown size={20} />
          <select
            value={client.id}
            aria-label="Client du rapport"
            onChange={(event) => setClientId(event.target.value)}
          >
            {clients.map((c) => (
              <option value={c.id} key={c.id}>
                {c.name}
                {c.archived && ' (archive)'}
              </option>
            ))}
          </select>
        </label>
        {ongoing && <p className="muted small">L’activité en cours sera incluse une fois terminée.</p>}
        {pending && <p className="muted small">Les appels en attente d’attribution sont exclus du relevé.</p>}
        {count === 0 ? (
          <div className="stack rpt-empty rpt-divider">
            <FileText size={32} color="var(--green)" />
            <p>Aucune activité finalisée ce mois-ci.</p>
            {!!last && (
              <button className="secondary wide" onClick={() => setMonth(monthKey(last))}>
                Voir {monthLabel(monthKey(last)).toLocaleLowerCase('fr')}
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="rpt-divider">
              <div className="eyebrow">Total du mois</div>
              <div className="between rpt-total">
                <strong>{duration(report.seconds)}</strong>
                <span className="muted small">
                  {count} activité{count > 1 ? 's' : ''}
                </span>
              </div>
              {client.roundingMin > 0 && (
                <p className="muted small">
                  Temps réel de {duration(report.actual)}. Chaque activité est arrondie au palier supérieur de{' '}
                  {client.roundingMin} min.
                </p>
              )}
            </div>
            <div className="rpt-options" role="group" aria-label="Présentation du rapport">
              <button aria-pressed={grouping === 'sessions'} onClick={() => setGrouping('sessions')}>
                Par activité
              </button>
              <button aria-pressed={grouping === 'days'} onClick={() => setGrouping('days')}>
                Par jour
              </button>
            </div>
            {report.incomplete.length ? (
              <button className="secondary wide" onClick={() => edit(report.incomplete[0])}>
                <Pencil size={17} />
                Compléter les objets ({report.incomplete.length})
              </button>
            ) : (
              <button className="primary wide" onClick={preview}>
                <FileText size={19} />
                Aperçu du PDF
              </button>
            )}
          </>
        )}
      </section>
      {!!count && (
        <>
          <button className="between wide rpt-issuer small" onClick={() => setIssuerDraft(data.issuer)}>
            <span>
              Préparé par <strong>{data.issuer || 'À renseigner'}</strong>
            </span>
            <Pencil size={16} />
          </button>
          <section>
            <h2>Détail du relevé</h2>
            {report.rows.map((row) => (
              <div key={row.sessions[0].id} className="rpt-item">
                <div className="between">
                  <span className="small muted">{rowDate(row)}</span>
                  <strong>{duration(row.seconds)}</strong>
                </div>
                {row.sessions.map((entry, i) => (
                  <button key={entry.id} className="between wide rpt-subject" onClick={() => edit(entry)}>
                    {entry.subject.trim() ? (
                      <span>{row.subjects[i]}</span>
                    ) : (
                      <strong>Objet à compléter</strong>
                    )}
                    <Pencil size={15} />
                  </button>
                ))}
              </div>
            ))}
          </section>
        </>
      )}
      {issuerDraft !== null && (
        <Sheet title="Signature du relevé" onClose={() => setIssuerDraft(null)}>
          <form
            className="stack"
            onSubmit={(event) => {
              event.preventDefault()
              if (!issuerDraft.trim()) return
              commit((previous) => ({ ...previous, issuer: issuerDraft.trim() }))
              setIssuerDraft(null)
            }}
          >
            <label className="field">
              Nom affiché sur tous les PDF
              <input
                value={issuerDraft}
                onChange={(event) => setIssuerDraft(event.target.value)}
                maxLength={80}
              />
            </label>
            <button className="primary wide" disabled={!issuerDraft.trim()}>
              Enregistrer
            </button>
          </form>
        </Sheet>
      )}
      {pdf?.report === report && <Preview pdf={pdf.file} close={() => setPdf(null)} />}
    </div>
  )
}
