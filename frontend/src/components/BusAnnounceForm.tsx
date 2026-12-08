import { useState } from 'react'
import { lineLabel } from '../lib/buses'
import { todayISO } from '../lib/dates'
import { useT } from '../lib/i18n'
import type { BusAnnouncementInput, BusKind, BusLine } from '../lib/types'
import { DatePicker } from './DatePicker'
import { SegThumb } from './Segmented'
import { Select } from './Select'

const KINDS: BusKind[] = ['delay', 'cancelled', 'info']
const MINUTES = [5, 10, 15, 20, 30, 45, 60, 90, 120]
/** `Select` wants a value for "every line"; no line has id 0. */
const ALL = 0

interface Props {
  /** The provider's lines that still run. */
  lines: BusLine[]
  busy: boolean
  error: string | null
  onPost: (input: BusAnnouncementInput) => void
}

/**
 * What a provider says about its bus, as the fewest questions: what happened
 * (late, cancelled, or plain news), which bus, which day, and its own words.
 * A delay and a cancellation are always about one day; news may be about none.
 * The same fields serve the provider on its own page (ProviderDesk) and an
 * admin passing its word on (BusAdmin).
 */
export function BusAnnounceForm({ lines, busy, error, onPost }: Props) {
  const t = useT()
  const [kind, setKind] = useState<BusKind>('delay')
  const [lineId, setLineId] = useState<number>(lines.length === 1 ? lines[0].id : ALL)
  // A bus that runs once is about its own day.
  const dayOf = (id: number) => lines.find((l) => l.id === id)?.day ?? null
  const [day, setDay] = useState(() => {
    const once = dayOf(lineId)
    return once !== null && once >= todayISO() ? once : todayISO()
  })
  const pickLine = (id: number) => {
    setLineId(id)
    const once = dayOf(id)
    if (once !== null && once >= todayISO()) setDay(once)
  }
  const [oneDay, setOneDay] = useState(false)
  const [minutes, setMinutes] = useState(15)
  const [body, setBody] = useState('')
  const dated = kind !== 'info' || oneDay
  const ready = kind !== 'info' || body.trim() !== ''

  return (
    <form
      className="stack bus-announce"
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready || busy) return
        onPost({ kind, line_id: lineId === ALL ? null : lineId, day: dated ? day : null, delay_minutes: kind === 'delay' ? minutes : null, body: body.trim() })
      }}
    >
      <div className="segmented" role="radiogroup" aria-label={t.bus.announce.kind}>
        <SegThumb count={KINDS.length} index={KINDS.indexOf(kind)} />
        {KINDS.map((k) => (
          <button key={k} type="button" role="radio" aria-checked={k === kind} className={k === kind ? 'seg seg-on' : 'seg'} onClick={() => setKind(k)}>
            {t.bus.announce.kinds[k]}
          </button>
        ))}
      </div>

      <div className="field">
        <span className="field-label">{t.bus.announce.line}</span>
        <Select
          label={t.bus.announce.line}
          value={lineId}
          onChange={pickLine}
          options={[{ value: ALL, label: t.bus.announce.allLines }, ...lines.map((l) => ({ value: l.id, label: lineLabel(l) }))]}
        />
      </div>

      {kind === 'info' && (
        <label className="toggle">
          <span>{t.bus.announce.oneDay}</span>
          <input type="checkbox" checked={oneDay} onChange={(e) => setOneDay(e.target.checked)} />
        </label>
      )}

      {dated && (
        <div className={kind === 'delay' ? 'grid-2' : undefined}>
          <div className="field">
            <span className="field-label">{t.bus.announce.day}</span>
            <DatePicker label={t.bus.announce.day} value={day} onChange={(iso) => setDay(iso < todayISO() ? todayISO() : iso)} />
          </div>
          {kind === 'delay' && (
            <div className="field">
              <span className="field-label">{t.bus.announce.minutes}</span>
              <Select label={t.bus.announce.minutes} value={minutes} onChange={setMinutes} options={MINUTES.map((m) => ({ value: m, label: t.bus.announce.minutesChoice(m) }))} />
            </div>
          )}
        </div>
      )}

      <label className="field">
        <span className="field-label">
          {t.bus.announce.text} {kind !== 'info' && <span className="field-optional">{t.auth.optional}</span>}
        </span>
        <textarea rows={3} maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>

      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}

      <button type="submit" className="btn btn-primary btn-block" disabled={!ready || busy}>
        {busy ? t.bus.announce.posting : t.bus.announce.post}
      </button>
    </form>
  )
}
