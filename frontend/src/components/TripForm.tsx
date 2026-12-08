import { useState, type FormEvent } from 'react'
import { addDays, parseISODate, toISODate, todayISO } from '../lib/dates'
import { tripStart } from '../lib/buses'
import { useT } from '../lib/i18n'
import { useKept } from '../lib/keep'
import { LAST_ROUTE_KEY } from '../lib/rideForm'
import type { Trip, TripInput, TripMode } from '../lib/types'
import { DatePicker } from './DatePicker'
import { PinIcon } from './icons'
import { PlaceInput } from './PlaceInput'
import { SegThumb } from './Segmented'
import { Sheet } from './Sheet'
import { TimePicker } from './TimePicker'

const MODES: TripMode[] = ['train', 'bus']
/** How far ahead a trip may be (backend: app/trips.py). */
const MAX_DAYS_AHEAD = 92

/** The way you last went, so a commute is two taps (the ride form's memory). */
function lastWay(): { origin: string; destination: string } {
  try {
    const r = JSON.parse(localStorage.getItem(LAST_ROUTE_KEY) ?? '{}') as { origin?: string; destination?: string }
    return { origin: r.origin ?? '', destination: r.destination ?? '' }
  } catch {
    return { origin: '', destination: '' }
  }
}

interface Props {
  /** The trip being changed; none, a new one. */
  trip?: Trip | null
  /** The day a new trip starts on; a past day starts at today instead. */
  date: string
  submitting: boolean
  error: string | null
  onSubmit: (input: TripInput) => void
  onClose: () => void
}

/**
 * "I'm on the 07:32 to Beograd, who's coming?" (backend: app/trips.py). A
 * short form on purpose: train or bus, the day and the time, the way, and a
 * line on which one or where to meet. Nobody drives and nothing is booked, so
 * there are no seats to count.
 */
export function TripForm({ trip = null, date, submitting, error, onSubmit, onClose }: Props) {
  const t = useT()
  const today = todayISO()
  const [last] = useState(lastWay)
  const [start] = useState(() => tripStart(date, today))
  // A new trip keeps what was typed through a reload; an edit starts from the trip.
  const k = trip ? `tripForm.${trip.id}` : 'tripForm'
  const [mode, setMode] = useKept<TripMode>(`${k}.mode`, trip?.mode ?? 'train')
  const [day, setDay] = useKept(`${k}.day`, trip?.ride_date ?? start.day)
  const [time, setTime] = useKept(`${k}.time`, trip?.departure_time.slice(0, 5) ?? start.time)
  const [origin, setOrigin] = useKept(`${k}.origin`, trip?.origin ?? last.origin)
  const [destination, setDestination] = useKept(`${k}.destination`, trip?.destination ?? last.destination)
  const [note, setNote] = useKept(`${k}.note`, trip?.note ?? '')

  const latest = toISODate(addDays(parseISODate(today), MAX_DAYS_AHEAD))
  const dayError = day < today || day > latest
  const ready = !dayError && origin.trim() !== '' && destination.trim() !== ''

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!ready || submitting) return
    onSubmit({ mode, ride_date: day, departure_time: time, origin: origin.trim(), destination: destination.trim(), note: note.trim() })
  }

  return (
    <Sheet
      id="trip-form-title"
      title={trip ? t.trip.editTitle : t.trip.newTitle}
      as="form"
      onSubmit={submit}
      onClose={onClose}
      footer={
        <button type="submit" className="btn btn-primary btn-block" disabled={!ready || submitting}>
          {submitting ? t.common.saving : trip ? t.common.save : t.trip.post}
        </button>
      }
    >
      <div className="segmented" role="radiogroup" aria-label={t.trip.mode}>
        <SegThumb count={MODES.length} index={MODES.indexOf(mode)} />
        {MODES.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={m === mode} className={m === mode ? 'seg seg-on' : 'seg'} onClick={() => setMode(m)}>
            {t.trip.modes[m]}
          </button>
        ))}
      </div>

      <div className="field">
        <span className="field-label">{t.form.when}</span>
        <div className="grid-2">
          <div className="subfield">
            <span className="subfield-label">{t.trip.day}</span>
            <DatePicker label={t.trip.day} value={day} onChange={setDay} />
          </div>
          <div className="subfield">
            <span className="subfield-label">{t.trip.leaves}</span>
            <TimePicker label={t.trip.leaves} value={time} onChange={setTime} />
          </div>
        </div>
      </div>

      <div className="field">
        <span className="field-label">{t.form.route}</span>
        <div className="route">
          <span className="route-row">
            <PinIcon size={16} />
            <span className="route-tag">{t.trip.from}</span>
            <PlaceInput required label={t.trip.from} value={origin} point={null} onChange={(value) => setOrigin(value)} />
          </span>
          <span className="route-row">
            <PinIcon size={16} />
            <span className="route-tag">{t.trip.to}</span>
            <PlaceInput required label={t.trip.to} value={destination} point={null} onChange={(value) => setDestination(value)} />
          </span>
        </div>
      </div>

      <label className="field">
        <span className="field-label">
          {t.trip.note} <span className="field-optional">{t.form.optional}</span>
        </span>
        <input maxLength={200} placeholder={t.trip.notePlaceholder} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>

      {/* The server's own wordings, so the two never say it differently. */}
      {dayError && <p className="error">{t.apiError(day < today ? 'That day is already over' : 'Post a trip at most three months ahead')}</p>}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Sheet>
  )
}
