import { expect, test, type Browser, type Page } from '@playwright/test'

/**
 * A named, private ride: the driver gives it a name and switches it private
 * in the form, and for a colleague it does not exist until the driver puts
 * them on the guest list, when it turns up on their board, live, with a seat
 * for them. The link the app would copy carries the ride's key.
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
  await page.getByLabel('Password', { exact: true }).fill('a-long-enough-password')
  await page.getByLabel('Repeat password').fill('a-long-enough-password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('radiogroup', { name: 'View' })).toBeVisible()
  await page.getByRole('button', { name: 'Skip the tour' }).click()
  return page
}

test('a private ride is there only for whoever the driver puts on the guest list', async ({ browser }, info) => {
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
  await expect(form.getByText('Your guest list is empty', { exact: false })).toBeVisible()
  await form.getByRole('button', { name: 'Add ride' }).click()
  await expect(toast(zora, 'Ride added.')).toBeAttached()

  // Zora has it on her board. For Luka it does not exist: not in the list the
  // server gives him, not by its id, and not on his screen.
  const tokenOf = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('karpul.auth') ?? '{}').token as string)
  const boardOf = async (page: Page) => {
    const res = await page.request.get('/api/rides', { headers: { Authorization: `Bearer ${await tokenOf(page)}` }, params: { from: isoDay(0), to: isoDay(7) } })
    return (await res.json()) as { id: number; name: string; share_key: string }[]
  }
  const ride = (await boardOf(zora)).find((r) => r.name === rideName)!
  expect(ride.share_key).toMatch(/^[0-9a-f]{10}$/)
  expect((await boardOf(luka)).some((r) => r.name === rideName)).toBe(false)
  const lukaAuth = { Authorization: `Bearer ${await tokenOf(luka)}` }
  expect((await luka.request.get(`/api/rides/${ride.id}`, { headers: lukaAuth })).status()).toBe(404)
  expect((await luka.request.post(`/api/rides/${ride.id}/bookings`, { headers: lukaAuth, data: { passenger_name: lukaName } })).status()).toBe(404)
  const row = luka.getByRole('button', { name: new RegExp(`^${rideName},`) })
  await expect(row).toHaveCount(0)
  // Its link's preview says only that it is a private ride.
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

  // The ride turns up on Luka's board without a reload, and takes him.
  await expect(row).toBeVisible()
  await row.click()
  await luka.getByRole('button', { name: 'Get in this car' }).first().click()
  await luka.getByRole('dialog', { name: 'Where do you get in?' }).getByRole('button', { name: /Start/ }).click()
  await expect(toast(luka, "You're in with Zora")).toBeAttached()
})

/** A local day `n` days from today, as the API writes days. */
function isoDay(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
