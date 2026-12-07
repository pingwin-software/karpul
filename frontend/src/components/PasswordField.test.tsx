import { act, useState } from 'react'
import { describe, expect, it } from 'vitest'
import { render } from '../test/render'
import { PasswordField } from './PasswordField'

const me = { id: 1, name: 'Ana Test', admin: false }

function Held() {
  const [value, setValue] = useState('tajna-lozinka')
  return <PasswordField label="Password" autoComplete="new-password" value={value} onChange={setValue} />
}

describe('PasswordField', () => {
  it('hides what is typed until the eye is tapped, and hides it again', () => {
    const { host, button } = render(<Held />, { me })
    const input = host.querySelector('input')!
    expect(input.type).toBe('password')
    expect(input.value).toBe('tajna-lozinka')

    const eye = button('Show password')!
    expect(eye.getAttribute('aria-pressed')).toBe('false')
    act(() => eye.click())
    expect(input.type).toBe('text')
    expect(input.value).toBe('tajna-lozinka')
    expect(eye.getAttribute('aria-label')).toBe('Hide password')
    expect(eye.getAttribute('aria-pressed')).toBe('true')

    act(() => eye.click())
    expect(input.type).toBe('password')
  })

  it('names the input by its label alone, and never submits a form', () => {
    const { host } = render(<Held />, { me })
    const input = host.querySelector('input')!
    expect(host.querySelector(`label[for="${input.id}"]`)!.textContent).toBe('Password')
    expect(host.querySelector('button')!.getAttribute('type')).toBe('button')
  })
})
