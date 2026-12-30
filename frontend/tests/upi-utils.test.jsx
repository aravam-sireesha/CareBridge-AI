import { describe, expect, it } from 'vitest'
import { buildUpiUri, isValidUpiId } from '../src/lib/upi.js'

describe('UPI helpers', () => {
  it('validates UPI ID format strictly', () => {
    expect(isValidUpiId('hope.home@sbi')).toBe(true)
    expect(isValidUpiId('trust-01@okaxis')).toBe(true)
    expect(isValidUpiId('not-a-vpa')).toBe(false)
    expect(isValidUpiId('bad..id@bank')).toBe(false)
    expect(isValidUpiId('has space@bank')).toBe(false)
    expect(isValidUpiId('a@b')).toBe(false)
  })

  it('encodes valid UPI payment URIs with exact amount, INR, purpose, and reference', () => {
    const uri = buildUpiUri({
      upiId: 'hope.home@sbi',
      organizationName: 'Hope Home Foundation',
      amountRupees: 250.5,
      reference: 'cb_12345',
      purpose: 'Books & Meals'
    })
    expect(uri.startsWith('upi://pay?')).toBe(true)
    expect(uri).toContain('pa=hope.home%40sbi')
    expect(uri).toContain('pn=Hope%20Home%20Foundation')
    expect(uri).toContain('am=250.50')
    expect(uri).toContain('cu=INR')
    expect(uri).toContain('tr=cb_12345')
    expect(uri).toContain('Books%20%26%20Meals')
  })

  it('returns empty string for invalid UPI IDs', () => {
    expect(buildUpiUri({ upiId: 'invalid', organizationName: 'Org', amountRupees: 100 })).toBe('')
  })
})
