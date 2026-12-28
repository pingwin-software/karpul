import { useEffect, useRef, type ReactNode } from 'react'
import { fmtDayDate, fmtDayLabel, fmtTime, shortCarName } from '../lib/dates'
import { crewDiscs, fitRow, useGlide } from '../lib/hover'
import { useKept } from '../lib/keep'
import { useT } from '../lib/i18n'
import { drives, hasSeatFor, seatedIn, useMe } from '../lib/me'
import { nextRide } from '../lib/nextRide'
import { inTrip, tripLeft, type BusTrip } from '../lib/buses'
import type { Ride, RideRequest, Trip } from '../lib/types'
import { useCoarsePointer } from '../lib/useCoarsePointer'
import { Avatar } from './Avatar'
import { ArrowRightIcon, BusIcon, CheckIcon, FilterIcon, LockIcon, TrainIcon, XIcon } from './icons'
import { SearchField } from './SearchField'
import { Menu } from './Menu'
import { NextRide } from './NextRide'
import { RequestList } from './RequestList'
import { allStops } from '../lib/stops'

type Filter = 'all' | 'free' | 'mine' | 'joined'
const FILTERS: Filter[] = ['all', 'free', 'mine', 'joined']

type Row = Ride | BusTrip | Trip

/** A day's rides, buses and colleagues' trips as one list, by when they leave. */
function byTime(rides: Ride[], seats: BusTrip[], trips: Trip[]): Row[] {
  const when = (x: Row) => ('line' in x ? x.line.departure_time : x.departure_time)
  return [...rides, ...seats, ...trips].sort((a, b) => when(a).localeCompare(when(b)))
}

function fold(s: string): string {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

interface Props {
  /** Every ride from today on, in the API's order (date, departure, id). */
  rides: Ride[]
  /** The open requests in the same days, in board order. */
  requests: RideRequest[]
  /** The buses the board shows from today on (lib/buses.ts `boardBuses`): your seats, and every bus that runs once. */
  bus?: BusTrip[]
  /** A bus row opens the bus on its day. */
  onBus?: (isoDate: string) => void
  /** The colleagues' trips by train or bus from today on, in the same order. */
  trips?: Trip[]
  /** A trip's row opens the trip. */
  onTrip?: (tripId: number) => void
  busy: boolean
  onOffer: (request: RideRequest) => void
  onWithdraw: (request: RideRequest) => void
  /** *I'm at the pickup point*, from the card on top. */
  onHere: (ride: Ride, bookingId: number, here: boolean) => void
  /** The open ride: on its own screen on a phone, in the pane beside the list on a wide screen. */
  openId: number | null
  onOpen: (rideId: number | null) => void
  /** A row opens its ride on a screen of its own (RidePage, on a phone). */
  opensPage?: boolean
  /** Scroll to this day (or the next one with anything on it), then call `onSought`. */
  seekDay?: string | null
  onSought?: () => void
}

/**
 * A day's rides. Under a mouse one highlight glides from row to row
 * (`.session-glide`, `useGlide`), and the row it lands on is measured first
 * (`fitRow`), so its route stretches and its passengers show only as far as
 * the row has room for.
 */
function RideRows({ children }: { children: ReactNode }) {
  return (
    <ul className="group session-list" ref={useGlide<HTMLUListElement>('.session', '.session-glide', fitRow)}>
      {children}
      <li className="session-glide" role="presentation" aria-hidden="true" />
    </ul>
  )
}

/**
 * The rides ahead as one quiet list: your next ride as a card on top, then a
 * group per day with a row per ride (when, the way, who drives, and how it
 * stands for you), then who is still looking for a ride that day. Everything
 * else about a ride is on its own screen: tapping a row opens it, on a screen
 * of its own on a phone and beside the list on a wide screen.
 */
export function Upcoming({ rides, requests, bus = [], onBus, trips = [], onTrip, busy, onOffer, onWithdraw, onHere, openId, onOpen, opensPage = false, seekDay = null, onSought }: Props) {
  const t = useT()
  const me = useMe()
  // Who is in each car, for the row under a mouse; a finger never asks.
  const peeks = !useCoarsePointer()
  // Filters live here: they are a way of looking at the list, not board state.
  const [filter, setFilter] = useKept<Filter>('upcoming.filter', 'all')
  const [query, setQuery] = useKept('upcoming.query', '')
  const q = fold(query.trim())
  const list = useRef<HTMLElement>(null)
  useEffect(() => {
    if (seekDay === null) return
    // The whole day is wanted, so a filter left on gives way first.
    if (filter !== 'all' || query !== '') {
      setFilter('all')
      setQuery('')
      return
    }
    const days = Array.from(list.current?.querySelectorAll<HTMLElement>('[data-day]') ?? [])
    const at = days.find((d) => d.dataset.day! >= seekDay) ?? days.at(-1)
    at?.scrollIntoView({ block: 'start' })
    onSought?.()
  }, [seekDay, filter, query, setFilter, setQuery, onSought])
  const matches = (r: Ride) => {
    if (filter === 'free' && !hasSeatFor(r, me)) return false
    if (filter === 'mine' && !drives(r, me)) return false
    if (filter === 'joined' && !seatedIn(r, me)) return false
    if (q && !fold(`${r.name} ${r.origin} ${r.destination} ${r.driver_name} ${r.car_name} ${allStops(r).join(' ')}`).includes(q)) return false
    return true
  }
  const shown = rides.filter(matches)
  // Requests belong to "All": the other filters are about seats, yours or free.
  const asks =
    filter === 'all' ? requests.filter((r) => !q || fold(`${r.origin} ${r.destination} ${r.name} ${r.note}`).includes(q)) : []
  const filtered = filter !== 'all' || q !== ''
  // A seat on the bus is a ride you are in ("Joined"); a bus you could still
  // take has free seats ("Free seats"). Nobody drives it, so never "Yours".
  const seats = bus.filter((b) => {
    if (filter === 'mine' || (filter === 'joined' && !b.mine)) return false
    if (filter === 'free' && (b.mine || b.free === 0 || b.cancelled || b.left)) return false
    return !q || fold(`${b.line.name} ${b.line.origin} ${b.line.destination} ${b.line.provider} ${b.line.stops.join(' ')}`).includes(q)
  })
  // A colleague's trip: yours when you posted it, joined when you come along, free while it has not left.
  const going = trips.filter((x) => {
    if (filter === 'mine' && x.author_id !== me.id) return false
    if (filter === 'joined' && (x.author_id === me.id || !inTrip(x, me.id))) return false
    if (filter === 'free' && (inTrip(x, me.id) || tripLeft(x))) return false
    return !q || fold(`${x.origin} ${x.destination} ${x.author} ${x.note}`).includes(q)
  })
  const byDay = new Map<string, { rides: Ride[]; asks: RideRequest[]; seats: BusTrip[]; trips: Trip[] }>()
  const day = (date: string) => {
    let d = byDay.get(date)
    if (!d) byDay.set(date, (d = { rides: [], asks: [], seats: [], trips: [] }))
    return d
  }
  for (const r of shown) day(r.ride_date).rides.push(r)
  for (const b of seats) day(b.date).seats.push(b)
  for (const x of going) day(x.ride_date).trips.push(x)
  for (const r of asks) day(r.request_date).asks.push(r)
  const days = [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, d]) => ({ date, ...d }))
  const next = filtered ? null : nextRide(rides, me)

  /** A bus as a row among the day's rides (your seat, or a bus that runs once): it opens the bus on that day. */
  const busRow = (b: BusTrip) => {
    const time = fmtTime(b.line.departure_time)
    const flag = b.cancelled ? t.bus.cancelled : b.delay > 0 ? t.bus.late(b.delay) : null
    const state = b.cancelled ? t.bus.cancelled : b.mine ? t.upcoming.youreIn : b.free === 0 ? t.bus.full : t.bus.seatsLeft(b.free)
    return (
      <li key={`bus-${b.line.id}`} className="session-item">
        <button
          type="button"
          className={b.mine ? 'group-row session session-mine session-bus' : 'group-row session session-bus'}
          aria-label={`${t.bus.row(time, b.line.origin, b.line.destination, b.line.provider)}, ${flag ?? state}`}
          aria-haspopup="dialog"
          onClick={() => onBus?.(b.date)}
        >
          <span className="session-time when-value">{time}</span>
          <span className="group-text">
            <strong className="session-route">
              <span className="session-from">{b.line.origin}</span>
              <span className="session-way">
                <ArrowRightIcon size={14} className="session-arrow" />
              </span>
              <span className="session-to">{b.line.destination}</span>
            </strong>
            <small>
              <BusIcon size={12} className="session-lock" />
              {t.bus.seat(b.line.provider)}
            </small>
            {flag && <small className="session-flag">{flag}</small>}
          </span>
          <span className="session-trail">
            <span className={b.cancelled || (!b.mine && b.free === 0) ? 'session-state session-state-full' : b.mine ? 'session-state session-state-mine' : 'session-state'}>{state}</span>
          </span>
        </button>
      </li>
    )
  }

  /** A colleague's trip by train or bus, as a row among the day's rides: it opens the trip. */
  const tripRow = (x: Trip) => {
    const time = fmtTime(x.departure_time)
    const mine = inTrip(x, me.id)
    const state = mine ? t.trip.mine : t.trip.going(x.riders.length)
    const Mark = x.mode === 'train' ? TrainIcon : BusIcon
    return (
      <li key={`trip-${x.id}`} className="session-item">
        <button
          type="button"
          className={mine ? 'group-row session session-mine session-bus' : 'group-row session session-bus'}
          aria-label={`${t.trip.row(x.mode, time, x.origin, x.destination, x.author)}, ${state}`}
          aria-haspopup="dialog"
          onClick={() => onTrip?.(x.id)}
        >
          <span className="session-time when-value">{time}</span>
          <span className="group-text">
            <strong className="session-route">
              <span className="session-from">{x.origin}</span>
              <span className="session-way">
                <ArrowRightIcon size={14} className="session-arrow" />
              </span>
              <span className="session-to">{x.destination}</span>
            </strong>
            <small>
              <Mark size={12} className="session-lock" />
              {t.trip.by(x.mode, x.author)}
            </small>
          </span>
          <span className="session-trail">
            <span className={mine ? 'session-state session-state-mine' : 'session-state'}>{state}</span>
          </span>
        </button>
      </li>
    )
  }

  return (
    <section ref={list} className="upcoming" aria-label={t.upcoming.label}>
      {next && <NextRide ride={next} busy={busy} onOpen={() => onOpen(next.id)} onHere={onHere} />}

      <div className="list-tools">
        <SearchField label={t.filters.search} value={query} onChange={setQuery} />
        <Menu
          className={filter === 'all' ? 'list-filter' : 'list-filter list-filter-on'}
          trigger={<FilterIcon size={18} />}
          label={t.filters.filter}
          items={FILTERS.map((f) => ({
            label: t.filters[f],
            icon: filter === f ? <CheckIcon size={16} /> : <span className="menu-gap" />,
            onSelect: () => setFilter(f),
          }))}
        />
      </div>
      {filter !== 'all' && (
        <button type="button" className="chip chip-on chip-clear" onClick={() => setFilter('all')}>
          {t.filters[filter]}
          <XIcon size={14} />
        </button>
      )}

      {days.length === 0 && filtered && (
        <div className="card empty-card empty-card-short">
          <strong>{t.filters.noMatch}</strong>
          <button
            type="button"
            className="link"
            onClick={() => {
              setFilter('all')
              setQuery('')
            }}
          >
            {t.filters.clear}
          </button>
        </div>
      )}

      {days.map((day) => (
        <div key={day.date} className="upcoming-day" data-day={day.date}>
          <h3 className="section-title upcoming-head">
            <span className="upcoming-day-name">{fmtDayLabel(day.date)}</span>
            <span className="section-count">{fmtDayDate(day.date)}</span>
          </h3>
          {day.rides.length + day.seats.length + day.trips.length > 0 && (
            <RideRows>
              {byTime(day.rides, day.seats, day.trips).map((row) => {
                if ('line' in row) return busRow(row)
                if ('author_id' in row) return tripRow(row)
                const r = row
                const open = r.id === openId
                const driving = drives(r, me)
                const riding = seatedIn(r, me)
                const full = r.free_seats <= 0
                const time = fmtTime(r.departure_time)
                // What needs someone's attention, said once under the driver.
                const flag = r.needs_driver
                  ? t.upcoming.needsDriver
                  : r.approval === 'pending'
                    ? t.upcoming.awaiting
                    : r.unconfirmed
                      ? t.upcoming.unconfirmed
                      : r.proposal
                        ? t.upcoming.changeAsked
                        : null
                const state = driving ? t.upcoming.driving : riding ? t.upcoming.youreIn : full ? t.upcoming.full : t.upcoming.seats(r.free_seats)
                const who = driving ? t.upcoming.you : r.driver_name
                const crew = peeks ? crewDiscs(r.bookings.map((b) => b.passenger_name), r.free_seats) : null
                const cls = ['group-row', 'session', open && 'session-open', (driving || riding) && 'session-mine'].filter(Boolean).join(' ')
                return (
                  <li key={r.id} className="session-item">
                    <button
                      type="button"
                      className={cls}
                      aria-label={`${r.name ? `${r.name}, ` : ''}${t.upcoming.row(time, r.origin, r.destination, r.driver_name, shortCarName(r.car_name))}, ${r.is_private ? `${t.detail.privateRide}, ` : ''}${flag ? `${flag}, ` : ''}${state}`}
                      aria-haspopup={opensPage ? 'dialog' : undefined}
                      aria-expanded={opensPage ? open : undefined}
                      aria-current={!opensPage && open ? 'true' : undefined}
                      onClick={() => onOpen(open ? null : r.id)}
                    >
                      <span className="session-time when-value">{time}</span>
                      <span className="group-text">
                        {/* A named ride goes by its name; the way moves down beside who drives. */}
                        {r.name ? (
                          <strong className="session-route session-name">{r.name}</strong>
                        ) : (
                          <strong className="session-route">
                            <span className="session-from">{r.origin}</span>
                            <span className="session-way">
                              <ArrowRightIcon size={14} className="session-arrow" />
                            </span>
                            <span className="session-to">{r.destination}</span>
                          </strong>
                        )}
                        <small>
                          {r.is_private && <LockIcon size={12} className="session-lock" />}
                          {r.name ? t.upcoming.route(who, r.origin, r.destination) : who}
                        </small>
                        {flag && <small className="session-flag">{flag}</small>}
                      </span>
                      <span className="session-trail">
                        <span className={driving || riding ? 'session-state session-state-mine' : full ? 'session-state session-state-full' : 'session-state'}>{state}</span>
                        {crew && crew.faces.length + crew.rings + crew.ringCount > 0 && (
                          <span className="session-crew" aria-hidden="true">
                            {crew.faces.map((name, i) => (
                              <Avatar key={i} name={name} size="sm" />
                            ))}
                            {crew.more > 0 && <span className="session-crew-more">+{crew.more}</span>}
                            {Array.from({ length: crew.rings }, (_, i) => (
                              <span key={`free-${i}`} className="session-crew-free" />
                            ))}
                            {crew.ringCount > 0 && <span className="session-crew-free">{crew.ringCount}</span>}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </RideRows>
          )}
          <RequestList requests={day.asks} isPast={false} busy={busy} onOffer={onOffer} onWithdraw={onWithdraw} />
        </div>
      ))}
    </section>
  )
}
