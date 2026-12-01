import { describe, expect, it, vi } from 'vitest'
import { crewDiscs, glide, rowRoom, WAY_MAX, WAY_MIN } from './hover'

describe('crewDiscs', () => {
  it('draws everyone and every free seat while they fit', () => {
    expect(crewDiscs(['Ana', 'Marko'], 2)).toEqual({ faces: ['Ana', 'Marko'], more: 0, rings: 2, ringCount: 0 })
    expect(crewDiscs([], 3)).toEqual({ faces: [], more: 0, rings: 3, ringCount: 0 })
    expect(crewDiscs(['Ana', 'Marko', 'Jelena', 'Stefan'], 0)).toEqual({ faces: ['Ana', 'Marko', 'Jelena', 'Stefan'], more: 0, rings: 0, ringCount: 0 })
  })

  it('counts the free seats in one ring when they do not fit', () => {
    expect(crewDiscs(['Ana', 'Marko'], 3)).toEqual({ faces: ['Ana', 'Marko'], more: 0, rings: 0, ringCount: 3 })
    expect(crewDiscs([], 6)).toEqual({ faces: [], more: 0, rings: 0, ringCount: 6 })
  })

  it('counts the people it has no disc for, and still shows a free seat', () => {
    const crew = crewDiscs(['A', 'B', 'C', 'D', 'E'], 1)
    expect(crew).toEqual({ faces: ['A', 'B'], more: 3, rings: 1, ringCount: 0 })
    expect(crewDiscs(['A', 'B', 'C', 'D', 'E', 'F'], 0)).toEqual({ faces: ['A', 'B', 'C'], more: 3, rings: 0, ringCount: 0 })
  })

  it('never draws more discs than the slot holds, nor loses a seat', () => {
    for (let people = 0; people <= 8; people++) {
      for (let free = 0; free <= 8; free++) {
        const names = Array.from({ length: people }, (_, i) => `P${i}`)
        const c = crewDiscs(names, free)
        expect(c.faces.length + (c.more ? 1 : 0) + c.rings + (c.ringCount ? 1 : 0)).toBeLessThanOrEqual(4)
        expect(c.faces.length + c.more).toBe(people)
        expect(c.rings + c.ringCount).toBe(free)
      }
    }
  })
})

describe('rowRoom', () => {
  const row = { textRight: 300, toRight: 150, sameLine: true, inkRight: 150, crewLeft: 290 }

  it('stretches the route as far as it may when the row is roomy', () => {
    expect(rowRoom(row)).toEqual({ way: WAY_MAX, peek: true })
  })

  it('gives the route what the faces leave, and nothing under the least a car needs', () => {
    expect(rowRoom({ ...row, crewLeft: 180 })).toEqual({ way: 26, peek: true })
    expect(rowRoom({ ...row, crewLeft: 150 + 4 + WAY_MIN - 1 })).toEqual({ way: 0, peek: true })
  })

  it('keeps the faces away when the text runs under them, and the route then has the column', () => {
    expect(rowRoom({ ...row, inkRight: 288 })).toEqual({ way: WAY_MAX, peek: false })
    expect(rowRoom({ ...row, textRight: 160, inkRight: 160, crewLeft: 158 })).toEqual({ way: 0, peek: false })
  })

  it('leaves a wrapped route and a named ride as they are', () => {
    expect(rowRoom({ ...row, sameLine: false })).toEqual({ way: 0, peek: true })
    expect(rowRoom({ ...row, toRight: null })).toEqual({ way: 0, peek: true })
    expect(rowRoom({ ...row, crewLeft: null })).toEqual({ way: WAY_MAX, peek: false })
  })
})

describe('glide', () => {
  const over = (el: Element, pointerType: string) => el.dispatchEvent(Object.assign(new Event('pointerover', { bubbles: true }), { pointerType }))

  function list() {
    const ul = document.createElement('ul')
    ul.innerHTML = '<li><button class="row"><span>one</span></button></li><li><button class="row">two</button></li><li class="mark"></li>'
    document.body.append(ul)
    const [one, two] = ul.querySelectorAll<HTMLElement>('.row')
    return { ul, one, two, mark: ul.querySelector<HTMLElement>('.mark')! }
  }

  it('marks the row under the mouse, one at a time, and measures it first', () => {
    const { ul, one, two, mark } = list()
    const seen: boolean[] = []
    const stop = glide(ul, '.row', '.mark', (row) => seen.push(row.hasAttribute('data-hot')))
    over(one.querySelector('span')!, 'mouse')
    expect(one.hasAttribute('data-hot')).toBe(true)
    expect(mark.hasAttribute('data-on')).toBe(true)
    over(two, 'mouse')
    expect(one.hasAttribute('data-hot')).toBe(false)
    expect(two.hasAttribute('data-hot')).toBe(true)
    expect(seen).toEqual([false, false])
    ul.dispatchEvent(new Event('pointerleave'))
    expect(two.hasAttribute('data-hot')).toBe(false)
    expect(mark.hasAttribute('data-on')).toBe(false)
    stop()
    over(one, 'mouse')
    expect(one.hasAttribute('data-hot')).toBe(false)
    ul.remove()
  })

  it('is not for fingers', () => {
    const { ul, one } = list()
    const onRow = vi.fn()
    const stop = glide(ul, '.row', '.mark', onRow)
    over(one, 'touch')
    expect(one.hasAttribute('data-hot')).toBe(false)
    expect(onRow).not.toHaveBeenCalled()
    stop()
    ul.remove()
  })
})
