import { describe, expect, it } from 'vitest'
import { ipsAmount, ipsText, showAccount } from './ips'
import { qrPath } from './qr'

describe('ips', () => {
  it('writes the amount in dinars with a decimal comma', () => {
    expect(ipsAmount(500)).toBe('RSD500,00')
    expect(ipsAmount(1025.1)).toBe('RSD1025,10')
  })
  it('shows an account the way people write it', () => {
    expect(showAccount('840000000095584510')).toBe('840-955845-10')
    expect(showAccount('310123456789121186')).toBe('310-1234567891211-86')
    expect(showAccount('165000000000005574')).toBe('165-55-74')
  })
  it('builds the code in the NBS order, with no separator at the end', () => {
    expect(ipsText({ account: '840000000095584510', name: ' Pera  Perić ', dinars: 500 })).toBe(
      'K:PR|V:01|C:1|R:840000000095584510|N:Pera Perić|I:RSD500,00|SF:289|S:Donacija za Karpul',
    )
  })
  it('never lets a name break the tags', () => {
    expect(ipsText({ account: '840000000095584510', name: 'A|B', dinars: 200 })).toContain('|N:A B|')
  })
})

describe('qrPath', () => {
  it('draws the code as squares on a square grid', async () => {
    const { size, d } = await qrPath(ipsText({ account: '840000000095584510', name: 'Pera Perić', dinars: 500 }))
    expect(size).toBeGreaterThanOrEqual(21)
    expect((size - 17) % 4).toBe(0)
    // The three finder patterns' corners are dark.
    for (const [x, y] of [[0, 0], [size - 1, 0], [0, size - 1]]) expect(d).toContain(`M${x} ${y}h1v1h-1z`)
  })
})
