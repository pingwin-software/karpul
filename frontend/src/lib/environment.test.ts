import { describe, expect, it } from 'vitest'
import { environmentLabel } from './environment'

describe('environmentLabel', () => {
  it('says nothing on production, a local build or the dev server', () => {
    expect(environmentLabel('production')).toBeNull()
    expect(environmentLabel(' Production ')).toBeNull()
    expect(environmentLabel('')).toBeNull()
    expect(environmentLabel(undefined)).toBeNull()
  })

  it('names any other deployment', () => {
    expect(environmentLabel('staging')).toBe('Staging')
    expect(environmentLabel(' STAGING ')).toBe('Staging')
  })
})
