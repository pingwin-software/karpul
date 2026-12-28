import { expect, test, type Page } from '@playwright/test'

/**
 * Which shared car is free is said where a car is picked, and a ride that is
 * not in the list (a past one) still opens from its link and after a reload.
 */

function isoDay(offset: number) {
  const d = new Date()
  d.setDate(d.getDate() + offset)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

async function post(page: Page, path: string, data: object) {
  const token = await page.evaluate(() => (JSON.parse(localStorage.getItem('karpul.auth') ?? '{}') as { token?: string }).token)
  const res = await page.request.post(path, { headers: { Authorization: `Bearer ${token}` }, data })
  expect(res.ok(), `${path}: ${res.status()} ${await res.text()}`).toBe(true)
  return res.json()
}

test('the car list says which car is free that day, and a past ride opens from its link', async ({ browser }, info) => {
  const n = info.retry + info.repeatEachIndex
  const tag = (info.project.name === 'phone' ? 'P' : 'D') + (n ? String(n + 1) : '')
  const context = await browser.newContext(info.project.use)
  const page = await context.newPage()
  await page.goto('/')
  await page.getByRole('tab', { name: 'Register' }).click()
  await page.getByLabel('First name').fill('Petar')
  await page.getByLabel('Surname').fill(`Pool ${tag}`)
  await page.getByLabel('Username').fill(`pool.${tag.toLowerCase()}`)
  await page.getByLabel('Password', { exact: true }).fill('a-long-enough-password')
  await page.getByLabel('Repeat password').fill('a-long-enough-password')
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByRole('button', { name: 'Skip the tour' }).click()

  const taken = await post(page, '/api/cars/corporate', { name: `Taken ${tag}`, plate: `NS-TKN-${tag}`, passenger_seats: 4 })
  await post(page, '/api/cars/corporate', { name: `Idle ${tag}`, plate: `NS-IDL-${tag}`, passenger_seats: 4 })
  const ride = { car_type: 'corporate', corporate_car_id: taken.id, seats: 3, driver_name: `Petar Pool ${tag}`, origin: 'Novi Sad', destination: 'HQ' }
  await post(page, '/api/rides', { ...ride, ride_date: isoDay(0), departure_time: '17:00', return_time: '20:00' })
  const past = await post(page, '/api/rides', { ...ride, ride_date: isoDay(-9), departure_time: '09:15', return_time: '16:00' })
  await page.reload()

  await page.getByRole('button', { name: 'New ride' }).click()
  await page.getByRole('button', { name: /You drive one of the shared cars/ }).click()
  const form = page.getByRole('dialog', { name: 'Add ride' })
  // Last ride's hours (09:15 to 16:00) are free today, so the form stays on today.
  await form.getByRole('button', { name: 'Which shared car' }).click()
  await page.getByRole('option', { name: new RegExp(`Idle ${tag}(?!\\d)`) }).click()
  await form.getByRole('button', { name: 'Which shared car' }).click()
  await expect(page.getByRole('option', { name: new RegExp(`Idle ${tag}(?!\\d).*Free all day`) })).toBeVisible()
  await expect(page.getByRole('option', { name: new RegExp(`Taken ${tag}(?!\\d).*Taken 17:00–20:00 \\(Petar\\)`) })).toBeVisible()

  await page.keyboard.press('Escape')
  await form.getByRole('button', { name: 'Close' }).click()
  await expect(form).toHaveCount(0)

  // Not in the list, which starts today, so its time is on screen only in the ride itself.
  await page.goto(`/ride/${past.id}`)
  await expect(page.getByText('09:15').first()).toBeVisible()
  await page.reload()
  await expect(page.getByText('09:15').first()).toBeVisible()
  // No row of the list passes for the open one.
  if (info.project.name === 'desktop') await expect(page.locator('.session[aria-current]')).toHaveCount(0)
  if (info.project.name === 'phone') {
    await page.getByRole('button', { name: 'Back', exact: true }).click()
    await expect(page.getByRole('radio')).toHaveCount(2)
  }
})
