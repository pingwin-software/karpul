import { useState, type FormEvent } from 'react'
import { useT } from '../lib/i18n'
import type { ClientSeat } from '../lib/types'
import { PinIcon, XIcon } from './icons'
import { Select } from './Select'

interface Props {
  /** Where the client may get in: the ride's places in order ("" is the start). */
  places: { value: string; label: string; hint?: string }[]
  busy: boolean
  onSubmit: (client: ClientSeat) => void
  onCancel: () => void
}

/**
 * The driver giving a seat to a client: someone from outside the firm, who
 * never uses Karpul. Only the name is needed; the phone reaches only whoever
 * runs the ride (backend: POST /api/rides/{id}/clients).
 */
export function ClientSeatForm({ places, busy, onSubmit, onCancel }: Props) {
  const t = useT()
  const [name, setName] = useState('')
  const [company, setCompany] = useState('')
  const [phone, setPhone] = useState('')
  const [pickup, setPickup] = useState('')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim() || busy) return
    onSubmit({ name: name.trim(), company: company.trim(), phone: phone.trim() || null, pickup })
  }

  return (
    <form className="client-seat" onSubmit={submit}>
      <div className="client-seat-head">
        <span className="field-label">{t.detail.addClient}</span>
        <button type="button" className="icon-btn icon-btn-sm" aria-label={t.common.cancel} onClick={onCancel}>
          <XIcon size={16} />
        </button>
      </div>
      <label className="field">
        <span className="field-label">{t.detail.clientName}</span>
        <input autoFocus required maxLength={80} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">
          {t.detail.clientCompany} <span className="field-optional">{t.form.optional}</span>
        </span>
        <input maxLength={80} autoComplete="off" value={company} onChange={(e) => setCompany(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">
          {t.detail.clientPhone} <span className="field-optional">{t.form.optional}</span>
        </span>
        <input type="tel" inputMode="tel" maxLength={40} autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      {places.length > 1 && (
        <div className="field">
          <span className="field-label" aria-hidden="true">
            {t.detail.clientPickup}
          </span>
          <Select label={t.detail.clientPickup} icon={<PinIcon size={16} />} value={pickup} options={places} onChange={setPickup} />
        </div>
      )}
      <button type="submit" className="btn btn-primary btn-block" disabled={busy || !name.trim()}>
        {t.detail.addClientSubmit}
      </button>
    </form>
  )
}
