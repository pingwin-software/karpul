import { describe, expect, it } from 'vitest'
import { aRide } from '../test/render'
import { rideLink, sameRide } from './share'

describe('a ride link', () => {
  const ride = aRide({ id: 78, share_key: 'abc123wxyz' })

  it('carries the key of the ride it was copied from', () => {
    expect(rideLink(ride, 'https://karpul.test')).toBe('https://karpul.test/ride/78?k=abc123wxyz')
  })

  it('still opens the ride after its words changed', () => {
    expect(sameRide({ ...ride, share_key: 'abc1230000' }, 'abc123wxyz')).toBe(true)
  })

  it('does not open whichever ride got the id next', () => {
    expect(sameRide({ ...ride, share_key: 'fff999wxyz' }, 'abc123wxyz')).toBe(false)
  })

  it('opens from a bare address, as a notification sends', () => {
    expect(sameRide(ride, null)).toBe(true)
  })
})
