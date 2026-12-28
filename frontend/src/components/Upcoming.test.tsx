import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { aRide, quietFetch, render } from '../test/render'
import { Upcoming } from './Upcoming'

const me = { id: 1, name: 'Ana Petrović' }
let sought: string[] = []

beforeEach(() => {
  quietFetch()
  sought = []
  Element.prototype.scrollIntoView = function (this: HTMLElement) {
    sought.push(this.dataset.day ?? '')
  }
})
afterEach(() => vi.restoreAllMocks())

function list(seekDay: string, onSought: () => void) {
  const rides = ['2030-03-04', '2030-03-06', '2030-03-08'].map((ride_date, i) => aRide({ id: i + 1, ride_date }))
  const nothing = () => {}
  render(
    <Upcoming rides={rides} requests={[]} busy={false} onOffer={nothing} onWithdraw={nothing} onHere={nothing} openId={null} onOpen={nothing} seekDay={seekDay} onSought={onSought} />,
    { me },
  )
}

it('scrolls to the day asked for, once', () => {
  const done = vi.fn()
  list('2030-03-06', done)
  expect(sought).toEqual(['2030-03-06'])
  expect(done).toHaveBeenCalledTimes(1)
})

it('goes to the next day with a ride when that one has none', () => {
  list('2030-03-05', () => {})
  expect(sought).toEqual(['2030-03-06'])
})
