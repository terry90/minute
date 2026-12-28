import { useRef, useState } from 'react'
import { Check, FileDown, FolderOpen } from 'lucide-react'
import { maxBackupBytes, parseBackup } from './backup'
import { shareFile, isNative } from './bridge'
import { dateKey } from './format'
import type { Commit, Data, Notify } from './types'
import { Sheet } from './ui'
import './settings.css'

interface SettingsProps {
  data: Data
  commit: Commit
  notify: Notify
  onClose: () => void
}

function count(n: number, noun: string) {
  return n + ' ' + noun + (n > 1 ? 's' : '')
}

export function Settings({ data, commit, notify, onClose }: SettingsProps) {
  const [issuer, setIssuer] = useState(data.issuer)
  const [candidate, setCandidate] = useState<{ source: Data; backup: Data } | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [nameSaved, setNameSaved] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const active = Boolean(data.call || data.timer)
  const dirty = issuer.trim() !== data.issuer
  const blocked = busy || active || dirty

  async function exportFile() {
    if (blocked) return
    setBusy(true)
    setMessage('')
    try {
      const bytes = new TextEncoder().encode(JSON.stringify(data))
      if (bytes.length > maxBackupBytes) {
        setMessage('Le fichier dépasse la limite de 16 Mo par sauvegarde.')
        return
      }
      const sent = await shareFile(bytes, 'Minute-' + dateKey(Date.now()) + '.json')
      if (sent) setMessage('Sauvegarde exportée.')
    } catch {
      setMessage('Export impossible. Réessayez en choisissant un autre emplacement.')
    } finally {
      setBusy(false)
    }
  }

  async function read(file: File) {
    if (blocked) return
    setMessage('')
    if (file.size > maxBackupBytes) return setMessage('Ce fichier dépasse la limite de 16 Mo.')
    setBusy(true)
    try {
      const backup = parseBackup(await file.text())
      setCandidate({ source: data, backup })
    } catch (error) {
      setMessage(
        error instanceof Error && !(error instanceof DOMException)
          ? error.message
          : 'Impossible d’ouvrir ce fichier. Vérifiez qu’il est disponible sur l’iPhone.',
      )
    } finally {
      setBusy(false)
    }
  }

  if (candidate) {
    const { source, backup } = candidate
    const changed = source !== data
    return (
      <Sheet title="Restaurer la sauvegarde ?" onClose={() => setCandidate(null)}>
        <div className="stack">
          <div className="card field">
            <h3>{backup.issuer}</h3>
            <p>
              {count(backup.clients.length, 'client')} · {count(backup.entries.length, 'activité')}
            </p>
            {backup.pending.length > 0 && <p>{count(backup.pending.length, 'appel')} à attribuer</p>}
          </div>
          <p>
            Cette sauvegarde remplacera tous vos clients, vos activités et vos réglages sur cet appareil.
            Cette action est définitive.
          </p>
          {changed && (
            <p role="alert">Vos données ont changé entre-temps. Rouvrez la sauvegarde pour continuer.</p>
          )}
          <button type="button" className="secondary" onClick={() => setCandidate(null)}>
            Annuler
          </button>
          <button
            type="button"
            className="danger"
            disabled={changed || blocked}
            onClick={() => {
              commit((current) => (current === source ? backup : current))
              onClose()
              notify('Sauvegarde restaurée')
            }}
          >
            Remplacer mes données
          </button>
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet title="Réglages" onClose={onClose}>
      <div className="stack">
        <form
          className="field"
          onSubmit={(event) => {
            event.preventDefault()
            if (!issuer.trim() || !dirty) return
            setIssuer(issuer.trim())
            commit((current) => ({ ...current, issuer: issuer.trim() }))
            setNameSaved(true)
          }}
        >
          <label htmlFor="settings-issuer">Nom affiché sur vos rapports</label>
          <div className="row">
            <input
              id="settings-issuer"
              type="text"
              maxLength={80}
              required
              value={issuer}
              className="grow"
              onChange={(event) => {
                setIssuer(event.target.value)
                setMessage('')
                setNameSaved(false)
              }}
            />
            <button
              type="submit"
              className="primary settings-save"
              aria-label="Enregistrer le nom"
              disabled={busy || !dirty || !issuer.trim()}
            >
              <Check size={20} aria-hidden />
            </button>
          </div>
          {nameSaved && (
            <p className="muted small" role="status">
              Nom enregistré.
            </p>
          )}
        </form>
        <p className="small muted">
          Le forfait, le report des heures et les arrondis se règlent dans la fiche de chaque client.
        </p>

        <section className="card stack settings-files" aria-busy={busy}>
          <h3>Sauvegarde</h3>
          <p className="small muted">
            Ce fichier contient vos clients et leurs activités en clair. Gardez-le dans un endroit privé.
          </p>
          <button type="button" className="primary" disabled={blocked} onClick={exportFile}>
            <FileDown size={18} aria-hidden />
            Exporter une sauvegarde
          </button>
          <button
            type="button"
            className="secondary"
            disabled={blocked}
            onClick={() => fileInput.current?.click()}
          >
            <FolderOpen size={18} aria-hidden />
            Ouvrir une sauvegarde
          </button>
          <input
            ref={fileInput}
            hidden
            aria-label="Fichier de sauvegarde"
            type="file"
            accept=".json,application/json"
            disabled={blocked}
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (file) void read(file)
            }}
          />
          {active && (
            <p className="small muted">
              Terminez l’activité ou l’appel en cours pour accéder aux sauvegardes.
            </p>
          )}
          {!active && dirty && <p className="small muted">Enregistrez d’abord le nom de votre rapport.</p>}
          {message && (
            <p className="small" role="status">
              {message}
            </p>
          )}
        </section>
        <details className="settings-help">
          <summary>Comment suivre un appel ?</summary>
          <div className="small muted">
            {isNative ? (
              <>
                <p>
                  Minute peut reconnaître un appel décroché quand l’app est active. Elle ne reçoit aucun
                  numéro et ne lit pas votre historique. Choisissez un client après l’appel ou touchez «
                  Personnel » pour l’écarter.
                </p>
                <p>
                  Si l’iPhone suspend Minute, un appel peut passer inaperçu. Activez les activités en direct
                  pour mettre le chrono en pause depuis l’écran verrouillé. L’iPhone peut demander de vous
                  identifier.
                </p>
              </>
            ) : (
              <p>
                Dans cette version pour navigateur, les appels se saisissent à la main. La détection et les
                commandes de l’écran verrouillé nécessitent l’application iPhone.
              </p>
            )}
            <p>
              Un appel oublié ? Dans le journal, ouvrez le travail interrompu, puis choisissez « Déduire un
              appel ». La durée sera retirée une seule fois.
            </p>
            <p>
              Pour joindre un organisme, choisissez « Appel » puis « Chronométrer un appel » avant de composer
              le numéro. Le temps d’attente sera inclus.
            </p>
          </div>
        </details>
      </div>
    </Sheet>
  )
}
