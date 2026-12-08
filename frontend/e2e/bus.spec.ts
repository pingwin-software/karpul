import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test'

/**
 * The bus: an admin sets up a provider and a bus that runs once, tomorrow,
 * and makes the provider's link; a colleague sees it on the board and takes a
 * seat, and the provider, with no account, posts through its link what the
 * colleague then sees live.
 *
 * And the train: a colleague says they go by train, another comes along from
 * the board, and each sees the other live.
 *
 * The admin is `bus.<tag>` in `KARPUL_ADMINS` (playwright.config.ts). Every
 * run's provider, bus and trip stay on the one database, so the checks match
 * this run's names exactly, `(?!\d)` after the tag.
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

  // The admin: a provider, a bus that runs once (tomorrow, as the form starts out), and the provider's link.
  const admin = await register(browser, { username: `bus.${tag.toLowerCase()}`, first: 'Bus', last: `Admin ${tag}` }, options)
  await drawer(admin, info, /^Shared buses$/)
  const desk = admin.getByRole('dialog', { name: 'Shared buses' })
  await desk.getByRole('button', { name: 'Add a provider' }).click()
  const providerForm = admin.getByRole('dialog', { name: 'New provider' })
  await providerForm.getByLabel('Company').fill(provider)
  await providerForm.getByRole('button', { name: 'Save' }).click()
  await expect(desk.getByText(provider, { exact: true })).toBeVisible()

  await desk.getByRole('button', { name: 'Add a departure' }).click()
  const lineForm = admin.getByRole('dialog', { name: 'New departure' })
  // Every provider of every run is on this database, so the form asks which.
  const which = lineForm.getByRole('button', { name: 'Provider' })
  if (await which.isVisible()) {
    await which.click()
    await admin.getByRole('option', { name: new RegExp(`^${provider}$`) }).click()
  }
  await lineForm.getByLabel('From').fill(from)
  await lineForm.getByLabel('To', { exact: true }).fill(to)
  // Mostly a bus is hired for one day, so that is how a new one starts; the weekdays are the other choice.
  await expect(lineForm.getByRole('radio', { name: 'Once' })).toBeChecked()
  await lineForm.getByRole('radio', { name: 'Every week' }).click()
  await expect(lineForm.getByRole('button', { name: 'Sat' })).toBeVisible()
  await lineForm.getByRole('radio', { name: 'Once' }).click()
  await lineForm.getByRole('button', { name: 'Save' }).click()
  await expect(desk.getByText(new RegExp(`${provider}(?!\\d) · .+ · 30 seats`))).toBeVisible()

  await desk.getByRole('button', { name: new RegExp(`^${provider}$`) }).click()
  await admin.getByRole('menuitem', { name: 'Make a link' }).click()
  const link = (await desk.locator('.feed-url').innerText()).trim()
  expect(link).toMatch(/\/bus#[\w-]{20,}$/)

  // A colleague: a bus that runs once is on the board for everyone. New ride, the bus: its screen opens on the bus's day.
  const rider = await register(browser, { username: `rider.${tag.toLowerCase()}`, first: 'Rita', last: `Rider ${tag}` }, options)
  await expect(rider.getByRole('button', { name: new RegExp(`Bus, 07:00, ${from} to ${to}, ${provider}(?!\\d), 30 seats left`) })).toBeVisible()
  await rider.getByRole('button', { name: 'New ride' }).click()
  await rider.getByRole('button', { name: /^Shared bus.*hired bus/ }).click()
  const bus = rider.getByRole('dialog', { name: 'Shared bus' })
  const trip = bus.getByRole('listitem').filter({ hasText: new RegExp(`${from}(?!\\d)`) })
  await trip.getByRole('button', { name: 'Take a seat' }).click()
  await expect(trip.getByText("You're in")).toBeVisible()
  await expect(trip.getByRole('button', { name: 'Give up seat' })).toBeVisible()
  await bus.getByRole('button', { name: 'Close' }).click()
  // The row among tomorrow's rides now says the seat is theirs.
  const seat = rider.getByRole('button', { name: new RegExp(`Bus, 07:00, ${from} to ${to}, ${provider}(?!\\d), You're in`) })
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

test('a colleague says they go by train, another comes along, and each sees the other live', async ({ browser }, info) => {
  const options = info.project.use
  const tag = attempt(info)
  const from = `Station ${tag}`
  const to = `Centar ${tag}`

  // Tara: New ride, by train. The form starts an hour from now, so it only wants the way.
  const tara = await register(browser, { username: `train.${tag.toLowerCase()}`, first: 'Tara', last: `Train ${tag}` }, options)
  await tara.getByRole('button', { name: 'New ride' }).click()
  await tara.getByRole('button', { name: /By train or bus/ }).click()
  const form = tara.getByRole('dialog', { name: 'Going by train or bus' })
  await expect(form.getByRole('radio', { name: 'Train' })).toBeChecked()
  await form.getByLabel('From').fill(from)
  await form.getByLabel('To', { exact: true }).fill(to)
  await form.getByLabel('Note').fill(`Wagon 3 ${tag}`)
  await form.getByRole('button', { name: 'Post' }).click()
  await expect(form).toBeHidden()
  const hers = tara.getByRole('button', { name: new RegExp(`Train, \\d\\d:\\d\\d, ${from} to ${to}, Tara Train ${tag}(?!\\d), You're in`) })
  await expect(hers).toBeVisible()

  // Mila sees it on her board and comes along.
  const mila = await register(browser, { username: `mate.${tag.toLowerCase()}`, first: 'Mila', last: `Mate ${tag}` }, options)
  await mila.getByRole('button', { name: new RegExp(`Train, \\d\\d:\\d\\d, ${from} to ${to}, Tara Train ${tag}(?!\\d), 1 going`) }).click()
  const trip = mila.getByRole('dialog', { name: 'Train' })
  await expect(trip.getByText(`Wagon 3 ${tag}`)).toBeVisible()
  await trip.getByRole('button', { name: "I'm coming too" }).click()
  await expect(trip.getByRole('button', { name: 'Not coming after all' })).toBeVisible()
  await expect(trip.getByText('2 people going')).toBeVisible()
  await trip.getByRole('button', { name: 'Close' }).click()
  const theirs = mila.getByRole('button', { name: new RegExp(`${from} to ${to}, Tara Train ${tag}(?!\\d), You're in`) })
  await expect(theirs).toBeVisible()

  // Tara sees who is coming, live, and then is not going after all: the trip leaves Mila's board.
  await hers.click()
  const own = tara.getByRole('dialog', { name: 'Train' })
  await expect(own.getByText(`Mila Mate ${tag}`, { exact: true })).toBeVisible()
  await own.getByRole('button', { name: 'Call it off' }).click()
  await tara.getByRole('alertdialog').getByRole('button', { name: 'Call it off' }).click()
  await expect(own).toBeHidden()
  await expect(theirs).toBeHidden()
  await expect(hers).toBeHidden()
})
