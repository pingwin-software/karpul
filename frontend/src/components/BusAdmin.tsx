import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/api'
import { daysLabel, isoWeekday, lineLabel, lineOf, useBuses } from '../lib/buses'
import { addDays, fmtShortDate, fmtTime, parseISODate, toISODate, todayISO } from '../lib/dates'
import { errMsg } from '../lib/errors'
import { useT } from '../lib/i18n'
import type { BusAdminDesk, BusAnnouncementInput, BusLine, BusLineInput, BusProvider } from '../lib/types'
import { BusAnnounceForm } from './BusAnnounceForm'
import { BusNote } from './BusNote'
import { ConfirmDialog } from './ConfirmDialog'
import { DatePicker } from './DatePicker'
import { SegThumb } from './Segmented'
import { ArrowRightIcon, BusIcon, CopyIcon, KebabIcon, KeyIcon, MegaphoneIcon, PencilIcon, PlusIcon, RepeatIcon, TrashIcon, XIcon } from './icons'
import { Menu } from './Menu'
import { Select } from './Select'
import { Sheet } from './Sheet'
import { TimePicker } from './TimePicker'

interface Props {
  onNotice: (text: string) => void
  onClose: () => void
}

const WEEKDAYS = ['1', '2', '3', '4', '5', '6', '7']

type Doomed = { kind: 'provider'; provider: BusProvider } | { kind: 'line'; line: BusLine } | { kind: 'retire'; line: BusLine }

/**
 * The buses, for admins (backend: routers/buses.py): the companies that run
 * them and the timetable, a line per departure. A provider has no account; it
 * gets a link to a page of its own (components/ProviderDesk.tsx) where it
 * posts announcements and sees how many are coming. The link is shown once,
 * when it is made, like a password reset link. *Announce* passes on what a
 * provider said some other way, in its name.
 */
export function BusAdmin({ onNotice, onClose }: Props) {
  const t = useT()
  const a = t.bus.admin
  // The open board: it changes on every `buses.changed`, which is the cue to fetch the desk again.
  const board = useBuses()
  const [desk, setDesk] = useState<BusAdminDesk | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [providerForm, setProviderForm] = useState<BusProvider | 'new' | null>(null)
  const [lineForm, setLineForm] = useState<BusLine | 'new' | null>(null)
  const [announceFor, setAnnounceFor] = useState<BusProvider | null>(null)
  const [formError, setFormError] = useState<string | null>(null)
  const [link, setLink] = useState<{ providerId: number; url: string } | null>(null)
  const [copied, setCopied] = useState(false)
  const [doomed, setDoomed] = useState<Doomed | null>(null)

  const load = useCallback(
    () =>
      api
        .busAdmin()
        .then(setDesk)
        .catch((e) => setError(errMsg(e))),
    [],
  )
  useEffect(() => {
    void load()
  }, [load, board])

  /** One change: run it, fetch the desk again, say what went wrong in the form or on the sheet. */
  async function run(fn: () => Promise<unknown>, inForm = false): Promise<boolean> {
    setBusy(true)
    setError(null)
    setFormError(null)
    try {
      await fn()
      await load()
      return true
    } catch (e) {
      if (inForm) setFormError(errMsg(e))
      else setError(errMsg(e))
      return false
    } finally {
      setBusy(false)
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      /* the link is on screen to select by hand */
    }
  }

  const makeLink = (p: BusProvider) =>
    run(async () => {
      const { path } = await api.busProviderLink(p.id)
      const url = new URL(path, window.location.origin).href
      setLink({ providerId: p.id, url })
      setCopied(false)
      void copy(url)
    })

  const providers = desk?.providers ?? []
  const lines = desk?.lines ?? []
  const closeForms = () => {
    setProviderForm(null)
    setLineForm(null)
    setAnnounceFor(null)
    setFormError(null)
  }

  return (
    <Sheet id="bus-admin-title" className="bus-admin" title={t.bus.manage} onClose={onClose}>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {desk === null && !error && <p className="hint">{t.common.loading}</p>}

      {desk && (
        <>
          <h3 className="section-title">{a.providers}</h3>
          {providers.length === 0 && <p className="hint">{a.noProviders}</p>}
          <ul className="admin-list">
            {providers.map((p) => (
              <li key={p.id} className="admin-row">
                <span className="admin-car-icon" aria-hidden="true">
                  <BusIcon size={18} />
                </span>
                <span className="admin-row-text">
                  <strong>{p.name}</strong>
                  <span>{[p.phone, p.has_link && p.link_issued_at ? a.linkOn(fmtShortDate(p.link_issued_at.slice(0, 10))) : a.linkOff].filter(Boolean).join(' · ')}</span>
                </span>
                <Menu
                  trigger={<KebabIcon />}
                  label={p.name}
                  items={[
                    { label: a.announce, icon: <MegaphoneIcon size={18} />, onSelect: () => setAnnounceFor(p), disabled: busy },
                    { label: p.has_link ? a.newLink : a.makeLink, icon: <KeyIcon size={18} />, onSelect: () => void makeLink(p), disabled: busy },
                    ...(p.has_link
                      ? [
                          {
                            label: a.revokeLink,
                            icon: <XIcon size={18} />,
                            onSelect: () =>
                              void run(() => api.revokeBusProviderLink(p.id)).then((ok) => {
                                if (!ok) return
                                setLink(null)
                                onNotice(a.linkOffDone)
                              }),
                            disabled: busy,
                          },
                        ]
                      : []),
                    { label: t.common.edit, icon: <PencilIcon size={18} />, onSelect: () => setProviderForm(p), disabled: busy },
                    { label: t.common.remove, icon: <TrashIcon size={18} />, onSelect: () => setDoomed({ kind: 'provider', provider: p }), danger: true, disabled: busy },
                  ]}
                />
                {link?.providerId === p.id && (
                  <div className="admin-editor reset-link">
                    <span className="field-label">{a.linkTitle(p.name)}</span>
                    <div className="feed-row">
                      <KeyIcon size={18} />
                      <code className="feed-url">{link.url}</code>
                      <button type="button" className="btn btn-soft" onClick={() => void copy(link.url)}>
                        <CopyIcon size={16} /> {copied ? a.linkCopied : t.common.copy}
                      </button>
                    </div>
                    <p className="hint hint-tight">{a.linkHint}</p>
                  </div>
                )}
              </li>
            ))}
          </ul>
          <button type="button" className="soft-action bus-admin-add" onClick={() => setProviderForm('new')}>
            <PlusIcon size={16} weight="bold" /> {a.addProvider}
          </button>

          {providers.length > 0 && (
            <>
              <h3 className="section-title">{a.lines}</h3>
              {lines.length === 0 && <p className="hint">{a.noLines}</p>}
              <ul className="admin-list">
                {lines.map((l) => (
                  <li key={l.id} className={l.active ? 'admin-row' : 'admin-row admin-row-retired'}>
                    <span className="bus-admin-time when-value">{fmtTime(l.departure_time)}</span>
                    <span className="admin-row-text">
                      <strong>
                        {l.origin} <ArrowRightIcon size={14} className="session-arrow" /> {l.destination}
                        {!l.active && <span className="tag tag-muted">{a.retired}</span>}
                      </strong>
                      <span>{[l.provider, l.day !== null ? fmtShortDate(l.day) : daysLabel(l.days, t.bus.days, t.bus.everyDay), t.upcoming.seats(l.seats)].join(' · ')}</span>
                    </span>
                    <Menu
                      trigger={<KebabIcon />}
                      label={lineLabel(l)}
                      items={[
                        { label: t.common.edit, icon: <PencilIcon size={18} />, onSelect: () => setLineForm(l), disabled: busy },
                        l.active
                          ? { label: a.retire, icon: <XIcon size={18} />, onSelect: () => setDoomed({ kind: 'retire', line: l }), disabled: busy }
                          : { label: a.bringBack, icon: <RepeatIcon size={18} />, onSelect: () => void run(() => api.updateBusLine(l.id, { active: true })), disabled: busy },
                        { label: t.common.remove, icon: <TrashIcon size={18} />, onSelect: () => setDoomed({ kind: 'line', line: l }), danger: true, disabled: busy },
                      ]}
                    />
                  </li>
                ))}
              </ul>
              <button type="button" className="soft-action bus-admin-add" onClick={() => setLineForm('new')}>
                <PlusIcon size={16} weight="bold" /> {a.addLine}
              </button>
            </>
          )}

          {board.announcements.length > 0 && (
            <>
              <h3 className="section-title">{t.bus.announce.list}</h3>
              <section className="bus-notes">
                {board.announcements.map((n) => (
                  <BusNote key={n.id} note={n} line={lineOf(board, n)}>
                    <button type="button" className="btn" disabled={busy} onClick={() => void run(() => api.removeBusAnnouncement(n.id))}>
                      {t.bus.announce.takeBack}
                    </button>
                  </BusNote>
                ))}
              </section>
            </>
          )}
        </>
      )}

      {providerForm && (
        <ProviderForm
          provider={providerForm === 'new' ? null : providerForm}
          busy={busy}
          error={formError}
          onClose={closeForms}
          onSave={(input) =>
            void run(() => (providerForm === 'new' ? api.addBusProvider(input) : api.updateBusProvider(providerForm.id, input)), true).then((ok) => {
              if (ok) closeForms()
            })
          }
        />
      )}

      {lineForm && (
        <LineForm
          line={lineForm === 'new' ? null : lineForm}
          providers={providers}
          busy={busy}
          error={formError}
          onClose={closeForms}
          onSave={(input) =>
            void run(() => (lineForm === 'new' ? api.addBusLine(input) : api.updateBusLine(lineForm.id, input)), true).then((ok) => {
              if (ok) closeForms()
            })
          }
        />
      )}

      {announceFor && (
        <Sheet stacked id="bus-announce-title" title={`${t.bus.announce.title}: ${announceFor.name}`} onClose={closeForms}>
          <BusAnnounceForm
            lines={lines.filter((l) => l.active && l.provider_id === announceFor.id)}
            busy={busy}
            error={formError}
            onPost={(input: BusAnnouncementInput) =>
              void run(() => api.announceBus(announceFor.id, input), true).then((ok) => {
                if (!ok) return
                closeForms()
                onNotice(t.bus.announce.posted)
              })
            }
          />
        </Sheet>
      )}

      {doomed && (
        <ConfirmDialog
          title={doomed.kind === 'provider' ? a.removeProvider(doomed.provider.name) : doomed.kind === 'line' ? a.removeLine(lineLabel(doomed.line)) : `${a.retire}: ${lineLabel(doomed.line)}`}
          body={doomed.kind === 'provider' ? a.removeProviderBody : doomed.kind === 'line' ? a.removeLineBody : a.retireBody}
          confirmLabel={doomed.kind === 'retire' ? a.retire : t.common.remove}
          busy={busy}
          onConfirm={() =>
            void run(() =>
              doomed.kind === 'provider' ? api.deleteBusProvider(doomed.provider.id) : doomed.kind === 'line' ? api.deleteBusLine(doomed.line.id) : api.updateBusLine(doomed.line.id, { active: false }),
            ).then(() => setDoomed(null))
          }
          onCancel={() => setDoomed(null)}
        />
      )}
    </Sheet>
  )
}

interface ProviderFormProps {
  provider: BusProvider | null
  busy: boolean
  error: string | null
  onSave: (input: { name: string; phone: string | null }) => void
  onClose: () => void
}

function ProviderForm({ provider, busy, error, onSave, onClose }: ProviderFormProps) {
  const t = useT()
  const a = t.bus.admin
  const [name, setName] = useState(provider?.name ?? '')
  const [phone, setPhone] = useState(provider?.phone ?? '')
  return (
    <Sheet
      stacked
      as="form"
      id="bus-provider-title"
      className="panel-short"
      title={provider ? a.editProvider : a.newProvider}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault()
        if (name.trim()) onSave({ name: name.trim(), phone: phone.trim() || null })
      }}
      footer={
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || !name.trim()}>
          {busy ? t.common.saving : t.common.save}
        </button>
      }
    >
      <label className="field">
        <span className="field-label">{a.company}</span>
        <input autoFocus maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">
          {a.phone} <span className="field-optional">{t.auth.optional}</span>
        </span>
        <input type="tel" inputMode="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Sheet>
  )
}

interface LineFormProps {
  line: BusLine | null
  providers: BusProvider[]
  busy: boolean
  error: string | null
  onSave: (input: BusLineInput) => void
  onClose: () => void
}

/** A line: who runs it, the way, when, on which weekdays, and how many seats the bus has. */
function LineForm({ line, providers, busy, error, onSave, onClose }: LineFormProps) {
  const t = useT()
  const a = t.bus.admin
  const [providerId, setProviderId] = useState<number | null>(line?.provider_id ?? (providers.length === 1 ? providers[0].id : null))
  const [origin, setOrigin] = useState(line?.origin ?? '')
  const [destination, setDestination] = useState(line?.destination ?? '')
  const [departs, setDeparts] = useState(line?.departure_time.slice(0, 5) ?? '07:00')
  const [arrives, setArrives] = useState<string | null>(line?.arrival_time?.slice(0, 5) ?? null)
  // Mostly a bus is hired for one day, so a new one starts as that.
  const today = todayISO()
  const [once, setOnce] = useState(line ? line.day !== null : true)
  const [day, setDay] = useState(line?.day ?? toISODate(addDays(parseISODate(today), 1)))
  const [days, setDays] = useState(line && line.day === null ? line.days : '12345')
  const [seats, setSeats] = useState(String(line?.seats ?? 30))
  const [stops, setStops] = useState(line?.stops.join('\n') ?? '')
  const [name, setName] = useState(line?.name ?? '')
  const [note, setNote] = useState(line?.note ?? '')
  const seatCount = Number(seats)
  const ready = providerId !== null && origin.trim() !== '' && destination.trim() !== '' && (once ? day >= today || day === line?.day : days !== '') && Number.isInteger(seatCount) && seatCount > 0

  return (
    <Sheet
      stacked
      as="form"
      id="bus-line-title"
      title={line ? a.editLine : a.newLine}
      onClose={onClose}
      onSubmit={(e) => {
        e.preventDefault()
        if (!ready || providerId === null) return
        onSave({
          provider_id: providerId,
          name: name.trim(),
          origin: origin.trim(),
          destination: destination.trim(),
          stops: stops
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          departure_time: departs,
          arrival_time: arrives,
          day: once ? day : null,
          days: once ? String(isoWeekday(day)) : days,
          seats: seatCount,
          note: note.trim(),
          active: line?.active ?? true,
        })
      }}
      footer={
        <button type="submit" className="btn btn-primary btn-block" disabled={busy || !ready}>
          {busy ? t.common.saving : t.common.save}
        </button>
      }
    >
      {providers.length > 1 && (
        <div className="field">
          <span className="field-label">{a.provider}</span>
          <Select label={a.provider} value={providerId} onChange={setProviderId} placeholder={t.common.choose} options={providers.map((p) => ({ value: p.id, label: p.name }))} />
        </div>
      )}
      <div className="grid-2">
        <label className="field">
          <span className="field-label">{a.from}</span>
          <input maxLength={120} value={origin} onChange={(e) => setOrigin(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">{a.to}</span>
          <input maxLength={120} value={destination} onChange={(e) => setDestination(e.target.value)} />
        </label>
      </div>
      <div className="grid-2">
        <div className="field">
          <span className="field-label">{a.departs}</span>
          <TimePicker label={a.departs} value={departs} onChange={setDeparts} />
        </div>
        <div className="field">
          <span className="field-label">
            {a.arrives} <span className="field-optional">{t.auth.optional}</span>
          </span>
          {arrives === null ? (
            <button type="button" className="soft-action soft-action-plain" onClick={() => setArrives(departs)}>
              {a.setArrival}
            </button>
          ) : (
            <span className="bus-line-arrives">
              <TimePicker label={a.arrives} value={arrives} onChange={setArrives} />
              <button type="button" className="icon-btn icon-btn-sm" aria-label={t.common.clear} onClick={() => setArrives(null)}>
                <XIcon size={16} />
              </button>
            </span>
          )}
        </div>
      </div>
      <div className="field">
        <span className="field-label">{a.runs}</span>
        <div className="segmented" role="radiogroup" aria-label={a.runs}>
          <SegThumb count={2} index={once ? 0 : 1} />
          <button type="button" role="radio" aria-checked={once} className={once ? 'seg seg-on' : 'seg'} onClick={() => setOnce(true)}>
            {a.once}
          </button>
          <button type="button" role="radio" aria-checked={!once} className={!once ? 'seg seg-on' : 'seg'} onClick={() => setOnce(false)}>
            {a.weekly}
          </button>
        </div>
      </div>
      {once ? (
        <div className="field">
          <span className="field-label">{a.day}</span>
          <DatePicker label={a.day} value={day} onChange={(iso) => setDay(iso < today ? today : iso)} />
        </div>
      ) : (
        <div className="field">
          <span className="field-label">{a.runsOn}</span>
          <div className="bus-days" role="group" aria-label={a.runsOn}>
            {WEEKDAYS.map((d, i) => {
              const on = days.includes(d)
              return (
                <button
                  key={d}
                  type="button"
                  className={on ? 'chip chip-on' : 'chip'}
                  aria-pressed={on}
                  onClick={() => setDays(WEEKDAYS.filter((x) => (x === d ? !on : days.includes(x))).join(''))}
                >
                  {t.bus.days[i]}
                </button>
              )
            })}
          </div>
        </div>
      )}
      <label className="field">
        <span className="field-label">{a.seats}</span>
        <input type="number" inputMode="numeric" min={1} max={100} value={seats} onChange={(e) => setSeats(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">
          {a.stops} <span className="field-optional">{t.auth.optional}</span>
        </span>
        <textarea rows={3} value={stops} onChange={(e) => setStops(e.target.value)} />
      </label>
      <p className="hint hint-tight">{a.stopsHint}</p>
      <label className="field">
        <span className="field-label">
          {a.name} <span className="field-optional">{t.auth.optional}</span>
        </span>
        <input maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">
          {a.note} <span className="field-optional">{t.auth.optional}</span>
        </span>
        <input maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <p className="hint hint-tight">{a.noteHint}</p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </Sheet>
  )
}
