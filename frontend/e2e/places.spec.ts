import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test'

/**
 * Places on the map: the driver picks the start and the destination from the
 * suggestions (the offices Karpul knows, pinned for everyone), the ride card
 * opens each place in the maps app and shows the route on a map, and a
 * passenger pins a new pickup point of their own by dropping it on the map.
 * The server has no outside services here (playwright.config.ts): the
 * suggestions are the known places, and the tiles answer nothing.
 */

function toast(page: Page, text: string) {
  return page.getByRole('status').filter({ hasText: text })
}

function attempt(info: TestInfo) {
  const n = info.retry + info.repeatEachIndex
  return (info.project.name === 'phone' ? 'P' : 'D') + (n ? String(n + 1) : '')
}

async function register(browser: Browser, username: string, first: string, last: string, options: object): Promise<Page> {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('tab', { name: 'Register' }).click()
  await page.getByLabel('First name').fill(first)
  await page.getByLabel('Surname').fill(last)
  await page.getByLabel('Username').fill(username)
  await page.getByLabel('Password', { exact: true }).fill('a-long-enough-password')
  await page.getByLabel('Repeat password').fill('a-long-enough-password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('radiogroup', { name: 'View' })).toBeVisible()
  // A new account gets the first-login tour, an overlay over the board.
  await page.getByRole('button', { name: 'Skip the tour' }).click()
  return page
}

test('places are suggested, pinned and shown on the map', async ({ browser }, info) => {
  const options = info.project.use
  const tag = attempt(info)
  const mira = await register(browser, `mira.${tag.toLowerCase()}`, 'Mira', `Maps ${tag}`, options)
  const toma = await register(browser, `toma.${tag.toLowerCase()}`, 'Toma', `Pins ${tag}`, options)

  await mira.getByRole('button', { name: 'New ride' }).click()

  await mira.getByRole('button', { name: /^My car/ }).click()
  const form = mira.getByRole('dialog', { name: 'Add ride' })
  await form.getByRole('radio', { name: 'My own car' }).click()
  await form.getByPlaceholder('e.g. grey Octavia').fill('Blue Clio')
  // The offices are suggested as you type, and come with their pins.
  await form.getByLabel('Pickup location').fill('Novi')
  await mira.getByRole('option', { name: /Novi Sad/ }).click()
  await expect(form.getByLabel('Pickup location')).toHaveValue('Novi Sad')
  await expect(form.getByRole('button', { name: 'Move the pin of Novi Sad' })).toBeVisible()
  // The map chip opens the place picker over everything: the saved places
  // are there before anything is typed, and one tap is the pick.
  await form.locator('.route-row').nth(1).getByRole('button', { name: 'Pick on the map' }).click()
  const places = mira.getByRole('dialog', { name: 'Drop-off location' })
  await expect(places.getByRole('heading', { name: 'Saved places' })).toBeVisible()
  await places.getByRole('button', { name: /^Beograd/ }).click()
  await expect(places).toBeHidden()
  await expect(form.getByLabel('Drop-off location')).toHaveValue('Beograd')
  // Again, to nudge the pin: the search narrows the list, and the map takes the whole picker.
  await form.getByRole('button', { name: 'Move the pin of Beograd' }).click()
  await places.getByLabel('Search places and addresses').fill('Beo')
  await expect(places.getByRole('button', { name: /^Novi Sad/ })).toBeHidden()
  await places.getByRole('button', { name: 'Move the pin on the map' }).click()
  await expect(places.getByLabel('Name')).toHaveValue('Beograd')
  await places.getByRole('button', { name: 'Use this point' }).click()
  await expect(places).toBeHidden()
  await expect(form).toBeVisible()
  await form.getByRole('button', { name: 'Add ride' }).click()
  await expect(toast(mira, 'Ride added.')).toBeAttached()

  // Toma opens it: each place opens in the maps app, by its pin.
  const row = toma.getByRole('button', { name: new RegExp(`Mira Maps ${tag} · Blue Clio`) })
  await expect(row).toBeVisible()
  await row.click()
  const card = toma.locator('.driver-card').first()
  await expect(card.getByRole('link', { name: 'Open Novi Sad in Maps' })).toHaveAttribute('href', /query=45\.27311%2C19\.82367/)
  await expect(card.locator('.trip-map-pinned')).toHaveCount(2)

  // The route on the map: inline in a wide pane, behind "Show on map" on a phone.
  const map = toma.getByRole('region', { name: 'Novi Sad to Beograd' })
  if (info.project.name === 'phone') await card.getByRole('button', { name: 'Show on map' }).click()
  await expect(map).toBeVisible()
  await expect(map.locator('.map-pin')).toHaveCount(2)
  if (info.project.name === 'phone') await toma.getByRole('dialog', { name: 'Novi Sad to Beograd' }).getByRole('button', { name: 'Close' }).click()

  // He gets in somewhere new: the same full-screen place picker as the ride
  // form, then moving its map (a zoom here) puts the pin where it stops, and a
  // last step asks where on the way.
  await toma.getByRole('button', { name: 'Get in this car' }).first().click()
  await toma.getByRole('dialog', { name: 'Where do you get in?' }).getByRole('button', { name: 'Somewhere else…' }).click()
  const picker = toma.getByRole('dialog', { name: 'New pickup point' })
  await expect(picker.getByRole('heading', { name: 'Saved places' })).toBeVisible()
  await picker.getByLabel('Search places and addresses').fill('Kod Spensa')
  await picker.getByRole('button', { name: 'Pick on the map' }).click()
  await expect(picker.getByLabel('Name')).toHaveValue('Kod Spensa')
  await expect(picker.getByText('Everyone in Karpul can see it.', { exact: false })).toBeVisible()
  await picker.getByRole('button', { name: 'Zoom in' }).click()
  await picker.getByRole('button', { name: 'Use this point' }).click()
  await expect(picker.getByText('On the map')).toBeVisible()
  await picker.getByRole('button', { name: 'Get in this car' }).click()
  await expect(picker).toBeHidden()
  await expect(toast(toma, `You're in with Mira Maps ${tag}.`)).toBeAttached()
  await expect(card.locator('.trip-place')).toHaveText(['Novi Sad', 'Kod Spensa', 'Beograd', 'Novi Sad'])
  await expect(card.locator('.trip-map-pinned')).toHaveCount(3)

  // Mira sees the new pin too, without reloading.
  const miraRow = mira.getByRole('button', { name: new RegExp(`Mira Maps ${tag} · Blue Clio`) })
  if ((await miraRow.getAttribute('aria-expanded')) !== 'true') await miraRow.click()
  await expect(mira.locator('.driver-card').first().locator('.trip-map-pinned')).toHaveCount(3)
})
