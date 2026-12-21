import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { CLOCK, fmtDayDate, fmtDayLabel, toISODate } from '../lib/dates'
import { useT } from '../lib/i18n'
import { intlTag } from '../lib/locale'
import type { ActivityFilter, ActivityLine } from '../lib/types'
import { Avatar } from './Avatar'
import { BellIcon } from './icons'
import { SegThumb } from './Segmented'
import { Sheet } from './Sheet'

interface Props {
  /** The ride a line is about, opened on the board (when it still exists). */
  onOpenRide: (rideId: number) => void
  onClose: () => void
}

const PAGE = 200
const FILTERS: ActivityFilter[] = ['all', 'request', 'push', 'error']

/**
 * What happened in the app over the last week, newest first, a heading per
 * day (backend: app/activity.py, GET /api/admin/activity): each change someone
 * made, and each notification Karpul meant to send with what became of it.
 * Opened like Iris's Backoffice, by tapping the Karpul wordmark five times
 * (lib/secretTaps.ts), and only for admins: the server refuses everyone else.
 */
export function ActivityLog({ onOpenRide, onClose }: Props) {
  const t = useT()
  const a = t.activity
  const [filter, setFilter] = useState<ActivityFilter>('all')
  const [person, setPerson] = useState<{ id: number; name: string } | null>(null)
  const [lines, setLines] = useState<ActivityLine[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [more, setMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)

  const query = (before?: number) => api.activity({ kind: filter === 'all' ? undefined : filter, person: person?.id, before })

  useEffect(() => {
    let live = true
    setLines(null)
    setError(null)
    query()
      .then((page) => {
        if (!live) return
        setLines(page)
        setMore(page.length >= PAGE)
      })
      .catch((e) => live && setError(t.apiError(e instanceof Error ? e.message : String(e))))
    return () => {
      live = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, person?.id, t])

  const older = async () => {
    if (!lines?.length) return
    setLoadingMore(true)
    try {
      const page = await query(lines[lines.length - 1].id)
      setLines([...lines, ...page])
      setMore(page.length >= PAGE)
    } catch (e) {
      setError(t.apiError(e instanceof Error ? e.message : String(e)))
    } finally {
      setLoadingMore(false)
    }
  }

  const days: { date: string; lines: ActivityLine[] }[] = []
  for (const line of lines ?? []) {
    const date = toISODate(new Date(line.at))
    const last = days[days.length - 1]
    if (last?.date === date) last.lines.push(line)
    else days.push({ date, lines: [line] })
  }

  const what = (line: ActivityLine) =>
    line.kind === 'push' ? (a.pushes[line.detail] ?? line.detail.replace(/_/g, ' ')) : ((a.routes as Record<string, string>)[line.route] ?? line.route)

  return (
    <Sheet id="activity-title" title={a.title} className="admin-log activity-log" onClose={onClose}>
      <p className="hint">{a.kept}</p>
      <div className="segmented" role="radiogroup" aria-label={a.title}>
        <SegThumb count={FILTERS.length} index={FILTERS.indexOf(filter)} />
        {FILTERS.map((f) => (
          <button key={f} type="button" role="radio" aria-checked={filter === f} className={filter === f ? 'seg seg-on' : 'seg'} onClick={() => setFilter(f)}>
            {a.filters[f]}
          </button>
        ))}
      </div>
      {person && (
        <button type="button" className="activity-person" onClick={() => setPerson(null)}>
          <Avatar name={person.name} size="sm" />
          <span>{person.name}</span>
          <span className="activity-person-clear">{a.everyone}</span>
        </button>
      )}
      {error && <p className="error">{error}</p>}
      {lines === null && !error && <p className="hint">{t.common.loading}</p>}
      {lines?.length === 0 && <div className="card empty-card empty-card-short">{a.empty}</div>}
      {days.map((day) => (
        <section key={day.date} className="log-day">
          <h3 className="section-title">
            {fmtDayLabel(day.date)}
            <span className="section-count">{fmtDayDate(day.date)}</span>
          </h3>
          <ol className="log-list">
            {day.lines.map((line) => {
              const refused = line.kind === 'request' && line.status >= 400
              const delivered = line.outcome.startsWith('sent:')
              return (
                <li key={line.id} className={refused ? 'log-item activity-refused' : 'log-item'}>
                  {line.kind === 'push' ? (
                    <span className="activity-bell" aria-hidden="true">
                      <BellIcon size={15} />
                    </span>
                  ) : (
                    <Avatar name={line.actor_name || '?'} size="sm" />
                  )}
                  <div className="log-body">
                    <span className="log-when">{new Date(line.at).toLocaleTimeString(intlTag(), { ...CLOCK, second: '2-digit' })}</span>
                    <span className="log-what">
                      <span className="log-line">
                        {line.kind === 'request' &&
                          (line.actor_id !== null ? (
                            <button type="button" className="activity-who" title={a.person} onClick={() => setPerson({ id: line.actor_id!, name: line.actor_name })}>
                              {line.actor_name}
                            </button>
                          ) : (
                            <span className="activity-who activity-nobody">{a.nobody}</span>
                          ))}
                        {line.kind === 'request' && ' · '}
                        {what(line)}
                      </span>
                      {line.kind === 'push' && (
                        <span className="log-ride">
                          {line.target_id !== null ? (
                            <button type="button" className="activity-who" title={a.person} onClick={() => setPerson({ id: line.target_id!, name: line.target_name })}>
                              {a.pushTo(line.target_name)}
                            </button>
                          ) : (
                            a.pushTo(line.target_name)
                          )}
                          {' · '}
                          <span className={delivered ? 'activity-ok' : 'activity-warn'}>{a.outcome(line.outcome)}</span>
                        </span>
                      )}
                      {refused && <span className="log-ride activity-warn">{a.status(line.status)}</span>}
                      {line.ride_id !== null && (
                        <button type="button" className="activity-ride" onClick={() => onOpenRide(line.ride_id!)}>
                          {t.adminLog.openRide}
                        </button>
                      )}
                    </span>
                  </div>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
      {more && (
        <button type="button" className="btn btn-soft btn-block" disabled={loadingMore} onClick={() => void older()}>
          {loadingMore ? t.common.loading : a.older}
        </button>
      )}
    </Sheet>
  )
}
