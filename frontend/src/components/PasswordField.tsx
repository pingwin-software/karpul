import { useId, useState, type ReactNode } from 'react'
import { useT } from '../lib/i18n'
import { EyeIcon, EyeOffIcon } from './icons'

interface Props {
  label: ReactNode
  value: string
  onChange: (value: string) => void
  autoComplete: 'current-password' | 'new-password'
  autoFocus?: boolean
}

/**
 * A password with an eye at its end. Typed blind, a slip of the thumb on a
 * phone is a password nobody knows, so the eye shows what was typed (a new
 * password is also asked for twice, in AuthGate). It starts hidden every time
 * the field is mounted.
 *
 * The label is tied to the input by id rather than wrapped round it, so the
 * eye's own name stays out of the field's.
 */
export function PasswordField({ label, value, onChange, autoComplete, autoFocus }: Props) {
  const t = useT()
  const id = useId()
  const [shown, setShown] = useState(false)
  return (
    <div className="field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <span className="password-box">
        <input
          id={id}
          type={shown ? 'text' : 'password'}
          autoFocus={autoFocus}
          autoComplete={autoComplete}
          // Shown, it is an ordinary text box: keep the keyboard from "fixing" it.
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={200}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        <button
          type="button"
          className="password-eye"
          aria-label={shown ? t.auth.hidePassword : t.auth.showPassword}
          aria-pressed={shown}
          // The tap must not take the focus, or a phone folds its keyboard away.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setShown((s) => !s)}
        >
          {shown ? <EyeOffIcon size={20} /> : <EyeIcon size={20} />}
        </button>
      </span>
    </div>
  )
}
