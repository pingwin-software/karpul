import { describe, expect, it } from 'vitest'
import { safeNext } from './handover'

describe('safeNext', () => {
  it('keeps a path on this site', () => {
    expect(safeNext('/ride/12')).toBe('/ride/12')
    expect(safeNext('/reset/abc?x=1')).toBe('/reset/abc?x=1')
  })
  it('never leaves the site', () => {
    expect(safeNext('//evil.example/x')).toBe('/')
    expect(safeNext('/\\evil.example/x')).toBe('/')
    expect(safeNext('https://evil.example')).toBe('/')
    expect(safeNext(null)).toBe('/')
    expect(safeNext('')).toBe('/')
  })
})
