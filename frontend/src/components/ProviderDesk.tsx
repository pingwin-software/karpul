import { useCallback, useEffect, useState } from 'react'
import { ApiError, api } from '../lib/api'
import { fmtDayDate, fmtDayLabel, fmtTime } from '../lib/dates'
import { errMsg } from '../lib/errors'
import { useT } from '../lib/i18n'
import type { BusAnnouncementInput, BusProviderDesk } from '../lib/types'
import { BusAnnounceForm } from './BusAnnounceForm'
import { BusNote } from './BusNote'
import { ArrowRightIcon } from './icons'
import { LanguageSwitch } from './LanguageSwitch'
import { Logo } from './Logo'

/** How often the head counts are fetched again while the page is open. */
const REFRESH_MS = 60_000

/**
 * The bus provider's own page, opened from the link an admin made for it
 * (`/bus#<key>`): no account and no board. The key rides in a header on every
 * call (`X-Provider-Key`) and never in a URL the server sees. Three things
 * here: post an announcement (it is pushed to the people with a seat), take
 * one back, and see how many are coming on each bus over the next two weeks.
 * A number only: who they are is the office's business.
 */
export function ProviderDesk({ accessKey }: { accessKey: string }) {
  const t = useT()
  const [desk, setDesk] = useState<BusProviderDesk | null>(null)
  const [dead, setDead] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  // A posted announcement empties the form: a new key remounts it.
  const [formKey, setFormKey] = useState(0)
  const [posted, setPosted] = useState(false)

  const load = useCallback(
    () =>
      api
        .providerDesk(accessKey)
        .then((d) => {
          setDesk(d)
          setError(null)
        })
        .catch((e) => {
          if (e instanceof ApiError && e.status === 401) setDead(true)
          else setError(errMsg(e))
        }),
    [accessKey],
  )
  useEffect(() => {
    void load()
    const timer = window.setInterval(() => document.visibilityState === 'visible' && void load(), REFRESH_MS)
    const onShow = () => document.visibilityState === 'visible' && void load()
    document.addEventListener('visibilitychange', onShow)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onShow)
    }
  }, [load])

  async function post(input: BusAnnouncementInput) {
    setBusy(true)
    setFormError(null)
    setPosted(false)
    try {
      await api.providerAnnounce(accessKey, input)
      await load()
      setFormKey((k) => k + 1)
      setPosted(true)
    } catch (e) {
      setFormError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  async function takeBack(id: number) {
    setBusy(true)
    try {
      await api.providerUnannounce(accessKey, id)
      await load()
    } catch (e) {
      setError(errMsg(e))
    } finally {
      setBusy(false)
    }
  }

  const days = desk ? [...new Set(desk.counts.map((c) => c.date))].sort() : []

  return (
    <div className="auth desk">
      <div className="auth-card card">
        <h1 className="auth-title">
          <Logo plain /> {desk?.provider ?? 'Karpul'}
        </h1>
        {dead ? (
          <p className="error" role="alert">
            {t.bus.desk.deadLink}
          </p>
        ) : (
          <>
            <p className="auth-tagline">{t.bus.desk.tagline}</p>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {desk === null && !error && <p className="hint">{t.common.loading}</p>}
            {desk && desk.lines.length === 0 && <p className="hint">{t.bus.desk.noLines}</p>}
            {desk && desk.lines.length > 0 && <BusAnnounceForm key={formKey} lines={desk.lines} busy={busy} error={formError} onPost={(input) => void post(input)} />}
            {posted && (
              <p className="desk-posted" role="status">
                {t.bus.announce.posted}
              </p>
            )}
          </>
        )}
      </div>

      {desk && !dead && desk.announcements.length > 0 && (
        <section className="desk-section" aria-label={t.bus.announce.list}>
          <h2 className="section-title">{t.bus.announce.list}</h2>
          <div className="bus-notes">
            {desk.announcements.map((a) => (
              <BusNote key={a.id} note={a} line={desk.lines.find((l) => l.id === a.line_id) ?? null}>
                <button type="button" className="btn" disabled={busy} onClick={() => void takeBack(a.id)}>
                  {t.bus.announce.takeBack}
                </button>
              </BusNote>
            ))}
          </div>
        </section>
      )}

      {desk && !dead && desk.lines.length > 0 && (
        <section className="desk-section" aria-label={t.bus.desk.coming}>
          <h2 className="section-title">{t.bus.desk.coming}</h2>
          {days.length === 0 && <p className="hint">{t.bus.desk.nobody}</p>}
          {days.map((day) => (
            <div key={day} className="desk-day">
              <h3 className="section-title upcoming-head">
                <span className="upcoming-day-name">{fmtDayLabel(day)}</span>
                <span className="section-count">{fmtDayDate(day)}</span>
              </h3>
              <ul className="group">
                {desk.counts
                  .filter((c) => c.date === day)
                  .map((c) => {
                    const line = desk.lines.find((l) => l.id === c.line_id)
                    if (!line) return null
                    return (
                      <li key={c.line_id}>
                        <span className="group-row desk-count">
                          <span className="session-time when-value">{fmtTime(line.departure_time)}</span>
                          <span className="group-text">
                            <strong className="session-route">
                              {line.origin} <ArrowRightIcon size={14} className="session-arrow" /> {line.destination}
                            </strong>
                          </span>
                          <span className="desk-count-n">{t.bus.desk.count(c.taken, line.seats)}</span>
                        </span>
                      </li>
                    )
                  })}
              </ul>
            </div>
          ))}
        </section>
      )}

      <LanguageSwitch compact />
    </div>
  )
}
