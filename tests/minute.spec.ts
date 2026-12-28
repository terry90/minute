import { expect, test, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import type { Data, NativeEvent } from '../src/types'
import { emptyData, start } from '../src/time'

const url = new URL('../dist/index.html', import.meta.url).href
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const input = (page: Page, name: string) => page.getByLabel(name, { exact: true })
const state = (page: Page): Promise<Data> => page.evaluate(() => JSON.parse(localStorage['minute.local.v1']))
const dial = (page: Page) => page.getByRole('dialog')
const at = Date.parse('2026-03-19T13:00:00Z')
const person = 'Cabinet Dupont'
async function createClient(page: Page, name: string) {
  await button(page, 'Ajouter un client').first().click()
  await page.getByLabel('Nom du client').fill(name)
  await button(page, 'Créer le client').click()
}
test('first launch, advance time offline across a reload, complete a note, download a PDF and back up', async ({
  page,
}) => {
  const network: string[] = []
  page.on('request', (req) => {
    if (/^https?:/.test(req.url())) network.push(req.url())
  })
  await page.clock.setFixedTime(at)
  await page.goto(url)
  await createClient(page, person)
  await button(page, 'Démarrer le chrono').click()
  await page.clock.setFixedTime(at + 5 * 60_000)
  await button(page, 'Pause').click()
  await page.reload()
  await page.clock.setFixedTime(at + 45 * 60_000)
  await button(page, 'Reprendre').click()
  await page.clock.setFixedTime(at + 55 * 60_000)
  await button(page, 'Terminer').click()
  await button(page, 'Compléter plus tard').click()
  await button(page, '1 objet à compléter').click()
  await page.getByText('Ajouter un objet').click()
  await input(page, 'Objet').fill('Création du compte Net-Entreprises')
  await button(page, 'Enregistrer').click()
  expect((await state(page)).entries[0]).toMatchObject({ seconds: 900, kind: 'work' })
  await button(page, 'Rapports').click()
  await button(page, 'Par jour').click()
  await button(page, 'Aperçu du PDF').click()
  const download = page.waitForEvent('download')
  await button(page, 'Partager le PDF').click()
  const pdf = await download
  expect(pdf.suggestedFilename()).toBe('Releve-Cabinet-Dupont-2026-03.pdf')
  expect((await readFile(await pdf.path())).subarray(0, 5).toString()).toBe('%PDF-')
  await button(page, 'Réglages').click()
  const exported = page.waitForEvent('download')
  await button(page, 'Exporter une sauvegarde').click()
  const backup = await readFile(await (await exported).path())
  const original = await state(page)
  expect(JSON.parse(backup.toString())).toEqual(original)
  await input(page, 'Nom affiché sur vos rapports').fill('Nouvelle signature')
  await button(page, 'Enregistrer le nom').click()
  await input(page, 'Fichier de sauvegarde').setInputFiles({
    name: 'Minute.json',
    buffer: backup,
    mimeType: 'application/json',
  })
  await button(page, 'Remplacer mes données').click()
  await page.reload()
  expect(await state(page)).toEqual(original)
  expect(network).toEqual([])
})

test('warm state, missed call deducted from a prior entry and charged once to another client', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.goto(url)
  await page.addStyleTag({ content: 'html {font-size:21px}' })
  await createClient(page, person)
  await button(page, 'Clients').click()
  await createClient(page, 'Atelier Martin')
  await button(page, 'Accueil').click()
  await button(page, 'Saisie manuelle').click()
  await dial(page).locator('select').selectOption({ label: person })
  await input(page, 'Objet').fill('Dossier')
  await button(page, '1 h 00').click()
  await button(page, 'Enregistrer').click()
  await page.getByText('Dossier').click()
  await button(page, 'Déduire un appel').click()
  await input(page, 'Minutes').fill('10')
  await button(page, 'Déduire 10 min').click()
  await expect(page.locator('.gap-time')).toBeVisible()
  expect((await page.locator('.gap-time').boundingBox())?.height).toBeLessThan(42)
  await button(page, 'Décider plus tard').click()
  await page.reload()
  await dial(page).getByText('Atelier Martin').click()
  await input(page, 'Objet').fill('Mutuelle')
  await button(page, 'Enregistrer').click()
  const { entries, clients, pending } = await state(page)
  expect(entries.map((e) => [clients.find((c) => c.id === e.clientId)?.name, e.kind, e.seconds])).toEqual([
    ['Atelier Martin', 'call', 600],
    [person, 'work', 3000],
  ])
  expect(pending).toEqual([])
  await button(page, 'Démarrer le chrono').click()
  await dial(page).getByText(person).click()
  await button(page, 'Pause').click()
  await expect(button(page, 'Reprendre')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

async function mockNative(page: Page) {
  const first = emptyData()
  first.clients.push({
    id: 'c',
    name: person,
    plan: 'hourly',
    color: 'mint',
    warnMin: 0,
    roundingMin: 0,
    allowanceMin: 0,
    archived: false,
    carry: false,
    since: '2026-01',
  })
  let saved = start(first, 'c', at)
  let events: NativeEvent[] = []
  const controls = { hold: false, release: () => {}, received: false }
  await page.exposeFunction('minuteMessage', async (m: { op: string; ack: string[]; data: string }) => {
    if (m.op === 'load') return { data: JSON.stringify(saved), events }
    if (m.op === 'events') {
      if (controls.hold) {
        controls.received = true
        await new Promise<void>((r) => {
          controls.release = r
        })
      }
      return events
    }
    if (m.op === 'save') {
      events = events.filter((e) => !m.ack.includes(e.id))
      saved = JSON.parse(m.data)
      return true
    }
    throw new Error(m.op)
  })
  await page.addInitScript(() => {
    const w = window as unknown as { webkit: unknown; minuteMessage: unknown }
    w.webkit = { messageHandlers: { minute: { postMessage: w.minuteMessage } } }
  })
  await page.clock.setFixedTime(at + 600000)
  await page.goto(url)
  await expect(button(page, 'Terminer')).toBeVisible()
  return {
    controls,
    saved: () => saved,
    emit: async (batch: NativeEvent[]) => {
      events = batch
      await page.evaluate(() => window.dispatchEvent(new Event('minute-events')))
    },
  }
}
test('a late native event batch is absorbed before stopping a timer on return', async ({ page }) => {
  const mock = await mockNative(page)
  mock.controls.hold = true
  const timerId = mock.saved().timer!.id
  await mock.emit([
    { id: 'p', type: 'pause', timerId, at: at + 30000 },
    { id: 'r', type: 'resume', timerId, at: at + 330000 },
  ])
  await expect.poll(() => mock.controls.received).toBe(true)
  await button(page, 'Terminer').click()
  expect(mock.saved().entries).toHaveLength(0)
  mock.controls.hold = false
  mock.controls.release()
  await expect.poll(() => mock.saved().entries[0]?.seconds).toBe(300)
  expect(mock.saved().pending[0].seconds).toBe(300)
})
test('unobserved hangup requires verification, deferred gap keeps the original timer safe', async ({
  page,
}) => {
  const mock = await mockNative(page)
  await mock.emit([
    { id: 's', type: 'callStart', callId: 'phone', at: at + 30000 },
    { id: 'e', type: 'callEnd', callId: 'phone', at: at + 330000, unknownDuration: true },
  ])
  await button(page, 'Décider plus tard').click()
  await button(page, 'Terminer').click()
  await button(page, 'Compléter plus tard').click()
  await page.getByText('Ajouter un objet').click()
  await expect(button(page, 'Supprimer l’activité')).toHaveCount(0)
  await input(page, 'Minutes').fill('2')
  await button(page, 'Confirmer la durée').click()
  await page.getByRole('button', { name: /Personnel/ }).click()
  await expect.poll(() => mock.saved().pending.length).toBe(0)
  expect(mock.saved().entries[0].seconds).toBe(300)
})

test('outgoing calls include waiting time, warn on a low package, and round only in reports', async ({
  page,
}) => {
  await page.clock.setFixedTime(at)
  await page.goto(url)
  await button(page, 'Ajouter un client').click()
  await page.getByLabel('Nom du client').fill(person)
  await page.getByLabel('Suivi du temps').selectOption('monthly')
  await input(page, 'Heures').fill('1')
  await page.getByText('Options du forfait').click()
  await page.getByRole('switch').check()
  await page.getByLabel('Alerte de crédit restant').selectOption('30')
  await page.getByText('Réglages du rapport').click()
  await page.getByLabel('Durée de chaque activité').selectOption('15')
  await button(page, 'Créer le client').click()
  await button(page, 'Appel').click()
  await button(page, 'Chronométrer un appel').click()
  await page.clock.setFixedTime(at + 31 * 60_000)
  await button(page, 'Terminer').click()
  await input(page, 'Objet').fill('Relance de la mutuelle')
  await button(page, 'Enregistrer').click()
  await page.getByText(/Reste 29 min/).click()
  await expect(page.getByText('31 min sur 1 h 00')).toBeVisible()
  await page.getByRole('button', { name: 'Rapport de ' + person }).click()
  await expect(page.getByText(/Temps réel de 31 min/)).toBeVisible()
  await expect(page.getByText('45 min').first()).toBeVisible()
  expect((await state(page)).entries[0]).toMatchObject({ kind: 'call', seconds: 1860 })
})
