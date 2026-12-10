import { useEffect, useState, type FormEvent } from 'react'
import { api, ApiError, type Site } from '../lib/api'
import type { Session } from '../lib/auth'
import { messages, useT } from '../lib/i18n'
import { LanguageSwitch } from './LanguageSwitch'
import { Logo } from './Logo'

/**
 * `www.karpul.dev`: the finder. Every firm has its own address
 * (`<firm>.karpul.dev`), so www has no board of its own. It does three things:
 *
 * - A browser still signed in here (from before firms had addresses) is moved
 *   to its firm with a one-time code (`api.handover`), keeping the page it was
 *   on, so nobody meets the door again.
 * - An old link (`/ride/12`, `/reset/...`, `/bus#...`) goes on to the first
 *   firm's address, where those links were made.
 * - Anyone else is asked which firm, and sent there. The server answers an
 *   exact name only, so the finder never lists who uses Karpul.
 */
export function FinderGate({ site, session }: { site: Site; session: Session | null }) {
  const path = window.location.pathname + window.location.search
  const moving = !!session || (window.location.pathname !== '/' && !!site.firm_url)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!moving) return
    if (!session) {
      window.location.replace(site.firm_url + path + window.location.hash)
      return
    }
    api
      .handover()
      .then(({ url }) => {
        const [base, code] = url.split('#')
        const next = path === '/' ? '' : `?next=${encodeURIComponent(path)}`
        window.location.replace(`${base}${next}#${code}`)
      })
      // A dead session was dropped by the API client and this renders again
      // without one; anything else lands on the finder.
      .catch(() => setFailed(true))
  }, [moving, session, site.firm_url, path])

  if (moving && !failed) return <Opening />
  return <Finder />
}

function Opening() {
  const t = useT()
  return (
    <div className="auth">
      <div className="auth-card card">
        <h1 className="auth-title">
          <Logo /> Karpul
        </h1>
        <p className="auth-tagline" role="status">
          {t.site.opening}
        </p>
      </div>
    </div>
  )
}

function Finder() {
  const t = useT()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!name.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      const { url } = await api.findFirm(name.trim())
      window.location.assign(url)
    } catch (err) {
      const m = messages()
      setError(err instanceof ApiError ? m.apiError(err.message) : m.common.somethingWrong)
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <div className="auth-card card">
        <h1 className="auth-title">
          <Logo /> Karpul
        </h1>
        <p className="auth-tagline">{t.site.findTitle}</p>
        <form className="auth-form" onSubmit={submit}>
          <div className="stack">
            <label className="field">
              <span className="field-label">{t.site.firm}</span>
              <input
                autoFocus
                autoCapitalize="none"
                spellCheck={false}
                maxLength={80}
                placeholder={t.site.firmPlaceholder}
                value={name}
                onChange={(e) => {
                  setName(e.target.value)
                  setError(null)
                }}
              />
            </label>
            {error && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn-primary btn-block" disabled={!name.trim() || busy}>
              {t.site.open}
            </button>
          </div>
        </form>
        <LanguageSwitch />
      </div>
    </div>
  )
}
