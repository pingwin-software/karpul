import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test'

/**
 * The bus: an admin sets up a provider and a line and makes the provider's
 * link, a colleague takes a seat, and the provider, with no account, posts
 * through its link what the colleague then sees live.
 *
 * The admin is `bus.<tag>` in `KARPUL_ADMINS` (playwright.config.ts). Every
 * run's provider and line stay on the one database, so the checks match this
 * run's names exactly, `(?!\d)` after the tag.
 */

/** A tag per project and attempt: a retry runs on the same database, so it signs up people of its own. */
function attempt(info: TestInfo) {
  const n = info.retry + info.repeatEachIndex
  return (info.project.name === 'phone' ? 'P' : 'D') + (n ? String(n + 1) : '')
}

type Who = { username: string; first: string; last: string }

async function register(browser: Browser, who: Who, options: object): Promise<Page> {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('tab', { name: 'Register' }).click()
  await page.getByLabel('First name').fill(who.first)
  await page.getByLabel('Surname').fill(who.last)
  await page.getByLabel('Username').fill(who.username)
  await page.getByLabel('Password', { exact: true }).fill('a-long-enough-password')
  await page.getByLabel('Repeat password').fill('a-long-enough-password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('radiogroup', { name: 'View' })).toBeVisible()
  // A new account gets the first-login tour, an overlay over the board.
  await page.getByRole('button', { name: 'Skip the tour' }).click()
  return page
}

function isoDay(offset: number) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The menu: the You tab on a phone, docked on a desktop. */
async function drawer(page: Page, info: TestInfo, item: RegExp) {
  if (info.project.name === 'phone') await page.getByRole('radio', { name: 'You' }).click()
  await page.getByRole('button', { name: item }).first().click()
}

test('an admin sets up the bus, a colleague takes a seat, and the provider says through its link what the colleague sees live', async ({ browser }, info) => {
  const options = info.project.use
  const tag = attempt(info)
  const provider = `Lasta ${tag}`
  const from = `Depot ${tag}`
  const to = `Office ${tag}`

  // The admin: a provider, a line that runs every day, and the provider's link.
  const admin = await register(browser, { username: `bus.${tag.toLowerCase()}`, first: 'Bus', last: `Admin ${tag}` }, options)
  await drawer(admin, info, /^Buses$/)
  const desk = admin.getByRole('dialog', { name: 'Buses' })
  await desk.getByRole('button', { name: 'Add a provider' }).click()
  const providerForm = admin.getByRole('dialog', { name: 'New provider' })
  await providerForm.getByLabel('Company').fill(provider)
  await providerForm.getByRole('button', { name: 'Save' }).click()
  await expect(desk.getByText(provider, { exact: true })).toBeVisible()

  await desk.getByRole('button', { name: 'Add a line' }).click()
  const lineForm = admin.getByRole('dialog', { name: 'New line' })
  // Every provider of every run is on this database, so the form asks which.
  const which = lineForm.getByRole('button', { name: 'Provider' })
  if (await which.isVisible()) {
    await which.click()
    await admin.getByRole('option', { name: new RegExp(`^${provider}$`) }).click()
  }
  await lineForm.getByLabel('From').fill(from)
  await lineForm.getByLabel('To', { exact: true }).fill(to)
  await lineForm.getByRole('button', { name: 'Sat' }).click()
  await lineForm.getByRole('button', { name: 'Sun' }).click()
  await lineForm.getByRole('button', { name: 'Save' }).click()
  await expect(desk.getByText(new RegExp(`${provider} · Every day · 30 seats`))).toBeVisible()

  await desk.getByRole('button', { name: new RegExp(`^${provider}$`) }).click()
  await admin.getByRole('menuitem', { name: 'Make a link' }).click()
  const link = (await desk.locator('.feed-url').innerText()).trim()
  expect(link).toMatch(/\/bus#[\w-]{20,}$/)

  // A colleague: New ride, the bus, tomorrow's departure.
  const rider = await register(browser, { username: `rider.${tag.toLowerCase()}`, first: 'Rita', last: `Rider ${tag}` }, options)
  await rider.getByRole('button', { name: 'New ride' }).click()
  await rider.getByRole('button', { name: /The bus/ }).click()
  const bus = rider.getByRole('dialog', { name: 'Bus' })
  await bus.getByRole('button', { name: 'Next day' }).click()
  const trip = bus.getByRole('listitem').filter({ hasText: new RegExp(`${from}(?!\\d)`) })
  await trip.getByRole('button', { name: 'Take a seat' }).click()
  await expect(trip.getByText("You're in")).toBeVisible()
  await expect(trip.getByRole('button', { name: 'Give up seat' })).toBeVisible()
  await bus.getByRole('button', { name: 'Close' }).click()
  // The seat is a row among tomorrow's rides.
  const seat = rider.getByRole('button', { name: new RegExp(`Bus, 07:00, ${from} to ${to}, ${provider}(?!\\d)`) })
  await expect(seat).toBeVisible()

  // The provider, with nothing but the link: how many are coming, and a notice.
  const context = await browser.newContext(options)
  const their = await context.newPage()
  await their.goto(link)
  await expect(their.getByRole('heading', { name: new RegExp(`${provider}$`) })).toBeVisible()
  await expect(their.getByText('1 of 30')).toBeVisible()
  await their.getByRole('radio', { name: 'Notice' }).click()
  await their.getByLabel('Message').fill(`Stops at the gate ${tag}.`)
  await their.getByRole('button', { name: 'Post' }).click()
  await expect(their.getByRole('status').filter({ hasText: 'Posted' })).toBeVisible()

  // The colleague sees it live, above the rides.
  await expect(rider.getByText(`Stops at the gate ${tag}.`)).toBeVisible()
  await rider.getByRole('button', { name: 'Got it' }).click()
  await expect(rider.getByText(`Stops at the gate ${tag}.`)).toBeHidden()

  // Then the provider calls tomorrow off (the same call its page makes): the row says so, live.
  const key = link.split('#')[1]
  const res = await their.request.post('/api/buses/provider/announcements', {
    headers: { 'X-Provider-Key': key },
    data: { kind: 'cancelled', line_id: null, day: isoDay(1), delay_minutes: null, body: '' },
  })
  expect(res.ok(), `${res.status()} ${await res.text()}`).toBe(true)
  await expect(rider.getByRole('button', { name: new RegExp(`${provider}, Cancelled`) })).toBeVisible()
  await expect(rider.getByText('The bus is cancelled')).toBeVisible()

  // A stranger with a made-up key gets the dead-link line, not the page.
  await their.goto('/bus#not-the-real-key-000000')
  await their.reload()
  await expect(their.getByText('This link does not work any more. Ask the office for a new one.')).toBeVisible()
})
