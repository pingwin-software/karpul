import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useKept } from '../lib/keep'
import { addDays, foldName, parseISODate, toISODate } from '../lib/dates'
import { useT } from '../lib/i18n'
import { pinsFor } from '../lib/maps'
import { goesToGarage, officeDistance } from '../lib/offices'
import { useRoad } from '../lib/places'
import type { CarType, CorporateCar, Point, Ride, RideInput, RideRequest } from '../lib/types'
import { drives, useMe } from '../lib/me'
import { MAX_STOPS } from '../lib/stops'
import { clashOn, clashText, firstFreeDay, useCarBusy } from '../lib/carBusy'
import { PlaceDialog } from './PlaceDialog'
import { PlaceInput } from './PlaceInput'
import { Avatar } from './Avatar'
import { DriverPicker, type Driver } from './DriverPicker'
import { ChevronRightIcon, HandIcon, PinIcon, PlusIcon, XIcon } from './icons'
import { GuestList } from './GuestList'
import { audienceSize, useGuestList } from '../lib/guests'
import { SegThumb } from './Segmented'
import { Sheet } from './Sheet'
import { CarField, ExtrasFields, RepeatField, SeatsField, WayBackField, WhenField } from './RideFormParts'
import { BLANK_ROUTE, homePin, isAdvancedRide, LAST_ROUTE_KEY, loadLastRoute, loadMode, MAX_REPEAT_WEEKS, MODE_KEY, weeklyCount, type LastRoute, type Mode } from '../lib/rideForm'

interface Props {
  date: string
  userName: string
  cars: CorporateCar[]
  /** Editing this ride (the sheet says "Edit ride"; removing it is in the card's ⋯). */
  existing?: Ride | null
  /** Pre-fill a new ride from this one ("Duplicate ride"). */
  template?: Ride | null
  /** A new ride in answer to this request: its day, time and way, and a seat for whoever asked. */
  request?: RideRequest | null
  /** A new ride in a company car's free stretch, picked on the day plan (components/DayPlan.tsx). */
  slot?: { carId: number; departure: string; ret: string } | null
  /** Whose car, when *New ride* already asked (components/AddRideButton.tsx): the form opens on it. */
  kind?: CarType
  /** Which shared car, when its *Book* was tapped on the day plan. */
  car?: number
  /** The last ride you drove (backend: GET /api/rides/last): a new ride starts as a copy of it while `prefill` is on. */
  previous?: Ride | null
  /** The account's choice (`User.prefill_rides`), switched in the form itself. */
  prefill?: boolean
  onPrefillChange?: (on: boolean) => void
  submitting: boolean
  error: string | null
  /** The error is the shared-car share (one a week): offer to add the ride for an admin to approve. */
  canAskApproval?: boolean
  /** `wayBack` is the mirror ride a one-way ride asked for with it (a second create). */
  onSubmit: (input: RideInput, wayBack?: RideInput) => void
  onClose: () => void
}

/** Which place of the route the map picker is pinning. */
interface Picking {
  field: 'origin' | 'destination' | 'stop' | 'before'
  /** Which stop, for a stop. */
  index: number
}


/** The "Add ride" / "Edit ride" bottom sheet. */
export function RideForm({ date, userName, cars, existing, template, request = null, slot = null, kind, car, previous = null, prefill = true, onPrefillChange, submitting, error, canAskApproval = false, onSubmit, onClose }: Props) {
  const t = useT()
  const seed = existing ?? template ?? null
  const me = useMe()
  // A new ride of your own starts as a copy of the last one you drove, on the
  // day picked (the times, car, route and the rest; never the date or a repeat).
  const fresh = !seed
  const [fromPrevious, setFromPrevious] = useKept('rideForm.fromPrevious', () => fresh && prefill && !!previous)
  const prev = fresh && fromPrevious ? previous : null
  // What the fields are filled in from: the ride edited or duplicated, else the last one.
  const fill = seed ?? prev
  // A shared car of the last ride that has left the pool since is no pick.
  const fillCarId = (r: Ride | null) => (r?.corporate_car_id != null && (r !== prev || cars.some((c) => c.id === r.corporate_car_id)) ? r.corporate_car_id : null)
  const fillCarType = (r: Ride | null): CarType | null => (r?.car_type === 'corporate' && r === prev && fillCarId(r) === null ? (cars.length ? 'corporate' : 'own') : (r?.car_type ?? null))
  // An admin adding a ride picks who drives it; a duplicate keeps its driver.
  const picksDriver = !!me.admin && !existing
  const [driver, setDriver] = useKept<Driver>('rideForm.driver', () =>
    picksDriver && template?.driver_id != null ? { id: template.driver_id, name: template.driver_name } : { id: me.id, name: userName },
  )
  // Switched off, a new ride starts blank: not even the route this browser remembers.
  const [last] = useState(() => (fresh && !prefill ? BLANK_ROUTE() : loadLastRoute()))
  const [mode, setModeState] = useKept<Mode>('rideForm.mode', () => (isAdvancedRide(fill) ? 'advanced' : loadMode()))
  const [rideDate, setRideDate] = useKept('rideForm.rideDate', existing?.ride_date ?? request?.request_date ?? date)
  const [carType, setCarType] = useKept<CarType>('rideForm.carType', slot ? 'corporate' : (kind ?? fillCarType(fill) ?? (cars.length ? 'corporate' : 'own')))
  const [carId, setCarId] = useKept<number | ''>('rideForm.carId', slot?.carId ?? car ?? fillCarId(fill) ?? cars[0]?.id ?? '')
  const [carName, setCarName] = useKept('rideForm.carName', fill?.car_type === 'own' ? fill.car_name : last.car_name)
  // A shared car kept somewhere (CorporateCar.home) starts a new ride there.
  const homeOf = (type: CarType, id: number | '') => (type === 'corporate' ? (cars.find((c) => c.id === id)?.home ?? '') : '')
  const [origin, setOrigin] = useKept('rideForm.origin', seed?.origin ?? request?.origin ?? prev?.origin ?? (homeOf(carType, carId) || last.origin))
  const [destination, setDestination] = useKept('rideForm.destination', seed?.destination ?? request?.destination ?? prev?.destination ?? last.destination)
  const [departure, setDeparture] = useKept('rideForm.departure', slot?.departure ?? seed?.departure_time.slice(0, 5) ?? request?.departure_time.slice(0, 5) ?? prev?.departure_time.slice(0, 5) ?? '08:00')
  const [ret, setRet] = useKept('rideForm.ret', slot?.ret ?? fill?.return_time?.slice(0, 5) ?? '17:00')
  const [oneWay, setOneWay] = useKept('rideForm.oneWay', fill && !slot ? fill.return_time === null : false)
  // A one-way ride's mirror image, offered with it: the route reversed, on its own day and time.
  const [wayBack, setWayBack] = useKept('rideForm.wayBack', false)
  const [backDate, setBackDate] = useKept('rideForm.backDate', existing?.ride_date ?? request?.request_date ?? date)
  const [backDeparture, setBackDeparture] = useKept('rideForm.backDeparture', '17:00')
  const offersWayBack = oneWay && !existing && !request
  const [rawSeats, setSeats] = useKept('rideForm.rawSeats', fill?.seats ?? last.seats ?? 3)
  const [notes, setNotes] = useKept('rideForm.notes', fill?.notes ?? '')
  // A name is this ride's own: an edit and a duplicate keep it, the last ride's does not carry over.
  const [name, setName] = useKept('rideForm.name', seed?.name ?? '')
  const [isPrivate, setIsPrivate] = useKept('rideForm.isPrivate', fill?.is_private ?? false)
  const [guestsOpen, setGuestsOpen] = useState(false)
  const guestList = useGuestList()
  // Which of your lists a private ride is for: 0 is the guest list, else a group's id.
  const [forLists, setForLists] = useKept<number[]>('rideForm.forLists', fill?.is_private && fill.guest_groups ? fill.guest_groups : [0])
  const chosenLists = forLists.filter((id) => id === 0 || guestList.groups.some((g) => g.id === id))
  const guestCount = audienceSize(guestList, chosenLists)
  const [passengersManage, setPassengersManage] = useKept('rideForm.passengersManage', fill?.passengers_manage ?? false)
  const [passengersAddStops, setPassengersAddStops] = useKept('rideForm.passengersAddStops', fill?.passengers_add_stops ?? true)
  const [coffee, setCoffee] = useKept('rideForm.coffee', fill?.coffee_please ?? false)
  const [plate, setPlate] = useKept('rideForm.plate', fill ? fill.plate : (last.plate ?? ''))
  const [stops, setStops] = useKept<string[]>('rideForm.stops', fill?.stops ?? [])
  const [stopsBefore, setStopsBefore] = useKept<string[]>('rideForm.stopsBefore', fill?.stops_before ?? [])
  const roomForStop = stops.length + stopsBefore.length < MAX_STOPS
  const [distance, setDistance] = useKept('rideForm.distance', fill?.distance_km != null ? String(fill.distance_km) : '')
  const [chipIn, setChipIn] = useKept('rideForm.chipIn', fill?.chip_in ?? '')
  // The pins of the route by folded name (lib/maps.ts): the ride's own, a
  // request's, the last route's and the shared cars' homes, whichever apply.
  const [pins, setPins] = useKept<Record<string, Point>>('rideForm.pins', () => ({
    ...(fill ? {} : (last.points ?? {})),
    ...Object.assign({}, ...cars.map(homePin)),
    ...(prev?.points ?? {}),
    ...(request?.points ?? {}),
    ...(seed?.points ?? {}),
  }))
  const [picking, setPicking] = useKept<Picking | null>('rideForm.picking', null)
  const pinOf = (place: string): Point | null => pins[foldName(place)] ?? null
  // Typed words keep whatever pin those words already have; a suggestion brings its own.
  const placeSetter = (set: (value: string) => void) => (value: string, point: Point | null) => {
    set(value)
    if (point && value.trim()) setPins((p) => ({ ...p, [foldName(value)]: point }))
  }
  // New rides only: one ride a week up to a date. Editing touches one ride.
  const [repeat, setRepeat] = useKept('rideForm.repeat', false)
  const [repeatUntil, setRepeatUntil] = useKept('rideForm.repeatUntil', () => toISODate(addDays(parseISODate(existing?.ride_date ?? date), 7 * 4)))
  const repeatCount = repeat ? weeklyCount(rideDate, repeatUntil) : 1
  const repeatTooFar = repeat && weeklyCount(rideDate, repeatUntil) > MAX_REPEAT_WEEKS + 1
  const repeatTooEarly = repeat && repeatUntil < rideDate

  // An edit shows the whole ride: there is nothing to keep short on a ride already made.
  const advanced = !!existing || mode === 'advanced'
  // Whose passenger list the switch is about: the admin's own, or the driver's.
  const ownRide = existing ? drives(existing, me) : driver.id === me.id
  const listDriver = existing?.driver_name ?? driver.name
  const manageHint = passengersManage
    ? ownRide ? t.form.manageOn : t.form.manageOnFor(listDriver)
    : ownRide ? t.form.manageOff : t.form.manageOffFor(listDriver)
  // Whose ride it is goes without saying when it is your own.
  const driverShown = existing?.driver_name ?? driver.name
  const showDriver = picksDriver || (existing ? !drives(existing, me) : driver.id !== me.id)
  function setMode(next: Mode) {
    setModeState(next)
    try {
      localStorage.setItem(MODE_KEY, next)
    } catch {
      /* ignore */
    }
  }

  /** The switch: fill the form in from the last ride, or empty it back to a new one.
   *  The day stays, and so does whatever a request or a picked slot put there. */
  function startFromPrevious(on: boolean) {
    setFromPrevious(on)
    onPrefillChange?.(on)
    const r = on ? previous : null
    const base = on ? last : BLANK_ROUTE()
    const type: CarType = slot ? 'corporate' : (fillCarType(r) ?? (cars.length ? 'corporate' : 'own'))
    const id = slot?.carId ?? fillCarId(r) ?? cars[0]?.id ?? ''
    if (!slot) {
      setCarType(type)
      setCarId(id)
    }
    setCarName(r?.car_type === 'own' ? r.car_name : base.car_name)
    if (!request) {
      setOrigin(r?.origin ?? (homeOf(type, id) || base.origin))
      setDestination(r?.destination ?? base.destination)
      setDeparture(r?.departure_time.slice(0, 5) ?? '08:00')
    }
    if (!slot) {
      setRet(r?.return_time?.slice(0, 5) ?? '17:00')
      setOneWay(r ? r.return_time === null : false)
    }
    setSeats(r?.seats ?? base.seats ?? 3)
    setNotes(r?.notes ?? '')
    setPassengersManage(r?.passengers_manage ?? false)
    setIsPrivate(r?.is_private ?? false)
    setForLists(r?.is_private && r.guest_groups ? r.guest_groups : [0])
    setPassengersAddStops(r?.passengers_add_stops ?? true)
    setCoffee(r?.coffee_please ?? false)
    setPlate(r ? r.plate : (base.plate ?? ''))
    setStops(r?.stops ?? [])
    setStopsBefore(r?.stops_before ?? [])
    setDistance(r?.distance_km != null ? String(r.distance_km) : '')
    setChipIn(r?.chip_in ?? '')
    if (r) setPins((p) => ({ ...p, ...r.points }))
    if (r && isAdvancedRide(r)) setModeState('advanced')
  }

  // Another car moves the start along with it, unless the start is one the driver typed.
  function pickCar(type: CarType, id: number | '') {
    const from = homeOf(carType, carId)
    const to = homeOf(type, id)
    setCarType(type)
    setCarId(id)
    if (seed || request || from === to) return
    if (origin.trim() === '' || origin === (from || last.origin) || origin === prev?.origin) setOrigin(to || last.origin)
  }

  const selectedCar = cars.find((c) => c.id === carId)
  const maxSeats = carType === 'corporate' && selectedCar ? selectedCar.passenger_seats : 8
  const minSeats = existing?.bookings.length ?? 0
  // Clamp during render so switching to a smaller car never leaves an invalid value.
  const seats = Math.min(Math.max(rawSeats, minSeats), maxSeats)

  const distanceNum = distance.trim() === '' ? null : Number(distance.replace(',', '.'))
  // The road between the offices is a known length (lib/offices.ts); the server fills a blank in with it.
  const knownKm = officeDistance(origin, destination)
  // An own car to the Beograd office: the garage lets in only the plates on its list.
  const askPlate = goesToGarage(carType, destination)
  // The driver's change to the day, times or route of a ride with passengers
  // waits for them to agree (backend: rides.update_ride); an admin's does not.
  const asksPassengers =
    !!existing && drives(existing, me) && existing.bookings.some((b) => b.passenger_id !== null && b.passenger_id !== existing.driver_id)
  // Elsewhere, with the two ends pinned and a road finder on the server, the
  // road's length is the placeholder, and what a blank distance is sent as.
  const roadPins = [pinOf(origin), ...stops.map(pinOf), pinOf(destination)]
  const roadKm = useRoad(knownKm === null && advanced && roadPins.every(Boolean) ? (roadPins as Point[]) : [])?.km ?? null
  const distanceBad = distanceNum !== null && (!Number.isFinite(distanceNum) || distanceNum < 0 || distanceNum > 2000)
  // An answer to a request has to be on the day that was asked for, with a
  // seat for whoever asked (the server says the same, in the same words).
  const requestError = request
    ? rideDate !== request.request_date
      ? t.apiError('The ride has to be on the requested day')
      : seats < 1
        ? t.apiError('Offer at least one seat to take the person who asked')
        : null
    : null
  // A shared car already taken in the hours asked for: the day is red in the
  // calendar and cannot be picked, and a day picked before the times moved says so.
  const [months, setMonths] = useState<string[]>([])
  const busyCar = carType === 'corporate' && carId !== '' ? carId : null
  // A weekly repeat books the same car on each of its days, so each is checked too.
  const repeatDates = !existing && repeat && !repeatTooFar && !repeatTooEarly ? Array.from({ length: repeatCount - 1 }, (_, i) => toISODate(addDays(parseISODate(rideDate), 7 * (i + 1)))) : []
  // A new ride in a shared car starts on a day the car is free in those hours:
  // the day asked for, else the next free one. Once per car, so a day the
  // driver picks (or times they move later) are never overruled.
  const autoDay = !existing && !request && !slot
  const [settledFor, setSettledFor] = useKept<number | null>('rideForm.settledFor', null)
  const settling = busyCar !== null && autoDay && settledFor !== busyCar
  // While it looks, the next three months come too: the free day may be in one of them.
  const probe = settling ? [1, 2, 3].map((n) => toISODate(new Date(parseISODate(rideDate).getFullYear(), parseISODate(rideDate).getMonth() + n, 1))) : []
  const { busy, known } = useCarBusy(busyCar, existing?.id ?? null, [rideDate, ...repeatDates, ...(offersWayBack && wayBack ? [backDate] : []), ...probe, ...months])
  const addMonth = (iso: string) => setMonths((ms) => (ms.includes(iso) ? ms : [...ms, iso]))
  const rideBusy = (iso: string) => {
    const b = clashOn(busy, iso, departure, oneWay ? null : ret)
    return b ? t.apiError(clashText(b)) : null
  }
  const backBusy = (iso: string) => {
    const b = clashOn(busy, iso, backDeparture, null)
    return b ? t.apiError(clashText(b)) : null
  }
  const repeatClash = (() => {
    for (const day of repeatDates) {
      const b = clashOn(busy, day, departure, oneWay ? null : ret)
      if (b) return t.apiError(`${clashText(b)} (${day})`)
    }
    return null
  })()
  const clash = rideBusy(rideDate) ?? repeatClash ?? (offersWayBack && wayBack ? backBusy(backDate) : null)
  // Until the car's days have come back the save waits, so a taken slot is never sent.
  const checkingCar = busyCar !== null && [rideDate, ...repeatDates, ...(offersWayBack && wayBack ? [backDate] : [])].some((d) => !known(d))

  const first = settling ? firstFreeDay(busy, known, rideDate, departure, oneWay ? null : ret, 60) : null
  // Nothing free three months on, or still loading: the day stays (and the save waits or says why).
  const settleTo = first && !first.unknown ? (first.free ?? rideDate) : null
  useEffect(() => {
    if (settleTo === null || busyCar === null) return
    // The car's days came back from the server: move off a taken day once.
    // oxlint-disable-next-line react/set-state-in-effect
    if (settleTo !== rideDate) setRideDate(settleTo)
    setSettledFor(busyCar)
  }, [settleTo, busyCar, rideDate, setRideDate, setSettledFor])
  const localError =
    !oneWay && ret <= departure
      ? t.form.returnAfter
      : repeatTooFar
        ? t.form.repeatMax
        : repeatTooEarly
          ? t.form.repeatUntil
          : (requestError ?? clash)

  // What the simple form is carrying out of sight, named so it is never a surprise.
  const stopCount = [...stopsBefore, ...stops].filter((s) => s.trim() !== '').length
  const extras = [
    !existing && repeat && repeatCount > 1 ? t.form.sumRepeat : null,
    name.trim() ? t.form.sumName : null,
    isPrivate && carType === 'own' ? t.form.sumPrivate : null,
    stopCount ? t.form.sumStops(stopCount) : null,
    passengersManage ? t.form.sumManage : null,
    passengersAddStops ? null : t.form.sumNoNewStops,
    distance.trim() || knownKm !== null ? t.form.sumDistance : null,
    chipIn.trim() ? t.form.sumChipIn : null,
    coffee ? t.form.sumCoffee : null,
    notes.trim() ? t.form.sumNotes : null,
  ].filter((x): x is string => x !== null)

  // What was last sent, so "ask an admin" can send the same ride once more as pending.
  const lastInput = useRef<RideInput | null>(null)
  const askApproval = () => {
    if (lastInput.current) onSubmit({ ...lastInput.current, request_approval: true })
  }

  function pickingPlace(p: Picking): string {
    if (p.field === 'origin') return origin
    if (p.field === 'destination') return destination
    return (p.field === 'stop' ? stops : stopsBefore)[p.index] ?? ''
  }

  function pickingLabel(p: Picking): string {
    if (p.field === 'origin') return t.form.pickup
    if (p.field === 'destination') return t.form.dropoff
    return p.field === 'stop' ? `${t.form.stops} ${p.index + 1}` : `${t.detail.beforeStart} ${p.index + 1}`
  }

  function setPickingPlace(p: Picking, value: string) {
    if (p.field === 'origin') setOrigin(value)
    else if (p.field === 'destination') setDestination(value)
    else if (p.field === 'stop') setStop(p.index, value)
    else setStopBefore(p.index, value)
  }

  function setStop(i: number, value: string) {
    setStops((ss) => ss.map((s, j) => (j === i ? value : s)))
  }

  function setStopBefore(i: number, value: string) {
    setStopsBefore((ss) => ss.map((s, j) => (j === i ? value : s)))
  }

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (localError || distanceBad || checkingCar) return
    try {
      // A ride an admin adds for someone else is not their own commute to remember.
      const remembered: LastRoute = {
        origin,
        destination,
        car_name: carType === 'own' ? carName : last.car_name,
        plate: carType === 'own' && plate.trim() ? plate.trim() : last.plate,
        seats,
        points: Object.fromEntries(
          [origin, destination].filter((p) => pinOf(p)).map((p) => [foldName(p), pinOf(p) as Point]),
        ),
      }
      if (driver.id === me.id) localStorage.setItem(LAST_ROUTE_KEY, JSON.stringify(remembered))
    } catch {
      /* ignore */
    }
    lastInput.current = {
      ride_date: rideDate,
      car_type: carType,
      car_name: carType === 'own' ? carName : '',
      corporate_car_id: carType === 'corporate' && carId !== '' ? carId : null,
      driver_name: driver.name,
      driver_id: picksDriver && driver.id !== me.id ? driver.id : null,
      origin,
      destination,
      departure_time: departure,
      return_time: oneWay ? null : ret,
      seats,
      notes,
      name: name.trim(),
      // A shared car is everyone's: its ride is never private (the server says the same).
      is_private: carType === 'own' && isPrivate,
      // Your own lists, so only for a ride you drive; anyone else's keeps its own.
      guest_groups: carType === 'own' && isPrivate && ownRide ? chosenLists : undefined,
      passengers_manage: passengersManage,
      passengers_add_stops: passengersAddStops,
      coffee_please: coffee,
      plate: askPlate ? plate.trim() : '',
      stops: stops.map((s) => s.trim()).filter(Boolean),
      stops_before: stopsBefore.map((s) => s.trim()).filter(Boolean),
      distance_km: distanceNum ?? (knownKm === null ? roadKm : null),
      chip_in: chipIn.trim(),
      points: pinsFor([...stopsBefore, origin, ...stops, destination], pins),
      repeat_until: !existing && repeat && repeatCount > 1 ? repeatUntil : null,
      request_id: request?.id ?? null,
    }
    const back: RideInput | undefined =
      offersWayBack && wayBack
        ? {
            ...lastInput.current,
            ride_date: backDate,
            origin: destination,
            destination: origin,
            departure_time: backDeparture,
            return_time: null,
            stops: [],
            stops_before: [],
            distance_km: distanceNum !== null && knownKm === null ? distanceNum : null,
            request_id: null,
          }
        : undefined
    onSubmit(lastInput.current, back)
  }

  return (
    <Sheet
      id="ride-form-title"
      className="ride-form"
      title={existing ? t.form.editTitle : t.form.addTitle}
      as="form"
      onSubmit={submit}
      onClose={onClose}
      footer={
        <button type="submit" className="btn btn-primary btn-block" disabled={submitting || !!localError || distanceBad || checkingCar}>
          {submitting ? t.common.saving : existing ? t.form.saveChanges : t.form.addTitle}
        </button>
      }
    >
      {/* Sticky, so the way back to the short form is never scrolled away. */}
      {!existing && <div className="form-mode">
        <div className="segmented" role="radiogroup" aria-label={t.form.detailLevel}>
          <SegThumb count={2} index={advanced ? 1 : 0} />
          <button type="button" role="radio" aria-checked={!advanced} className={advanced ? 'seg' : 'seg seg-on'} onClick={() => setMode('simple')}>
            {t.form.simple}
          </button>
          <button type="button" role="radio" aria-checked={advanced} className={advanced ? 'seg seg-on' : 'seg'} onClick={() => setMode('advanced')}>
            {t.form.advanced}
          </button>
        </div>
      </div>}

      {request && (
        <div className="banner banner-ok form-answering">
          <HandIcon size={22} />
          <span>
            <strong>{t.requests.answering(request.name)}</strong> {t.requests.answeringHint}
          </span>
        </div>
      )}

      {/* The driver never changes, so it is a line that says so, not a field;
          only an admin adding a ride may choose whose it is. */}
      {picksDriver ? (
        <DriverPicker value={driver} meId={me.id} onChange={setDriver} />
      ) : showDriver ? (
        <div className="form-driver">
          <Avatar name={driverShown} size="sm" />
          <span className="form-driver-name">{driverShown}</span>
          <span className="form-driver-role">{t.form.driver}</span>
        </div>
      ) : null}

      {fresh && previous && (
        <div className="field">
          <label className="switch-row">
            <span className="switch-row-text">
              <span className="switch-row-title">{t.form.fromLast}</span>
              <span className="switch-row-desc">
                {t.form.fromLastHint(previous.origin, previous.destination, previous.departure_time.slice(0, 5))}
              </span>
            </span>
            <input type="checkbox" checked={fromPrevious} onChange={(e) => startFromPrevious(e.target.checked)} />
          </label>
        </div>
      )}

      {advanced && (
        <label className="field">
          <span className="field-label">
            {t.form.name} <span className="muted">{t.form.optional}</span>
          </span>
          <input maxLength={60} placeholder={t.form.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
      )}

      <CarField cars={cars} carType={carType} carId={carId} carName={carName} onPick={pickCar} onCarName={setCarName} />

      <SeatsField seats={seats} minSeats={minSeats} maxSeats={maxSeats} onSeats={setSeats} />

      {/* What the passengers may do themselves, both switches in one place. */}
      {advanced && (
        <div className="field">
          <span className="field-label">{t.form.passengersMay}</span>
          <div className="switch-group">
            {/* Who the ride is for at all comes before what they may do once in. Own cars only. */}
            {carType === 'own' && (
              <label className="switch-row">
                <span className="switch-row-text">
                  <span className="switch-row-title">{t.form.private}</span>
                  {isPrivate && <span className="switch-row-desc">{ownRide ? t.form.privateHint(guestCount, guestList.groups.length > 0) : t.form.privateHintFor(listDriver)}</span>}
                </span>
                <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} />
              </label>
            )}
            {carType === 'own' && isPrivate && ownRide && guestList.groups.length > 0 && (
              <div className="switch-row form-for" role="group" aria-label={t.guests.forWhom}>
                <span className="switch-row-title">{t.guests.forWhom}</span>
                <span className="form-for-chips">
                  {[{ id: 0, name: t.guests.everyone }, ...guestList.groups].map((g) => {
                    const on = chosenLists.includes(g.id)
                    return (
                      <button
                        key={g.id}
                        type="button"
                        className={on ? 'chip chip-on' : 'chip'}
                        aria-pressed={on}
                        onClick={() => setForLists(on ? chosenLists.filter((id) => id !== g.id) : [...chosenLists, g.id])}
                      >
                        {g.name}
                      </button>
                    )
                  })}
                </span>
              </div>
            )}
            {carType === 'own' && isPrivate && ownRide && (
              <button type="button" className="switch-row form-guests" onClick={() => setGuestsOpen(true)}>
                <span className="switch-row-text">
                  <span className="switch-row-title">{t.guests.title}</span>
                </span>
                <span className="form-guests-count">{guestCount}</span>
                <ChevronRightIcon size={16} />
              </button>
            )}
            <label className="switch-row">
              <span className="switch-row-text">
                <span className="switch-row-title">{t.form.canManage}</span>
                <span className="switch-row-desc">{manageHint}</span>
              </span>
              <input type="checkbox" checked={passengersManage} onChange={(e) => setPassengersManage(e.target.checked)} />
            </label>
            <label className="switch-row">
              <span className="switch-row-text">
                <span className="switch-row-title">{t.form.canAddStops}</span>
              </span>
              <input type="checkbox" checked={passengersAddStops} onChange={(e) => setPassengersAddStops(e.target.checked)} />
            </label>
          </div>
        </div>
      )}

      <WhenField
        oneWay={oneWay}
        onOneWay={setOneWay}
        rideDate={rideDate}
        onRideDate={setRideDate}
        departure={departure}
        onDeparture={setDeparture}
        ret={ret}
        onRet={setRet}
        busy={busyCar !== null ? rideBusy : undefined}
        onMonth={addMonth}
        asksPassengers={asksPassengers}
      />

      {offersWayBack && (
        <WayBackField
          on={wayBack}
          onToggle={setWayBack}
          backDate={backDate}
          onBackDate={setBackDate}
          backDeparture={backDeparture}
          onBackDeparture={setBackDeparture}
          busy={busyCar !== null ? backBusy : undefined}
          onMonth={addMonth}
        />
      )}

      {advanced && !existing && <RepeatField repeat={repeat} onRepeat={setRepeat} until={repeatUntil} onUntil={setRepeatUntil} count={repeatCount} />}

      {/* One box, one focus ring: start, the stops between and the destination
          are the same journey, so they are drawn as one stack of rows. */}
      <div className="field">
        <span className="field-label">{t.form.route}</span>
        <div className="route">
          {advanced && roomForStop && (
            <button type="button" className="route-add route-add-top" onClick={() => setStopsBefore((ss) => [...ss, ''])}>
              <PlusIcon size={16} /> {t.form.addStopBefore}
            </button>
          )}
          {advanced &&
            stopsBefore.map((stop, i) => (
              <span key={i} className="route-row route-row-stop">
                <PinIcon size={16} />
                <span className="route-tag">{t.form.beforeTag}</span>
                <PlaceInput
                  label={`${t.detail.beforeStart} ${i + 1}`}
                  placeholder={t.form.stopPlaceholder}
                  value={stop}
                  point={pinOf(stop)}
                  near={pinOf(origin)}
                  onChange={placeSetter((v) => setStopBefore(i, v))}
                  onMap={() => setPicking({ field: 'before', index: i })}
                />
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label={t.form.removeStop}
                  onClick={() => setStopsBefore((ss) => ss.filter((_, j) => j !== i))}
                >
                  <XIcon size={16} />
                </button>
              </span>
            ))}
          <span className="route-row">
            <PinIcon size={16} />
            <span className="route-tag">{t.form.from}</span>
            <PlaceInput
              required
              label={t.form.pickup}
              placeholder={t.form.pickupPlaceholder}
              value={origin}
              point={pinOf(origin)}
              near={pinOf(destination)}
              onChange={placeSetter(setOrigin)}
              onMap={() => setPicking({ field: 'origin', index: 0 })}
            />
          </span>
          {advanced &&
            stops.map((stop, i) => (
              <span key={i} className="route-row route-row-stop">
                <PinIcon size={16} />
                <span className="route-tag">{t.form.stopTag}</span>
                <PlaceInput
                  label={`${t.form.stops} ${i + 1}`}
                  placeholder={t.form.stopPlaceholder}
                  value={stop}
                  point={pinOf(stop)}
                  near={pinOf(origin)}
                  onChange={placeSetter((v) => setStop(i, v))}
                  onMap={() => setPicking({ field: 'stop', index: i })}
                />
                <button
                  type="button"
                  className="icon-btn icon-btn-sm"
                  aria-label={t.form.removeStop}
                  onClick={() => setStops((ss) => ss.filter((_, j) => j !== i))}
                >
                  <XIcon size={16} />
                </button>
              </span>
            ))}
          <span className="route-row">
            <PinIcon size={16} />
            <span className="route-tag">{t.form.to}</span>
            <PlaceInput
              required
              label={t.form.dropoff}
              placeholder={t.form.dropoffPlaceholder}
              value={destination}
              point={pinOf(destination)}
              near={pinOf(origin)}
              onChange={placeSetter(setDestination)}
              onMap={() => setPicking({ field: 'destination', index: 0 })}
            />
          </span>
          {advanced && roomForStop && (
            <button type="button" className="route-add" onClick={() => setStops((ss) => [...ss, ''])}>
              <PlusIcon size={16} /> {t.form.addStop}
            </button>
          )}
        </div>
        {picking && (
          <PlaceDialog
            key={JSON.stringify(picking)}
            title={pickingLabel(picking)}
            value={pickingPlace(picking)}
            point={pinOf(pickingPlace(picking))}
            near={pinOf(origin) ?? pinOf(destination)}
            onClose={() => setPicking(null)}
            onPick={(name, point) => {
              setPickingPlace(picking, name)
              setPins((p) => ({ ...p, [foldName(name)]: point }))
              setPicking(null)
            }}
          />
        )}
      </div>

      {/* An own car to the Beograd office: the garage lets in only the plates on its list. */}
      {askPlate && (
        <label className="field">
          <span className="field-label">{t.form.plate}</span>
          <input
            placeholder={t.form.platePlaceholder}
            maxLength={16}
            autoCapitalize="characters"
            value={plate}
            onChange={(e) => setPlate(e.target.value.toUpperCase())}
          />
          <span className="hint">{t.form.plateHint}</span>
        </label>
      )}

      {advanced && (
        <ExtrasFields
          distance={distance}
          onDistance={setDistance}
          distanceBad={distanceBad}
          knownKm={knownKm}
          roadKm={roadKm}
          chipIn={chipIn}
          onChipIn={setChipIn}
          coffee={coffee}
          onCoffee={setCoffee}
          notes={notes}
          onNotes={setNotes}
        />
      )}

      {!advanced && extras.length > 0 && (
        <button type="button" className="form-extras" onClick={() => setMode('advanced')}>
          <span>{t.form.alsoSet(extras.join(' · '))}</span>
          <ChevronRightIcon size={16} />
        </button>
      )}

      {guestsOpen && <GuestList stacked onClose={() => setGuestsOpen(false)} />}

      {(localError || error) && <p className="error">{localError ?? error}</p>}
      {!localError && error && canAskApproval && !existing && (
        <div className="form-ask">
          <button type="button" className="btn btn-soft btn-block" disabled={submitting} onClick={askApproval}>
            <HandIcon size={18} /> {t.form.askApproval}
          </button>
          <p className="hint">{t.form.askApprovalHint}</p>
        </div>
      )}
    </Sheet>
  )
}

