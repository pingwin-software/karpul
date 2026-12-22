import type { InputHTMLAttributes } from 'react'
import { useRef } from 'react'
import { useT } from '../lib/i18n'
import { SearchIcon, XIcon } from './icons'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string
  onChange: (value: string) => void
  /** The field's name for a screen reader, and its placeholder unless one is given. */
  label: string
  /** The server is being asked: the glass turns into a ring that spins, in the same spot. */
  loading?: boolean
  /** The class of the box around the input, for where the field sits. */
  className?: string
}

/**
 * Every search box in the app: a capsule with the glass at its head and, once
 * something is typed, a round button at its end that empties it and leaves
 * the focus (and a phone's keyboard) where it was. Escape empties it too,
 * before it reaches the sheet around it. No browser autocomplete, correction
 * or capital letters get in the way, and a phone's Enter key says *Search*.
 * Styles: `.sfield` in styles/controls.css.
 */
export function SearchField({ value, onChange, label, loading = false, className = '', onKeyDown, ...rest }: Props) {
  const t = useT()
  const own = useRef<HTMLInputElement>(null)
  return (
    <div className={`sfield${loading ? ' is-loading' : ''}${className ? ` ${className}` : ''}`}>
      <span className="sfield-glyph" aria-hidden="true">
        <SearchIcon size={17} />
        <span className="sfield-spin" />
      </span>
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="none"
        spellCheck={false}
        enterKeyHint="search"
        {...rest}
        ref={own}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          onKeyDown?.(e)
          if (e.defaultPrevented || e.key !== 'Escape' || !value) return
          e.preventDefault()
          e.stopPropagation()
          onChange('')
        }}
      />
      {value !== '' && (
        <button
          type="button"
          className="sfield-clear"
          aria-label={t.common.clear}
          // The box keeps the focus through the tap.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            onChange('')
            own.current?.focus()
          }}
        >
          <XIcon size={12} />
        </button>
      )}
    </div>
  )
}
