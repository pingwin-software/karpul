/**
 * Who sees what on the ride card: the rules `CarDetail` mirrors from the
 * server (`may_run`, `may_manage_seats`, `join_ride` on an unconfirmed ride,
 * the claim of an account-less driver). Each is one render and a look for the
 * control by its label, so a regression shows here long before e2e/.
 */
import { act } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { messages } from '../lib/i18n'
import type { Me } from '../lib/me'
import type { Ride } from '../lib/types'
import { aRide, quietFetch, render } from '../test/render'
import { CarDetail } from './CarDetail'

const ANA: Me = { id: 1, name: 'Ana Anić' }
const BOJAN: Me = { id: 2, name: 'Bojan Bojić' }
const MILA: Me = { id: 3, name: 'Mila Milić' }
const BOSS: Me = { id: 9, name: 'Šef Šefić', admin: true }

const t = () => messages().detail

function card(ride: Ride, me: Me, extra: { isPast?: boolean; onJoin?: (...args: unknown[]) => void; onHere?: (...args: unknown[]) => void; onNoShow?: (...args: unknown[]) => void; onGiveCar?: (...args: unknown[]) => void; onCancel?: (...args: unknown[]) => void } = {}) {
  const noop = vi.fn()
  const props = {
    ride,
    busy: false,
    isPast: extra.isPast ?? false,
    coming: true,
    onJoin: extra.onJoin ?? noop,
    onLeave: noop,
    onMovePickup: noop,
    onSaveRoute: vi.fn(async () => true),
    onShare: noop,
    onDownloadCalendar: noop,
    onCancelFollowing: noop,
    onAddPassenger: vi.fn(async () => undefined),
    onAddClient: vi.fn(async () => undefined),
    onCancel: extra.onCancel ?? noop,
    onEdit: noop,
    onDuplicate: noop,
    onApprove: noop,
    onDecline: noop,
    onClaim: noop,
    onTakeOver: noop,
    onPickDriver: vi.fn(async () => undefined),
    onGiveCar: extra.onGiveCar ?? noop,
    onConfirmRide: noop,
    onOfficeMail: noop,
    onAnswerChange: noop,
    onWithdrawChange: noop,
    onSuggestTime: vi.fn(async () => true),
    onLate: noop,
    onHere: extra.onHere ?? noop,
    onNoShow: extra.onNoShow ?? noop,
    onWait: noop,
    onLeaveLine: noop,
    onOdometer: noop,
    onError: noop,
  }
  return render(<CarDetail {...props} />, { me })
}

const withBojan = (overrides: Partial<Ride> = {}) =>
  aRide({
    bookings: [{ id: 11, passenger_id: 2, passenger_name: 'Bojan Bojić', pickup: '', created_at: '' }],
    free_seats: 1,
    ...overrides,
  })

beforeEach(quietFetch)

describe('CarDetail: running the ride', () => {
  it('gives the driver Edit and the seat controls', () => {
    const view = card(withBojan(), ANA)
    expect(view.host.querySelector('.driver-edit')).not.toBeNull()
    expect(view.button(t().removeName('Bojan Bojić'))).not.toBeNull()
    expect(view.button(t().getIn)).toBeNull()
  })

  it('gives an admin who does not drive the same', () => {
    const view = card(withBojan(), BOSS)
    expect(view.host.querySelector('.driver-edit')).not.toBeNull()
    expect(view.button(t().removeName('Bojan Bojić'))).not.toBeNull()
  })

  it('lets the driver hand the car to a passenger, who is asked about first', () => {
    const onGiveCar = vi.fn()
    const view = card(withBojan({ car_type: 'corporate', corporate_car_id: 1 }), ANA, { onGiveCar })
    act(() => view.button(t().rideOptions)!.click())
    const item = Array.from(document.querySelectorAll('[role="menuitem"]')).find((el) => el.textContent?.includes(t().giveCar)) as HTMLElement
    act(() => item.click())
    expect(view.text()).toContain(t().giveCarAsk)
    act(() => view.button('Bojan Bojić')!.click())
    expect(onGiveCar).toHaveBeenCalledWith(expect.anything(), 11)

    // Nobody to hand it to, or the driver's own car: no such item.
    for (const ride of [aRide({ car_type: 'corporate', corporate_car_id: 1 }), withBojan()]) {
      const other = card(ride, ANA)
      const kebab = other.button(t().rideOptions)!
      act(() => kebab.click())
      const menu = document.getElementById(kebab.getAttribute('aria-controls')!)!
      expect(menu.textContent).toContain(t().duplicate)
      expect(menu.textContent).not.toContain(t().giveCar)
    }
  })

  it('takes nobody else out of a shared car but for an admin', () => {
    const shared = withBojan({ car_type: 'corporate', corporate_car_id: 1 })
    expect(card(shared, ANA).button(t().removeName('Bojan Bojić'))).toBeNull()
    expect(card(shared, BOSS).button(t().removeName('Bojan Bojić'))).not.toBeNull()
  })

  it('asks the driver removing a shared car with people in it who drives instead', () => {
    const onGiveCar = vi.fn()
    const onCancel = vi.fn()
    const shared = withBojan({ car_type: 'corporate', corporate_car_id: 1, ride_date: '2999-01-01' })
    const removeItem = () =>
      Array.from(document.querySelectorAll('[role="menuitem"]')).find((el) => el.textContent?.includes(t().removeRide)) as HTMLElement
    const view = card(shared, ANA, { onGiveCar, onCancel })
    act(() => view.button(t().rideOptions)!.click())
    act(() => removeItem().click())
    expect(onCancel).not.toHaveBeenCalled()
    expect(view.text()).toContain(t().handOverAsk)
    act(() => view.button('Bojan Bojić')!.click())
    expect(onGiveCar).toHaveBeenCalledWith(expect.anything(), 11, true)

    // None of them can drive: then, and only then, the ride goes.
    act(() => view.button(t().rideOptions)!.click())
    act(() => removeItem().click())
    act(() => view.button(t().nobodyDrives)!.click())
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('gives a passenger neither, only Leave for their own seat', () => {
    const view = card(withBojan(), BOJAN)
    expect(view.host.querySelector('.driver-edit')).toBeNull()
    expect(view.button(t().leave)).not.toBeNull()
  })
})

describe('CarDetail: the passenger list', () => {
  const twoIn = (manage: boolean) =>
    aRide({
      seats: 3,
      free_seats: 1,
      passengers_manage: manage,
      bookings: [
        { id: 11, passenger_id: 2, passenger_name: 'Bojan Bojić', pickup: '', created_at: '' },
        { id: 12, passenger_id: 3, passenger_name: 'Mila Milić', pickup: '', created_at: '' },
      ],
    })

  it('lets a passenger take others out only while the driver allows it', () => {
    expect(card(twoIn(false), BOJAN).button(t().removeName('Mila Milić'))).toBeNull()
    expect(card(twoIn(true), BOJAN).button(t().removeName('Mila Milić'))).not.toBeNull()
  })

  it('never lets someone outside the car take anyone out', () => {
    expect(card(twoIn(true), { id: 4, name: 'Vuk Vukić' }).button(t().removeName('Mila Milić'))).toBeNull()
  })

  it('offers a free seat to someone not in the car, and none in the past', () => {
    expect(card(withBojan(), MILA).button(t().getIn)).not.toBeNull()
    expect(card(withBojan(), MILA, { isPast: true }).button(t().getIn)).toBeNull()
  })

  it('holds the seats of a ride its driver has not confirmed', () => {
    const view = card(withBojan({ unconfirmed: true }), MILA)
    expect(view.button(t().getIn)).toBeNull()
    expect(view.text()).toContain(t().unconfirmedWait('Ana Anić'))
    // Whoever runs it confirms it.
    expect(card(withBojan({ unconfirmed: true }), ANA).button(t().confirm)).not.toBeNull()
  })
})

describe('CarDetail: the driver', () => {
  it('shows Call the driver to everyone but the driver', () => {
    const ride = aRide({ driver_phone: '+381 60 123' })
    expect(card(ride, MILA).button(t().callDriver)).not.toBeNull()
    expect(card(ride, ANA).button(t().callDriver)).toBeNull()
  })

  it('offers This is me on an account-less ride under a similar name, past rides included', () => {
    const logRide = aRide({ driver_id: null, driver_name: 'Mila Milic' })
    expect(card(logRide, MILA, { isPast: true }).button(t().claim)).not.toBeNull()
    expect(card(logRide, BOJAN).button(t().claim)).toBeNull()
  })

  it('asks the passengers, gives an admin Pick a driver and Cancel, and tells everyone the deadline', () => {
    const driverless = withBojan({ needs_driver: true, driver_deadline: '2099-01-01T18:00:00' })
    const passenger = card(driverless, BOJAN)
    expect(passenger.button(t().takeOver)).not.toBeNull()
    expect(passenger.button(t().pickDriver)).toBeNull()
    const admin = card(driverless, BOSS)
    expect(admin.button(t().pickDriver)).not.toBeNull()
    expect(admin.button(t().cancelDriverless)).not.toBeNull()
    expect(admin.button(t().takeOver)).toBeNull()
    const outsider = card(driverless, MILA)
    expect(outsider.button(t().pickDriver)).toBeNull()
    expect(outsider.host.querySelector('.approval-deadline')?.textContent).toContain('18:00')
  })

  it('shows an admin Approve on a pending shared car, and nobody else', () => {
    const pending = aRide({ approval: 'pending' })
    expect(card(pending, BOSS).button(t().approve)).not.toBeNull()
    expect(card(pending, MILA).button(t().approve)).toBeNull()
  })

  it('puts each passenger beside the place they get in at on the route, yours ringed', () => {
    const ride = aRide({
      stops: ['Zemun'],
      bookings: [
        { id: 11, passenger_id: 2, passenger_name: 'Bojan Bojić', pickup: '', created_at: '' },
        { id: 12, passenger_id: 3, passenger_name: 'Mila Milić', pickup: 'Zemun', created_at: '' },
      ],
    })
    const view = card(ride, MILA)
    const atStart = view.host.querySelector('.trip-start .trip-who')
    const atZemun = view.host.querySelector('.trip-via .trip-who')
    expect(atStart?.getAttribute('aria-label')).toBe(t().getInHere(['Bojan Bojić']))
    expect(atZemun?.getAttribute('aria-label')).toBe(t().getInHere(['Mila Milić']))
    expect(atZemun?.querySelector('.trip-face-me')).not.toBeNull()
    expect(atStart?.querySelector('.trip-face-me')).toBeNull()
  })

  it('asks where you get in after Get in, and takes the seat at the place tapped', () => {
    const onJoin = vi.fn()
    const view = card(aRide({ stops: ['Zemun'] }), MILA, { onJoin })
    act(() => view.button(t().getIn)!.click())
    expect(onJoin).not.toHaveBeenCalled()
    const sheet = document.querySelector('[role="dialog"]')!
    expect(sheet.textContent).toContain(t().whereGetIn)
    expect(sheet.textContent).toContain(t().elsewhere)
    const zemun = Array.from(sheet.querySelectorAll('button')).find((b) => b.textContent?.includes('Zemun'))!
    act(() => zemun.click())
    expect(onJoin).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }), 'Zemun')
  })

  it('gets straight in when the start is the only place there is', () => {
    const onJoin = vi.fn()
    const view = card(aRide({ passengers_add_stops: false }), MILA, { onJoin })
    act(() => view.button(t().getIn)!.click())
    expect(onJoin).toHaveBeenCalledWith(expect.objectContaining({ id: 7 }), '')
    expect(document.querySelector('.pickup-sheet')).toBeNull()
  })
})

describe('CarDetail: the mail to the office', () => {
  const shared = (overrides: Partial<Ride> = {}) => withBojan({ car_type: 'corporate', car_name: 'Mazda 6e (BG-1)', ...overrides })

  it('asks the driver and an admin for the mail until it went out, nobody else', () => {
    const view = card(shared(), ANA)
    expect(view.text()).toContain(t().officeMailAsk)
    expect(view.button(t().officeMailWrite)).not.toBeNull()
    expect(card(shared(), BOSS).text()).toContain(t().officeMailAskFor('Ana Anić'))
    expect(card(shared(), BOJAN).button(t().officeMailWrite)).toBeNull()
  })

  it('says nothing for an own car, a ride waiting for approval, or one in the past', () => {
    expect(card(withBojan(), ANA).button(t().officeMailWrite)).toBeNull()
    expect(card(shared({ approval: 'pending' }), ANA).button(t().officeMailWrite)).toBeNull()
    expect(card(shared(), ANA, { isPast: true }).button(t().officeMailWrite)).toBeNull()
  })

  it('shows when the office was mailed to whoever runs the ride', () => {
    const mailed = shared({ office_mailed_at: '2026-11-18T09:02:00Z' })
    expect(card(mailed, ANA).button(t().officeMailWrite)).toBeNull()
    expect(card(mailed, ANA).text()).toContain(t().officeMail)
    expect(card(mailed, BOJAN).text()).not.toContain(t().officeMailed(''))
  })
})

describe('on the day: at the pickup point, and who did not turn up', () => {
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const todayAt = (hhmm: string, bookings: Partial<Ride['bookings'][number]>[] = [{}]) =>
    aRide({
      ride_date: iso(new Date()),
      departure_time: hhmm,
      driver_id: ANA.id,
      driver_name: ANA.name,
      bookings: bookings.map((b, i) => ({ id: 10 + i, passenger_id: BOJAN.id, passenger_name: BOJAN.name, pickup: '', created_at: '', ...b })),
    })

  beforeEach(() => quietFetch())

  it('offers the passenger the button once the ride is near, and nobody else', () => {
    const onHere = vi.fn()
    const mine = card(todayAt('00:00:00'), BOJAN, { onHere })
    const button = mine.button(t().imHere)
    expect(button).not.toBeNull()
    act(() => button!.click())
    expect(onHere).toHaveBeenCalledWith(expect.anything(), 10, true)

    const drivers = card(todayAt('00:00:00'), ANA)
    expect(drivers.button(t().imHere)).toBeNull()

    // A ride that leaves at the very end of the day is not near yet (unless it is 23:29 or later).
    const now = new Date()
    if (now.getHours() * 60 + now.getMinutes() < 23 * 60 + 29) {
      const early = card(todayAt('23:59:00'), BOJAN)
      expect(early.button(t().imHere)).toBeNull()
    }
  })

  it('shows the car who is there, and lets only that passenger take it back', () => {
    const here = todayAt('00:00:00', [{ here_at: new Date().toISOString() }])
    const drivers = card(here, ANA)
    expect(drivers.text()).toContain(t().here)
    expect(drivers.button(t().notHere)).toBeNull()

    const mine = card(here, BOJAN)
    expect(mine.button(t().imHere)).toBeNull()
    expect(mine.button(t().notHere)).not.toBeNull()
  })

  it('lets whoever runs the ride say who did not turn up, once it has left', () => {
    const onNoShow = vi.fn()
    const left = todayAt('00:00:00')
    const drivers = card(left, ANA, { onNoShow })
    act(() => drivers.button(t().didNotTurnUp)!.click())
    expect(onNoShow).toHaveBeenCalledWith(expect.anything(), 10, true)

    const admins = card(left, BOSS)
    expect(admins.button(t().didNotTurnUp)).not.toBeNull()

    const others = card(left, MILA)
    expect(others.button(t().didNotTurnUp)).toBeNull()
  })

  it('keeps the mark between the driver and the passenger', () => {
    const marked = todayAt('00:00:00', [{ no_show: true }])
    const drivers = card(marked, ANA)
    expect(drivers.text()).toContain(t().noShow)
    expect(drivers.button(t().turnedUp)).not.toBeNull()

    const mine = card(marked, BOJAN)
    expect(mine.text()).toContain(t().noShow)
    expect(mine.button(t().imHere)).toBeNull()

    const others = card(marked, MILA)
    expect(others.text()).not.toContain(t().noShow)
  })
})

describe('CarDetail: a private ride', () => {
  // Ana (account 1) drives; the fixture's two seats are free.
  const priv = (overrides: Partial<Ride> = {}) => aRide({ is_private: true, name: 'Mechanic run', ...overrides })

  it('goes by its name and wears the lock for everyone', () => {
    const view = card(priv(), MILA)
    expect(view.host.querySelector('.ride-head-name')?.textContent).toBe('Mechanic run')
    expect(view.text()).toContain(t().privateRide)
  })

  it('offers the seat to whoever has it on their board: only the driver\'s guests are sent it', () => {
    expect(card(priv(), MILA).button(t().getIn)).not.toBeNull()
  })

  it('keeps the door with the driver: a passenger with the list in hand adds nobody', () => {
    const ride = priv({ passengers_manage: true, free_seats: 1, bookings: [{ id: 11, passenger_id: 2, passenger_name: 'Bojan Bojić', pickup: '', created_at: '' }] })
    expect(card(ride, BOJAN).button(t().addColleague)).toBeNull()
    expect(card(ride, ANA).button(t().addColleague)).not.toBeNull()
    expect(card(ride, BOSS).button(t().addColleague)).not.toBeNull()
  })

  it('idles ahead of the ride and drives in once it is past', () => {
    const golf = priv({ car_name: 'VW Golf' })
    expect(card(golf, MILA).host.querySelector('.ride-head-car.car-art-idle.car-art-fuel')).not.toBeNull()
    expect(card(golf, MILA, { isPast: true }).host.querySelector('.ride-head-car.car-art-arrive')).not.toBeNull()
    // An electric car hums; nothing comes out of the back.
    const mazda = card(priv({ car_name: 'Mazda 6e (BG-1)' }), MILA).host
    expect(mazda.querySelector('.car-art-idle')).not.toBeNull()
    expect(mazda.querySelector('.car-puff')).toBeNull()
  })
})

describe('CarDetail: a seat for a client', () => {
  const withClient = (overrides: Partial<Ride> = {}) =>
    aRide({
      bookings: [{ id: 21, passenger_id: null, passenger_name: 'Mila Milić', pickup: '', created_at: '', client: true, client_company: 'Acme' }],
      free_seats: 1,
      ...overrides,
    })

  it('lets whoever runs the ride give a seat to a client, and nobody else', () => {
    expect(card(aRide(), ANA).button(t().addClient)).not.toBeNull()
    expect(card(aRide(), BOSS).button(t().addClient)).not.toBeNull()
    expect(card(withBojan({ passengers_manage: true }), BOJAN).button(t().addClient)).toBeNull()
    expect(card(aRide(), ANA, { isPast: true }).button(t().addClient)).toBeNull()
    expect(card(aRide({ free_seats: 0 }), ANA).button(t().addClient)).toBeNull()
  })

  it('shows the client as a client, never as the colleague by that name', () => {
    const view = card(withClient(), MILA)
    expect(view.host.textContent).toContain(t().client)
    expect(view.host.textContent).toContain('Acme')
    // Mila shares the name but the seat is not hers: no You, no Leave.
    expect(view.host.textContent).not.toContain(t().you)
    expect(view.button(t().leave)).toBeNull()
  })

  it('gives the seat back from the driver only, also in a shared car', () => {
    const shared = withClient({ car_type: 'corporate', passengers_manage: true })
    expect(card(shared, ANA).button(t().removeName('Mila Milić'))).not.toBeNull()
    expect(card(withClient({ passengers_manage: true, bookings: [...withClient().bookings, { id: 11, passenger_id: 2, passenger_name: 'Bojan Bojić', pickup: '', created_at: '' }] }), BOJAN).button(t().removeName('Mila Milić'))).toBeNull()
  })
})
