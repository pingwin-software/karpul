import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, type SignupMode, type SignupSettings } from '../lib/api'
import { messages, useT } from '../lib/i18n'
import { until } from '../lib/linkExpiry'
import type { AdminUser } from '../lib/types'
import { CopyIcon, KeyIcon, PlusIcon } from './icons'
import { Select } from './Select'

/**
 * The top of *People*: who can make an account on this firm's Karpul
 * (app/signup.py: anyone with the address, anyone with the join link, or only
 * people an admin adds), the join link itself, and *Add a person*, which
 * makes an account and hands back the one-time link that sets its password.
 */
export function JoinSettings({ onAdded }: { onAdded: (user: AdminUser) => void }) {
  const t = useT()
  const [settings, setSettings] = useState<SignupSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [made, setMade] = useState<{ name: string; url: string; expires: string } | null>(null)

  useEffect(() => {
    let live = true
    api
      .signupSettings()
      .then((s) => live && setSettings(s))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [])

  const fail = (e: unknown) => setError(e instanceof ApiError ? messages().apiError(e.message) : messages().common.somethingWrong)

  async function change(run: () => Promise<SignupSettings>) {
    setBusy(true)
    setError(null)
    try {
      setSettings(await run())
    } catch (e) {
      fail(e)
    } finally {
      setBusy(false)
    }
  }

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(url)
      setTimeout(() => setCopied(null), 2000)
    } catch {
      /* the link is on screen to select by hand */
    }
  }

  if (!settings) return null
  const joinUrl = settings.join_path ? new URL(settings.join_path, window.location.origin).href : null

  return (
    <div className="join-settings stack">
      <div className="field">
        <span className="field-label">{t.people.joining}</span>
        <Select<SignupMode>
          label={t.people.joining}
          value={settings.mode}
          disabled={busy}
          onChange={(mode) => void change(() => api.setSignupMode(mode))}
          options={[
            { value: 'open', label: t.people.joinOpen },
            { value: 'link', label: t.people.joinLink },
            { value: 'closed', label: t.people.joinClosed },
          ]}
        />
      </div>
      {joinUrl && (
        <div className="admin-editor reset-link">
          <span className="field-label">{t.people.joinLinkLabel}</span>
          <div className="feed-row">
            <KeyIcon size={18} />
            <code className="feed-url">{joinUrl}</code>
            <button type="button" className="btn btn-soft" onClick={() => void copy(joinUrl)}>
              <CopyIcon size={16} /> {copied === joinUrl ? t.toasts.linkCopied : t.common.copy}
            </button>
          </div>
          <div className="row-end">
            <span className="hint hint-tight">{t.people.newJoinLinkHint}</span>
            <button type="button" className="btn btn-soft" disabled={busy} onClick={() => void change(api.newJoinLink)}>
              {t.people.newJoinLink}
            </button>
          </div>
        </div>
      )}
      {error && <p className="error">{error}</p>}
      {adding ? (
        <AddPerson
          onCancel={() => setAdding(false)}
          onAdded={(user, path, expires) => {
            const url = new URL(path, window.location.origin).href
            setAdding(false)
            setMade({ name: user.display_name, url, expires })
            void copy(url)
            onAdded(user)
          }}
        />
      ) : (
        <button type="button" className="btn btn-soft" onClick={() => setAdding(true)}>
          <PlusIcon size={16} /> {t.people.addPerson}
        </button>
      )}
      {made && (
        <div className="admin-editor reset-link">
          <span className="field-label">{t.people.passwordLinkFor(made.name)}</span>
          <div className="feed-row">
            <KeyIcon size={18} />
            <code className="feed-url">{made.url}</code>
            <button type="button" className="btn btn-soft" onClick={() => void copy(made.url)}>
              <CopyIcon size={16} /> {copied === made.url ? t.toasts.linkCopied : t.common.copy}
            </button>
          </div>
          <p className="hint hint-tight">{t.people.resetLinkHint(until(made.expires))}</p>
        </div>
      )}
    </div>
  )
}

function AddPerson({ onAdded, onCancel }: { onAdded: (user: AdminUser, path: string, expires: string) => void; onCancel: () => void }) {
  const t = useT()
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [username, setUsername] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = [firstName, lastName, username].every((v) => v.trim())

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!ready || busy) return
    setBusy(true)
    setError(null)
    try {
      const { user, reset } = await api.addPerson({
        username: username.trim(),
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone: phone.trim() || undefined,
      })
      onAdded(user, reset.path, reset.expires_at)
    } catch (err) {
      setError(err instanceof ApiError ? messages().apiError(err.message) : messages().common.somethingWrong)
      setBusy(false)
    }
  }

  return (
    <form className="admin-editor stack" onSubmit={submit}>
      <div className="grid-2">
        <label className="field">
          <span className="field-label">{t.auth.firstName}</span>
          <input autoFocus maxLength={40} value={firstName} onChange={(e) => setFirstName(e.target.value)} />
        </label>
        <label className="field">
          <span className="field-label">{t.auth.lastName}</span>
          <input maxLength={40} value={lastName} onChange={(e) => setLastName(e.target.value)} />
        </label>
      </div>
      <label className="field">
        <span className="field-label">{t.auth.username}</span>
        <input autoCapitalize="none" spellCheck={false} maxLength={32} value={username} onChange={(e) => setUsername(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">
          {t.auth.phone} <span className="field-optional">{t.auth.optional}</span>
        </span>
        <input type="tel" inputMode="tel" maxLength={40} value={phone} onChange={(e) => setPhone(e.target.value)} />
      </label>
      {error && <p className="error">{error}</p>}
      <div className="row-end">
        <button type="button" className="btn btn-soft" onClick={onCancel}>
          {t.common.cancel}
        </button>
        <button type="submit" className="btn btn-primary" disabled={!ready || busy}>
          {busy ? t.common.saving : t.people.addPerson}
        </button>
      </div>
    </form>
  )
}
