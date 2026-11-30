import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * A named, private ride: the driver gives it a name and switches it private
 * in the form, a colleague sees it on the board with no way in, and the
 * moment the driver puts them on the guest list the same screen offers the
 * seat, live. The link the app would copy carries the ride's key.
 */

function toast(page: Page, text: string) {
  return page.getByRole('status').filter({ hasText: text })
}

async function register(browser: Browser, who: { username: string; first: string; last: string }, options: object): Promise<Page> {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('tab', { name: 'Register' }).click()
  await page.getByLabel('First name').fill(who.first)
  await page.getByLabel('Surname').fill(who.last)
  await page.getByLabel('Username').fill(who.username)
  await page.getByLabel('Password').fill('a-long-enough-password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('radiogroup', { name: 'View' })).toBeVisible()
  await page.getByRole('button', { name: 'Skip the tour' }).click()
  return page
}

test('a private ride opens for whoever the driver puts on the guest list', async ({ browser }, info) => {
  const options = info.project.use
  const tag = info.project.name === 'phone' ? 'P' : 'D'
  const zora = await register(browser, { username: `zora.priv.${tag.toLowerCase()}`, first: 'Zora', last: `Lazić ${tag}` }, options)
  const luka = await register(browser, { username: `luka.priv.${tag.toLowerCase()}`, first: 'Luka', last: `Ilić ${tag}` }, options)
  const lukaName = `Luka Ilić ${tag}`
  const rideName = `Mechanic run ${tag}`

  // Zora adds a ride with a name, for her guests only.
  await zora.getByRole('button', { name: 'New ride' }).click()
  await zora.getByRole('button', { name: /^My car/ }).click()
  const form = zora.getByRole('dialog', { name: 'Add ride' })
  await form.getByRole('radio', { name: 'Advanced' }).click()
  await form.getByPlaceholder('e.g. Team offsite').fill(rideName)
  await form.getByRole('radio', { name: 'My own car' }).click()
  await form.getByPlaceholder('e.g. grey Octavia').fill('Red Clio')
  await form.getByLabel('Pickup location').fill('Novi Sad')
  await form.getByLabel('Drop-off location').fill('Garage')
  await form.getByText('Private ride', { exact: true }).click()
  await expect(form.getByText('Your guest list is empty')).toBeVisible()
  await form.getByRole('button', { name: 'Add ride' }).click()
  await expect(toast(zora, 'Ride added.')).toBeAttached()

  // Luka sees it arrive under its name, with a lock where the seats would be and no way in.
  const row = luka.getByRole('button', { name: new RegExp(`^${rideName},`) })
  await expect(row).toBeVisible()
  await expect(row).toContainText('Private')
  await row.click()
  await expect(luka.getByText('Private ride. Zora picks who rides along.').first()).toBeVisible()
  await expect(luka.getByRole('button', { name: 'Get in this car' })).toHaveCount(0)
  // The server says the same to anyone who tries anyway.
  const token = await luka.evaluate(() => JSON.parse(localStorage.getItem('karpul.auth') ?? '{}').token as string)
  const rides = await (await luka.request.get('/api/rides', { headers: { Authorization: `Bearer ${token}` }, params: { from: isoDay(0), to: isoDay(7) } })).json()
  const ride = rides.find((r: { name: string }) => r.name === rideName)
  const refused = await luka.request.post(`/api/rides/${ride.id}/bookings`, {
    headers: { Authorization: `Bearer ${token}` },
    data: { passenger_name: lukaName },
  })
  expect(refused.status()).toBe(403)
  // The link the app copies names this very ride.
  expect(ride.share_key).toMatch(/^[0-9a-f]{10}$/)
  const preview = await (await luka.request.get(`/ride/${ride.id}?k=${ride.share_key}`)).text()
  expect(preview).toContain('og:title" content="A private ride"')
  expect(preview).not.toContain(rideName)

  // Zora puts Luka on her guest list, from the ride's own form.
  // Her next-ride card carries the name too; the row starts with it. Adding the
  // ride opened it already (its own screen on a phone, the pane on a wide screen).
  const zoraRow = zora.getByRole('button', { name: new RegExp(`^${rideName},`) })
  const open = (await zoraRow.getAttribute('aria-expanded')) === 'true' || (await zoraRow.getAttribute('aria-current')) === 'true'
  if (!open) await zoraRow.click()
  await zora.getByRole('button', { name: 'Edit', exact: true }).first().click()
  const edit = zora.getByRole('dialog', { name: 'Edit ride' })
  await edit.getByRole('button', { name: /^Guest list/ }).click()
  const guests = zora.getByRole('dialog', { name: 'Guest list' })
  await guests.getByRole('button', { name: 'Add a person' }).click()
  await guests.getByRole('combobox', { name: 'Search people' }).fill(`ilic ${tag}`)
  await guests.getByRole('option', { name: lukaName }).click()
  await expect(guests.getByText(lukaName)).toBeVisible()

  // Luka's open ride offers the seat without a reload, and takes him.
  const getIn = luka.getByRole('button', { name: 'Get in this car' }).first()
  await expect(getIn).toBeVisible()
  await getIn.click()
  await luka.getByRole('dialog', { name: 'Where do you get in?' }).getByRole('button', { name: /Start/ }).click()
  await expect(toast(luka, "You're in with Zora")).toBeAttached()
})

/** A local day `n` days from today, as the API writes days. */
function isoDay(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
