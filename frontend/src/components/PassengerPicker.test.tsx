import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Person } from '../lib/people'
import { aRide, render } from '../test/render'
import { PassengerPicker } from './PassengerPicker'

const PEOPLE: Person[] = [
  { id: 2, display_name: 'Marko Jovanović' },
  { id: 3, display_name: 'Jovana Marić' },
]

/** The server's search, with every address it was asked for. */
function search() {
  const asked: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      asked.push(decodeURIComponent(String(url)))
      return new Response(JSON.stringify(PEOPLE), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }),
  )
  return asked
}

function type(input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    set.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const key = (input: HTMLInputElement, k: string) => act(() => void input.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })))
const rest = () => act(() => vi.advanceTimersByTimeAsync(250))

describe('PassengerPicker', () => {
  beforeEach(() => void vi.useFakeTimers())
  afterEach(() => void vi.useRealTimers())

  const me = { id: 1, name: 'Ana Petrović' } as never

  function open(onPick = vi.fn(), onCancel = vi.fn()) {
    const asked = search()
    const { host } = render(<PassengerPicker ride={aRide()} busy={false} onPick={onPick} onCancel={onCancel} />, { me })
    const input = host.querySelector('input')!
    const options = () => Array.from(host.querySelectorAll('[role=option]')) as HTMLElement[]
    return { asked, host, input, options, onPick, onCancel }
  }

  it('asks the server for nobody until two letters are typed, and then once the typing rests', async () => {
    const { asked, host, input, options } = open()
    await rest()
    expect(asked).toEqual([])
    expect(host.textContent).toContain('Type at least 2 letters')

    type(input, 'j')
    await rest()
    expect(asked).toEqual([])

    type(input, 'jo')
    type(input, 'jov')
    expect(asked).toEqual([])
    await rest()
    expect(asked).toEqual(['/api/people?q=jov'])
    expect(options().map((o) => o.getAttribute('aria-label'))).toEqual(['Marko Jovanović', 'Jovana Marić'])
    expect(Array.from(host.querySelectorAll('mark')).map((m) => m.textContent)).toEqual(['Jov', 'Jov'])

    // A query already answered is not asked for again.
    type(input, 'jo')
    await rest()
    type(input, 'jov')
    await rest()
    expect(asked).toEqual(['/api/people?q=jov', '/api/people?q=jo'])
  })

  it('moves with the arrows, takes the lit name on Enter, and Escape empties before it closes', async () => {
    const { input, options, onPick, onCancel } = open()
    type(input, 'jov')
    await rest()
    expect(options()[0].getAttribute('aria-selected')).toBe('true')
    key(input, 'ArrowDown')
    expect(options()[1].getAttribute('aria-selected')).toBe('true')
    expect(input.getAttribute('aria-activedescendant')).toBe(options()[1].id)
    key(input, 'Enter')
    expect(onPick).toHaveBeenCalledWith(PEOPLE[1])

    key(input, 'Escape')
    expect(input.value).toBe('')
    expect(onCancel).not.toHaveBeenCalled()
    key(input, 'Escape')
    expect(onCancel).toHaveBeenCalled()
  })
})
