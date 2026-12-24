import { expect, test, type APIRequestContext, type Browser, type Page, type TestInfo } from '@playwright/test'

/**
 * The admins' side, and a shared car whose driver is not going handed to a passenger.
 *
 * An admin is an account whose username is in `KARPUL_ADMINS`
 * (playwright.config.ts lists one per project and attempt). Each test puts its
 * own car in the pool through the API, so the projects running side by side on
 * one database never book each other's car; what the test is about happens on
 * screen, the scaffolding around it through the API.
 */

/** A tag per project and attempt: a retry runs on the same database, so it signs up people (and cars) of its own. */
function attempt(info: TestInfo) {
  const n = info.retry + info.repeatEachIndex
  return (info.project.name === 'phone' ? 'P' : 'D') + (n ? String(n + 1) : '')
}

type Who = { username: string; first: string; last: string }

function toast(page: Page, text: string) {
  return page.getByRole('status').filter({ hasText: text })
}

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

/** The page's own session, for the setup calls made beside the screen. */
async function api(page: Page): Promise<{ request: APIRequestContext; headers: Record<string, string> }> {
  const token = await page.evaluate(() => (JSON.parse(localStorage.getItem('karpul.auth') ?? '{}') as { token?: string }).token)
  expect(token).toBeTruthy()
  return { request: page.request, headers: { Authorization: `Bearer ${token}` } }
}

async function post(page: Page, path: string, data: object) {
  const { request, headers } = await api(page)
  const res = await request.post(path, { headers, data })
  expect(res.ok(), `${path}: ${res.status()} ${await res.text()}`).toBe(true)
  return res.json()
}

async function addCar(admin: Page, tag: string) {
  return post(admin, '/api/cars/corporate', { name: `Pool ${tag}`, plate: `NS-E2E-${tag}`, passenger_seats: 4 })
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

/** A ride's row on the board, by its driver and its car's name ("Pool TP" and not "Pool TP2"). */
function row(page: Page, driver: string, carName: string) {
  return page.getByRole('button', { name: new RegExp(`${driver} · ${carName}(?!\\d)`) })
}

test('a shared car past the share is asked for, approved by an admin, and a plate ticked off the garage list', async ({ browser }, info) => {
  const options = info.project.use
  const tag = attempt(info)
  const admin = await register(browser, { username: `boss.${tag.toLowerCase()}`, first: 'Boss', last: `Admin ${tag}` }, options)
  const car = await addCar(admin, tag)

  const mila = await register(browser, { username: `mila.${tag.toLowerCase()}`, first: 'Mila', last: `Jović ${tag}` }, options)
  const milaName = `Mila Jović ${tag}`
  // Today's share of the shared cars is taken already, early in the morning.
  await post(mila, '/api/rides', {
    ride_date: isoDay(0),
    car_type: 'corporate',
    corporate_car_id: car.id,
    origin: 'Novi Sad',
    destination: 'Beograd',
    departure_time: '05:00',
    return_time: '06:00',
    seats: 2,
  })
  // A fresh form rather than a copy of that ride (`prefill_rides`), so it asks for the day's working hours.
  const { request, headers } = await api(mila)
  expect((await request.patch('/api/auth/me', { headers, data: { prefill_rides: false } })).ok()).toBe(true)
  await mila.reload()

  // A second shared car today is past the share: the form offers to ask an admin.
  await mila.getByRole('button', { name: 'New ride' }).click()
  await mila.getByRole('button', { name: /^My car/ }).click()
  const form = mila.getByRole('dialog', { name: 'Add ride' })
  await form.getByRole('radio', { name: 'Shared car' }).click()
  await form.getByRole('button', { name: 'Which shared car' }).click()
  await mila.getByRole('option', { name: new RegExp(`^Pool ${tag}NS-E2E-${tag} `) }).click()
  await form.getByLabel('Pickup location').fill('Novi Sad')
  await form.getByLabel('Drop-off location').fill('Beograd')
  await form.getByRole('button', { name: 'Add ride' }).click()
  await form.getByRole('button', { name: 'Ask an admin to approve it' }).click()
  await expect(toast(mila, 'Added. The admins are asked to approve it.')).toBeAttached()
  // A ride waiting for approval may never go: the office hears about it once it is approved.
  await expect(mila.getByRole('dialog', { name: 'Let the office know' })).toHaveCount(0)
  const pending = mila.getByRole('button', { name: new RegExp(`${milaName} · ${car.name}(?!\\d)`) }).filter({ hasText: 'Awaiting approval' })
  await expect(pending).toBeVisible()

  // The admin finds it under Approvals and lets it through.
  await drawer(admin, info, /^Approvals/)
  const approvals = admin.getByRole('dialog', { name: 'Approvals' })
  // Every admin sees every ask, the other runs' too: this one is Mila's ("Mila Jović P", not "P2").
  const ask = approvals.getByRole('listitem').filter({ hasText: new RegExp(`${milaName}(?!\\d)`) })
  await expect(ask).toBeVisible()
  await ask.getByRole('button', { name: 'Approve' }).click()
  await expect(toast(admin, `Approved. ${milaName} has the car.`)).toBeAttached()
  await expect(ask).toHaveCount(0)
  await approvals.getByRole('button', { name: 'Close' }).first().click()

  // Mila's board drops the tag without a reload.
  await expect(pending).toHaveCount(0)

  // The approval's notification opens the mail to the office about that very ride,
  // the admins in copy. Mila says it went out, and that is on record.
  // Not only today's: with the other runs' cars taken today, the form opens on the first shared
  // car, finds its hours taken and moves to the next free day before this run's car is picked.
  const coming = await (await request.get(`/api/rides?from=${isoDay(0)}&to=${isoDay(60)}`, { headers })).json()
  const approved = coming.find((r: { driver_name: string; approval: string }) => r.driver_name === milaName && r.approval === 'approved')
  await mila.goto(`/ride/${approved.id}?mail=1`)
  const mail = mila.getByRole('dialog', { name: 'Let the office know' })
  await expect(mail).toContainText(`${car.name}`)
  await expect(mail).toContainText('is approved')
  // The sheet names people; their addresses only go into the mailto: link.
  await expect(mail).toContainText('Vesna Ardeljan')
  await expect(mail).toContainText(`Boss Admin ${tag}`)
  await expect(mail).not.toContainText('@')
  const href = mail.getByRole('link', { name: 'Open in email' })
  await expect(href).toHaveAttribute('href', /^mailto:vesna\.ardeljan@non\.se\.com\?cc=/)
  await expect(href).toHaveAttribute('href', new RegExp(`cc=[^&]*boss\\.admin\\.${tag.toLowerCase()}%40se\\.com`))
  await mail.getByRole('link', { name: 'Open in email' }).click()
  await mail.getByRole('button', { name: 'I sent it' }).click()
  await expect(toast(mila, 'Noted: the office has the mail.')).toBeAttached()
  await expect(mail).toHaveCount(0)
  const marked = await (await request.get(`/api/rides/${approved.id}`, { headers })).json()
  expect(marked.office_mailed_at).toBeTruthy()

  // An own car coming to the Beograd office gives its plate; the admin ticks it off.
  const plate = `BG-${tag}-77`
  await post(mila, '/api/rides', {
    ride_date: isoDay(1),
    car_type: 'own',
    car_name: 'Red Clio',
    plate,
    origin: 'Novi Sad',
    destination: 'Beograd',
    departure_time: '07:00',
    return_time: '16:00',
    seats: 3,
  })
  await drawer(admin, info, /^Garage list/)
  const garage = admin.getByRole('dialog', { name: 'Garage list' })
  const task = garage.getByRole('listitem').filter({ hasText: plate.toUpperCase() })
  await expect(task).toBeVisible()
  await task.getByRole('button', { name: 'Mark as added' }).click()
  await expect(task.getByText('On the list')).toBeVisible()
})

test('a shared car whose driver is not going is handed to a passenger', async ({ browser }, info) => {
  const options = info.project.use
  const tag = attempt(info)
  const admin = await register(browser, { username: `chief.${tag.toLowerCase()}`, first: 'Chief', last: `Admin ${tag}` }, options)
  const car = await addCar(admin, `T${tag}`)

  const teodor = await register(browser, { username: `teodor.${tag.toLowerCase()}`, first: 'Teodor', last: `Ilić ${tag}` }, options)
  const sara = await register(browser, { username: `sara.${tag.toLowerCase()}`, first: 'Sara', last: `Kostić ${tag}` }, options)
  const teodorName = `Teodor Ilić ${tag}`
  const saraName = `Sara Kostić ${tag}`
  // Tomorrow, so the ride has not left by the time it is handed over.
  await post(teodor, '/api/rides', {
    ride_date: isoDay(1),
    car_type: 'corporate',
    corporate_car_id: car.id,
    origin: 'Beograd',
    destination: 'Novi Sad',
    departure_time: '09:00',
    return_time: '18:00',
    seats: 3,
  })

  // Sara gets in.
  const saraRow = row(sara, teodorName, car.name)
  await expect(saraRow).toBeVisible()
  await saraRow.click()
  await sara.getByRole('button', { name: 'Get in this car' }).first().click()
  await sara.getByRole('dialog', { name: 'Where do you get in?' }).getByRole('button', { name: /Start/ }).click()
  await expect(toast(sara, `You're in with ${teodorName}.`)).toBeAttached()

  // Teodor is not going. Removing the ride asks first who drives instead,
  // and he hands it to Sara and gets out.
  const teodorRow = row(teodor, teodorName, car.name)
  if ((await teodorRow.getAttribute('aria-expanded')) !== 'true') await teodorRow.click()
  await expect(teodor.getByText(saraName).first()).toBeVisible()
  await teodor.getByRole('button', { name: 'Ride options' }).first().click()
  await teodor.getByRole('menuitem', { name: 'Remove ride' }).click()
  await expect(teodor.getByText('Not going? Give the car to a passenger').first()).toBeVisible()
  await teodor.getByRole('button', { name: saraName }).first().click()
  await teodor.getByRole('button', { name: 'Hand it over and get out' }).click()
  await expect(toast(teodor, `${saraName} drives now.`)).toBeAttached()

  // The ride is Sara's now, on both boards, live (every board shows every
  // ride, the other runs' too, so the checks stay on this one).
  const taken = row(sara, saraName, car.name)
  await expect(taken).toBeVisible()
  await expect(row(teodor, saraName, car.name)).toBeVisible()
})

test('an admin changes how many passengers a shared car takes', async ({ browser }, info) => {
  const tag = attempt(info)
  const admin = await register(browser, { username: `pool.${tag.toLowerCase()}`, first: 'Pola', last: `Seats ${tag}` }, info.project.use)
  await addCar(admin, `S${tag}`)

  await drawer(admin, info, /Shared cars/)
  const sheet = admin.getByRole('dialog', { name: 'Shared cars' })
  await sheet.getByRole('button', { name: `Options for Pool S${tag}`, exact: true }).click()
  await admin.getByRole('menuitem', { name: 'Edit' }).click()
  await sheet.getByRole('button', { name: 'More seats' }).click()
  await sheet.getByRole('button', { name: 'More seats' }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()

  await expect(sheet.getByText(`NS-E2E-S${tag} · 6 seats`)).toBeVisible()
  // And it is the car's, not only this screen's: the list says so after a reload.
  const { request, headers } = await api(admin)
  const cars = (await (await request.get('/api/cars/corporate', { headers })).json()) as { name: string; passenger_seats: number }[]
  const car = cars.find((c) => c.name === `Pool S${tag}`) as { id: number; name: string; passenger_seats: number }
  expect(car.passenger_seats).toBe(6)

  // A coming ride that offers all six holds them: the refusal is said where it is seen.
  await post(admin, '/api/rides', {
    ride_date: isoDay(1),
    car_type: 'corporate',
    corporate_car_id: car.id,
    origin: 'Novi Sad',
    destination: 'Beograd',
    departure_time: '07:00',
    return_time: '16:00',
    seats: 6,
  })
  await sheet.getByRole('button', { name: `Options for Pool S${tag}`, exact: true }).click()
  await admin.getByRole('menuitem', { name: 'Edit' }).click()
  await sheet.getByRole('button', { name: 'Fewer seats' }).click()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(toast(admin, 'already offers 6 seats in this car')).toBeVisible()
  await expect(sheet.getByText(`NS-E2E-S${tag} · 6 seats`)).toBeVisible()
})
