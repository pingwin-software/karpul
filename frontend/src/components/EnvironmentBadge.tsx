import { useEffect } from 'react'
import { environmentLabel } from '../lib/environment'

/**
 * A "Staging" ribbon on every screen of a build that is not the real site,
 * the sign-in card included, so nobody plans a real ride on test data. It
 * also goes in front of the tab's title. Renders nothing on production.
 * Taps go through it: it never covers a control.
 */
export function EnvironmentBadge() {
  const label = environmentLabel()
  useEffect(() => {
    if (label && !document.title.startsWith(`[${label}]`)) {
      document.title = `[${label}] ${document.title}`
    }
  }, [label])
  if (!label) return null
  return (
    <div className="env-badge" role="note">
      {label}
    </div>
  )
}
