import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  BookOpen,
  CalendarClock,
  Check,
  ChevronRight,
  CircleAlert,
  FileText,
  Hourglass,
  ListPlus,
  NotebookPen,
  Pause,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  Play,
  Plus,
  Settings2,
  Square,
  Timer as Watch,
  UsersRound,
} from 'lucide-react'
import { Clients, ClientEditor } from './Clients'
import { EntryEditor, Correction } from './EntryEditor'
import { Reports } from './Reports'
import { Settings } from './Settings'
import { Activities, Journal, QuickNote, Classifier } from './Activity'
import { Sheet, Avatar } from './ui'
import { Mark, Scene } from './Scene'
import type { Store } from './bridge'
import { classify, correct, displayName, elapsed, event, finish, pause, resume, start } from './time'
import type { Client, Entry, Interruption } from './types'
import { clock, dateKey, dayLabel, duration, monthKey, uid } from './format'
import { balance, entriesWithTimer } from './balance'
import './home.css'

const tabs = [
  ['Accueil', Watch],
  ['Journal', BookOpen],
  ['Clients', UsersRound],
  ['Rapports', FileText],
] as const
type Target = (typeof tabs)[number][0]
type Modal =
  | { type: 'client'; c?: Client; returnTo?: Interruption }
  | { type: 'entry' | 'note'; e: Entry }
  | { type: 'pick'; kind: Entry['kind'] }
  | { type: 'classify'; gap: Interruption }
  | { type: 'correct'; id: string; max: number }
  | { type: 'settings' | 'phone' }
  | null

export function App({ store }: { store: Store }) {
  const { data, error } = useSyncExternalStore(store.subscribe, store.get)
  const { entries, timer, clients, pending, call } = data
  const commit = store.commit
  const [now, tick] = useState(Date.now)
  const [tab, setTab] = useState<Target>('Accueil')
  const [modal, open] = useState<Modal>(null)
  const [toast, say] = useState('')
  const [clientReport, setReport] = useState<string>()
  const [onlyMissing, setMissing] = useState(false)
  const toastTimer = useRef<number>(0)
  const [asked, setAsked] = useState<string[]>([])
  const notify = (message: string) => {
    say(message)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => say(''), 2800)
  }
  function go(tab: Target, c?: Client, missing = false) {
    say('')
    setReport(c?.id)
    setMissing(missing)
    setTab(tab)
    window.scrollTo(0, 0)
  }
  function close() {
    open(null)
  }
  function showCall(gap: Interruption) {
    setAsked((prev) => [...prev, gap.id])
    open({ type: 'classify', gap })
  }
  useEffect(() => {
    const refresh = () => tick(Date.now())
    const id = setInterval(refresh, timer || call ? 500 : 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [timer, call])
  useEffect(() => {
    const next = pending.find((g) => !asked.includes(g.id))
    if (!modal && next && !call) showCall(next)
  }, [pending, asked, modal, call])

  const active = clients.filter((c) => !c.archived)
  const who = (id: string) => clients.find((c) => c.id === id)!
  const today = entries.filter((e) => dateKey(e.start) === dateKey(now)).sort((a, b) => b.start - a.start)
  const todaysTotal = today.reduce((sum, e) => sum + e.seconds, 0)
  const missing = entries.filter((e) => !e.subject).length
  const tracked = timer ? elapsed(timer, now) : 0
  const first = !clients.length
  const running = timer && timer.runningSince !== null
  const measured = entriesWithTimer(data, now)
  const low = active.flatMap((c) => {
    const value = balance(c, measured, monthKey(now))
    return value?.low ? [{ c, remaining: value.remaining }] : []
  })
  const add = () => open({ type: 'client' })
  function saveClient(client: Client) {
    if (modal?.type !== 'client') return
    commit((d) => ({
      ...d,
      clients: modal.c ? d.clients.map((c) => (c.id === client.id ? client : c)) : [...d.clients, client],
    }))
    if (modal.returnTo) showCall(modal.returnTo)
    else close()
    notify(modal.c ? 'Fiche mise à jour' : 'Client ajouté')
  }
  function edit(e: Entry) {
    const linked = pending.find((g) => g.uncertain && g.timerId === e.id)
    if (linked) return showCall(linked)
    open({ type: 'entry', e })
  }
  function newEntry(kind: Entry['kind']) {
    if (!active.length) return add()
    edit({
      id: uid(),
      subject: '',
      kind,
      start: Date.now(),
      seconds: 0,
      clientId: active.length === 1 ? active[0].id : '',
    })
  }
  function save(e: Entry) {
    commit((d) => ({
      ...d,
      entries: d.entries.some((x) => x.id === e.id)
        ? d.entries.map((x) => (x.id === e.id ? e : x))
        : [e, ...d.entries],
    }))
    close()
    notify('Activité enregistrée')
  }
  function begin(c: Client, kind: Entry['kind']) {
    const at = Date.now()
    tick(at)
    void store.control(() => commit((d) => start(d, c.id, at, kind)))
    close()
    go('Accueil')
  }
  function choose(kind: Entry['kind']) {
    if (!active.length) return add()
    if (active.length === 1) return begin(active[0], kind)
    open({ type: 'pick', kind })
  }
  function stop() {
    if (!timer) return
    const at = Date.now()
    void store.control(() => {
      commit((d) => (d.timer?.id === timer.id && !d.call ? finish(d, at) : d))
      const entry = store.get().data.entries.find((x) => x.id === timer.id)
      if (entry) open({ type: 'note', e: entry })
    })
  }
  function toggle(interrupt = false) {
    const at = Date.now()
    tick(at)
    void store.control(() =>
      commit((d) => {
        if (!timer || d.timer?.id !== timer.id || d.call) return d
        if (!running) return resume(d, at)
        return pause(d, at, interrupt ? 'break' : 'manual')
      }),
    )
  }
  function showCorrection(id: string, seconds: number) {
    open({ type: 'correct', id, max: seconds - 1 })
  }
  function correctNow(id: string, seconds: number) {
    void store.control(() => {
      const previous = store.get().data
      commit((d) => correct(d, id, seconds, Date.now()))
      close()
      if (previous === store.get().data) notify('La durée a changé. Vérifiez le chrono.')
    })
  }
  function assign(gap: Interruption, e: Entry | null, seconds: number, restore: boolean) {
    commit((d) => classify(d, gap, e, seconds, restore))
    close()
    if (e) open({ type: 'note', e })
    else notify('Appel personnel écarté')
  }
  const currentEntry = modal?.type === 'entry' ? modal.e : null
  const existing = currentEntry && entries.some((e) => e.id === currentEntry.id)
  const home = tab === 'Accueil'
  let status = 'En cours'
  if (timer?.kind === 'call') status = 'Appel en cours'
  if (timer?.reason === 'manual') status = 'En pause'
  if (timer?.reason === 'break' || call) status = 'Interruption'
  return (
    <>
      <main className="content">
        <header className="between masthead">
          <div className="row wordmark">
            <Mark />
            Minute
          </div>
          <button className="icon gear" aria-label="Réglages" onClick={() => open({ type: 'settings' })}>
            <Settings2 size={22} />
          </button>
        </header>
        {error && (
          <div role="alert" className="card stack">
            <p>Vos dernières modifications ne sont peut-être pas enregistrées.</p>
            <button className="primary" onClick={store.retry}>
              Réessayer
            </button>
          </div>
        )}
        {!home && timer && (
          <button className="return row" onClick={() => go('Accueil')}>
            <Watch size={20} />
            <span className="grow line">{who(timer.clientId).name}</span>
            {clock(tracked)}
            <ChevronRight size={16} />
          </button>
        )}
        {home ? (
          <div className="stack home">
            <div className="title">
              <p className="small muted">{dayLabel(now)}</p>
              <h1>{displayName ? 'Bonjour ' + displayName : 'Bonjour'}</h1>
            </div>
            {first ? (
              <div className="intro">
                <div className="landscape">
                  <Scene intro />
                </div>
                <div className="intro-text stack">
                  <h2>Votre premier client</h2>
                  <p className="muted">
                    Un nom suffit pour démarrer le chrono. Vous pourrez préciser son forfait plus tard.
                  </p>
                  <button className="primary wide" onClick={add}>
                    <Plus size={20} />
                    Ajouter un client
                  </button>
                </div>
              </div>
            ) : (
              <>
                <section className="hero">
                  <Scene />
                  {timer ? (
                    <div className="hero-top">
                      <div className="row hero-title">
                        <span className={'dot ' + (running ? 'pulse' : '')} />
                        {status}
                      </div>
                      <div className="time-face" role="timer">
                        {clock(tracked)}
                      </div>
                      <h3 className="timer-client line">{who(timer.clientId).name}</h3>
                    </div>
                  ) : (
                    <div className="hero-top">
                      <div className="row hero-title">
                        <CalendarClock size={17} />
                        Temps du jour
                      </div>
                      <div className="time-face total">{clock(todaysTotal)}</div>
                    </div>
                  )}
                  {timer ? (
                    <div className="controls row">
                      <button className="go grow" onClick={() => toggle()} disabled={!!call}>
                        {running ? (
                          <>
                            <Pause size={18} fill="currentColor" />
                            Pause
                          </>
                        ) : (
                          <>
                            <Play size={18} fill="currentColor" />
                            Reprendre
                          </>
                        )}
                      </button>
                      <button className="stop" onClick={stop} disabled={!!call}>
                        <Square size={15} fill="currentColor" />
                        Terminer
                      </button>
                    </div>
                  ) : (
                    <button className="go" onClick={() => choose('work')} disabled={!!call}>
                      <Play fill="currentColor" size={18} />
                      {call ? 'Appel en cours' : 'Démarrer le chrono'}
                    </button>
                  )}
                </section>
                <div className="actions row">
                  <button onClick={() => newEntry('work')}>
                    <ListPlus size={21} />
                    Saisie manuelle
                  </button>
                  <button disabled={!!call} onClick={() => open({ type: 'phone' })}>
                    <Phone size={18} />
                    Appel
                  </button>
                </div>
              </>
            )}
            {pending.map((g) => (
              <button key={g.id} className="prompt row" onClick={() => showCall(g)}>
                <PhoneIncoming size={20} />
                <span className="grow">Appel à attribuer · {duration(g.seconds)}</span>
                <ChevronRight size={18} />
              </button>
            ))}
            {call && (
              <button
                className="prompt row"
                onClick={() =>
                  void store.control(() => {
                    for (const callId of call.ids)
                      commit((d) =>
                        event(d, {
                          id: uid(),
                          callId,
                          at: Date.now(),
                          type: 'callEnd',
                          unknownDuration: true,
                        }),
                      )
                  })
                }
              >
                <Phone size={18} />
                L’appel est terminé ? Vérifier la durée
              </button>
            )}
            {!first && !!missing && (
              <button className="prompt row" onClick={() => go('Journal', undefined, true)}>
                <NotebookPen size={20} />
                <span className="grow">
                  {missing === 1 ? '1 objet à compléter' : missing + ' objets à compléter'}
                </span>
                <ChevronRight size={18} />
              </button>
            )}
            {low.map(({ c, remaining }) => (
              <button key={c.id} className="prompt low row" onClick={() => go('Clients')}>
                <CircleAlert size={20} />
                <span className="grow">
                  {c.name} ·{' '}
                  {remaining < 0 ? 'Dépassement de ' + duration(-remaining) : 'Reste ' + duration(remaining)}
                </span>
                <ChevronRight size={18} />
              </button>
            ))}
            {first ? (
              <div className="guide stack">
                <div className="row">
                  <span className="avatar mint">
                    <Watch size={21} />
                  </span>
                  <div>
                    <h3>Au fil de la journée</h3>
                    <p className="muted small">Chronométrez une activité ou ajoutez sa durée après coup.</p>
                  </div>
                </div>
                <div className="row">
                  <span className="avatar honey">
                    <FileText size={21} />
                  </span>
                  <div>
                    <h3>À la fin du mois</h3>
                    <p className="muted small">Relisez et partagez un relevé PDF pour chaque client.</p>
                  </div>
                </div>
              </div>
            ) : (
              <section>
                <div className="between section-title">
                  <h2>Aujourd’hui</h2>
                  <button className="text-button" onClick={() => go('Journal')}>
                    Journal
                    <ChevronRight size={16} />
                  </button>
                </div>
                {today.length ? (
                  <Activities entries={today} data={data} edit={edit} />
                ) : (
                  <div className="empty row">
                    <span className="avatar neutral">
                      <Hourglass size={21} />
                    </span>
                    <p className="muted small">
                      Vos activités de la journée apparaîtront ici une fois terminées.
                    </p>
                  </div>
                )}
              </section>
            )}
          </div>
        ) : (
          <>
            <div className="between tabtitle">
              <h1>{tab}</h1>
              {tab === 'Clients' && (
                <button className="icon primary" aria-label="Ajouter un client" onClick={add}>
                  <Plus />
                </button>
              )}
              {tab === 'Journal' && (
                <button
                  className="icon primary"
                  aria-label="Ajouter une activité"
                  onClick={() => newEntry('work')}
                >
                  <Plus />
                </button>
              )}
            </div>
            {tab === 'Clients' && (
              <Clients
                now={now}
                data={data}
                commit={commit}
                notify={notify}
                add={add}
                edit={(c) => open({ type: 'client', c })}
                report={(c) => go('Rapports', c)}
              />
            )}
            {tab === 'Rapports' && (
              <Reports
                data={data}
                commit={commit}
                notify={notify}
                edit={edit}
                initialClientId={clientReport}
                onAddClient={add}
              />
            )}
            {tab === 'Journal' && <Journal data={data} edit={edit} initialMissing={onlyMissing} />}
          </>
        )}
      </main>
      <nav aria-label="Navigation principale">
        {tabs.map(([name, Icon]) => (
          <button key={name} onClick={() => go(name)} aria-current={tab === name ? 'page' : undefined}>
            <span>
              <Icon size={22} />
            </span>
            {name}
          </button>
        ))}
      </nav>
      {toast && !modal && (
        <div className="toast row" role="status">
          <Check size={18} />
          {toast}
        </div>
      )}
      {modal?.type === 'settings' && <Settings data={data} commit={commit} notify={notify} onClose={close} />}
      {modal?.type === 'client' && (
        <ClientEditor data={data} client={modal.c} onSave={saveClient} onClose={close} />
      )}
      {modal?.type === 'pick' && (
        <Sheet title="Pour quel client ?" onClose={close}>
          <div className="activities">
            {active.map((c) => (
              <button className="activity row" key={c.id} onClick={() => begin(c, modal.kind)}>
                <Avatar client={c} />
                <span className="grow">{c.name}</span>
                <Play size={16} fill="currentColor" />
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {modal?.type === 'phone' && (
        <Sheet title="Appel" onClose={close}>
          <div className="stack">
            {!timer && (
              <button className="primary" onClick={() => choose('call')}>
                <PhoneOutgoing size={20} />
                Chronométrer un appel
              </button>
            )}
            {timer && running && (
              <button
                className="primary"
                onClick={() => {
                  toggle(true)
                  close()
                }}
              >
                <PhoneCall size={18} />
                Interrompre pour un appel
              </button>
            )}
            {timer?.reason === 'break' && (
              <button
                className="primary"
                onClick={() => {
                  toggle()
                  close()
                }}
              >
                Fin de l’appel et reprise
              </button>
            )}
            {timer?.kind === 'work' && (
              <button
                disabled={tracked < 2}
                className="secondary"
                onClick={() => showCorrection(timer.id, tracked)}
              >
                Déduire un appel du chrono
              </button>
            )}
            <button className="secondary" onClick={() => newEntry('call')}>
              <Plus size={20} />
              Ajouter un appel passé
            </button>
            <p className="muted small">
              Minute ne lit pas votre historique téléphonique. Si un appel vous échappe, vous pouvez aussi le
              déduire d’une activité dans le journal.
            </p>
          </div>
        </Sheet>
      )}
      {currentEntry && (
        <EntryEditor
          entry={currentEntry}
          data={data}
          onClose={close}
          onSave={save}
          onDelete={
            existing
              ? () => {
                  commit((d) => ({ ...d, entries: d.entries.filter((x) => x.id !== currentEntry.id) }))
                  close()
                  notify('Activité supprimée')
                }
              : undefined
          }
          onCorrect={
            existing && currentEntry.seconds > 1
              ? () => showCorrection(currentEntry.id, currentEntry.seconds)
              : undefined
          }
        />
      )}
      {modal?.type === 'note' && (
        <QuickNote entry={modal.e} client={who(modal.e.clientId)} onSave={save} onClose={close} />
      )}
      {modal?.type === 'correct' && (
        <Correction
          maxSeconds={modal.max}
          onCorrect={(seconds) => correctNow(modal.id, seconds)}
          onClose={close}
        />
      )}
      {modal?.type === 'classify' && (
        <Classifier
          key={modal.gap.id}
          clients={active}
          gap={modal.gap}
          close={close}
          add={() => open({ type: 'client', returnTo: modal.gap })}
          save={(e, s, r) => assign(modal.gap, e, s, r)}
        />
      )}
    </>
  )
}
