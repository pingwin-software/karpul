import { useState } from 'react'
import { api } from '../lib/api'
import { concerns, lineOf, nextBusDay, putBusDay, tripsOn, useBuses, type BusTrip } from '../lib/buses'
import { addDays, fmtDayDate, fmtDayLabel, fmtShortDate, fmtTime, parseISODate, toISODate, todayISO } from '../lib/dates'
import { errMsg } from '../lib/errors'
import { useT } from '../lib/i18n'
import { useMe } from '../lib/me'
import { Avatar } from './Avatar'
import { BusNote } from './BusNote'
import { DatePicker } from './DatePicker'
import { ArrowRightIcon, BusIcon, ChevronLeftIcon, ChevronRightIcon, PhoneIcon } from './icons'
import { Sheet } from './Sheet'

interface Props {
  /** The day on screen. */
  date: string
  onDate: (iso: string) => void
  /** Admins with no bus yet get the way to set one up (components/BusAdmin.tsx). */
  onSetUp?: () => void
  onClose: () => void
}

/**
 * The bus, for everyone (lib/buses.ts): one day at a time, what the provider
 * announced about it on top, then a card per departure with the one thing to
 * do, *Take a seat* or *Give up seat*. Who else is on it shows as faces; the
 * dispatcher's number sits at the foot. A seat is your own: nobody is put on
 * a bus by someone else.
 */
export function BusSheet({ date, onDate, onSetUp, onClose }: Props) {
  const t = useT()
  const me = useMe()
  const board = useBuses()
  const [busy, setBusy] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)
  const today = todayISO()
  const trips = tripsOn(board, date, me.id)
  // What is said about this day's buses, and the news that names no day.
  const notes = board.announcements.filter(
    (a) => (a.day === date || a.day === null) && board.lines.some((l) => l.active && (a.day === null ? a.provider_id === l.provider_id : concerns(a, l, date))),
  )
  // Today and tomorrow by name; any other day short, so the arrows keep their room on a phone.
  const title = date === today || date === toISODate(addDays(parseISODate(today), 1)) ? `${fmtDayLabel(date)}, ${fmtDayDate(date)}` : fmtShortDate(date)
  const step = (n: number) => onDate(toISODate(addDays(parseISODate(date), n)))
  const next = trips.length === 0 ? nextBusDay(board, toISODate(addDays(parseISODate(date), 1))) : null
  const phones = [...new Map(trips.filter((x) => x.line.provider_phone).map((x) => [x.line.provider_id, x.line])).values()]

  async function toggle(trip: BusTrip) {
    setBusy(trip.line.id)
    setError(null)
    try {
      putBusDay(await (trip.mine ? api.leaveBusSeat(trip.line.id, date) : api.takeBusSeat(trip.line.id, date)))
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(null)
    }
  }

  if (!board.lines.some((l) => l.active)) {
    return (
      <Sheet id="bus-title" title={t.bus.title} onClose={onClose} className="panel-short">
        <div className="card empty-card empty-card-short">
          <span className="bus-empty-mark" aria-hidden="true">
            <BusIcon size={26} />
          </span>
          <strong>{t.bus.none}</strong>
          {onSetUp && (
            <button type="button" className="soft-action soft-action-plain bus-empty-action" onClick={onSetUp}>
              {t.bus.setUp}
            </button>
          )}
        </div>
      </Sheet>
    )
  }

  return (
    <Sheet id="bus-title" title={t.bus.title} onClose={onClose} className="bus-sheet">
      <div className="dates-head">
        <DatePicker variant="title" label={t.dates.jumpToDate} value={date} onChange={(iso) => onDate(iso < today ? today : iso)} linkText={title} />
        <div className="week-nav" role="group" aria-label={t.plan.label}>
          {date !== today && (
            <button type="button" className="today-chip" onClick={() => onDate(today)}>
              {t.common.today}
            </button>
          )}
          <button type="button" className="week-btn" aria-label={t.plan.prevDay} disabled={date <= today} onClick={() => step(-1)}>
            <ChevronLeftIcon size={18} />
          </button>
          <button type="button" className="week-btn" aria-label={t.plan.nextDay} onClick={() => step(1)}>
            <ChevronRightIcon size={18} />
          </button>
        </div>
      </div>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      {notes.length > 0 && (
        <section className="bus-notes" aria-label={t.bus.news.label}>
          {notes.map((a) => (
            <BusNote key={a.id} note={a} line={lineOf(board, a)} showDay={false} />
          ))}
        </section>
      )}

      {trips.length === 0 ? (
        <div className="card empty-card empty-card-short">
          <strong>{t.bus.noBusDay}</strong>
          {next && next !== date && (
            <button type="button" className="link" onClick={() => onDate(next)}>
              {t.bus.nextBus(fmtShortDate(next))}
            </button>
          )}
        </div>
      ) : (
        <ul className="bus-trips">
          {trips.map((trip) => {
            const { line } = trip
            const closed = trip.cancelled || trip.left
            const facts = [line.provider, line.arrival_time && t.bus.arrives(fmtTime(line.arrival_time))].filter(Boolean)
            const more = [line.name, line.stops.length > 0 && t.bus.via(line.stops.join(', ')), line.note].filter(Boolean)
            const state = trip.cancelled ? t.bus.cancelled : trip.left ? t.bus.gone : trip.mine ? t.bus.youreIn : trip.free === 0 ? t.bus.full : t.bus.seatsLeft(trip.free)
            const stateCls = trip.cancelled ? 'bus-state bus-state-off' : trip.mine && !trip.left ? 'bus-state bus-state-mine' : 'bus-state'
            return (
              <li key={line.id} className={['card', 'bus-trip', trip.mine && !closed && 'bus-trip-mine', closed && 'bus-trip-closed'].filter(Boolean).join(' ')}>
                <div className="bus-trip-head">
                  <span className="bus-trip-time when-value">{fmtTime(line.departure_time)}</span>
                  <span className="bus-trip-text">
                    <strong>
                      {line.origin} <ArrowRightIcon size={14} className="session-arrow" /> {line.destination}
                    </strong>
                    <small>{facts.join(' · ')}</small>
                  </span>
                  <span className={stateCls}>{state}</span>
                </div>
                {trip.delay > 0 && !trip.cancelled && <span className="tag tag-amber bus-trip-late">{t.bus.late(trip.delay)}</span>}
                {more.length > 0 && <p className="bus-trip-note">{more.join(' · ')}</p>}
                {trip.riders.length > 0 && (
                  <div className="bus-riders" role="img" aria-label={`${t.bus.onBoard(trip.riders.length)}: ${trip.riders.map((r) => r.name).join(', ')}`}>
                    {trip.riders.slice(0, 8).map((r) => (
                      <Avatar key={r.id} name={r.name} size="sm" />
                    ))}
                    {trip.riders.length > 8 && <span className="session-crew-more">+{trip.riders.length - 8}</span>}
                    <span className="bus-riders-count">{trip.mine || trip.free === 0 || closed ? t.bus.onBoard(trip.riders.length) : t.bus.seatsLeft(trip.free)}</span>
                  </div>
                )}
                {!closed && (trip.mine || trip.free > 0) && (
                  <button type="button" className={trip.mine ? 'btn btn-block' : 'btn btn-primary btn-block'} disabled={busy !== null} onClick={() => void toggle(trip)}>
                    {trip.mine ? t.bus.giveUp : t.bus.takeSeat}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {phones.length > 0 && (
        <ul className="group bus-phones">
          {phones.map((line) => (
            <li key={line.provider_id}>
              <a className="group-row" href={`tel:${line.provider_phone}`}>
                <span className="drawer-item-icon">
                  <PhoneIcon size={20} />
                </span>
                <span className="group-text">
                  <strong>{t.bus.call(line.provider)}</strong>
                  <small>{line.provider_phone}</small>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  )
}
