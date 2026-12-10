import { describe, expect, it } from 'vitest'
import type { Site } from './api'
import { canSignUp } from './site'

const site = (signup: Site['signup']): Site => ({ kind: 'firm', slug: 'acme', name: 'Acme', signup, firm_url: 'https://acme.karpul.dev' })

describe('canSignUp', () => {
  it('lets anyone in while sign-up is open, and before the site is known', () => {
    expect(canSignUp(site('open'), null)).toBe(true)
    expect(canSignUp(null, null)).toBe(true)
  })
  it('needs the join link while sign-up is by link', () => {
    expect(canSignUp(site('link'), null)).toBe(false)
    expect(canSignUp(site('link'), 'abc')).toBe(true)
  })
  it('lets nobody in while sign-up is closed, link or not', () => {
    expect(canSignUp(site('closed'), 'abc')).toBe(false)
  })
})
