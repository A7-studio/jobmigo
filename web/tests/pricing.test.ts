import { describe, expect, it } from 'vitest'
import {
  PRODUCTS,
  amountMinor,
  channelsFor,
  currencyForCountry,
  currencyForZone,
  currencyOf,
  money,
  priceOf,
} from '#/lib/pricing'

describe('pricing by currency', () => {
  it('has a price in both currencies for every pass', () => {
    for (const p of PRODUCTS) {
      expect(p.kes).toBeGreaterThan(0)
      expect(p.usd).toBeGreaterThan(0)
    }
    const [week, mid, long] = PRODUCTS
    expect([week.usd, mid.usd, long.usd]).toEqual([5, 12, 29])
  })

  it('asks Paystack for cents of the chosen currency', () => {
    const mid = PRODUCTS[1]
    expect(amountMinor(mid)).toBe(69900)
    expect(amountMinor(mid, 'KES')).toBe(69900)
    expect(amountMinor(mid, 'USD')).toBe(1200)
    expect(priceOf(mid, 'USD')).toBe(12)
  })

  it('writes an amount in the currency it was paid in', () => {
    expect(money(699, 'KES')).toBe('KES 699')
    expect(money(1699, 'KES')).toBe('KES 1,699')
    expect(money(12, 'USD')).toBe('$12')
    // An unknown stored currency reads as shillings rather than breaking a screen.
    expect(money(5, 'XXX')).toBe('KES 5')
  })

  it('offers M-Pesa only in shillings', () => {
    expect(channelsFor('KES')).toEqual(['mobile_money', 'card'])
    expect(channelsFor('USD')).toEqual(['card'])
  })

  it('shows shillings in Kenya or when unsure, dollars elsewhere', () => {
    expect(currencyForCountry('KE')).toBe('KES')
    expect(currencyForCountry(' ke ')).toBe('KES')
    expect(currencyForCountry(null)).toBe('KES')
    expect(currencyForCountry('US')).toBe('USD')
    expect(currencyForCountry('NG')).toBe('USD')
    expect(currencyForZone('Africa/Nairobi')).toBe('KES')
    expect(currencyForZone(undefined)).toBe('KES')
    expect(currencyForZone('Europe/London')).toBe('USD')
  })

  it('accepts only the currencies we sell in', () => {
    expect(currencyOf('USD')).toBe('USD')
    expect(currencyOf('usd')).toBeUndefined()
    expect(currencyOf('EUR')).toBeUndefined()
    expect(currencyOf(undefined)).toBeUndefined()
  })
})
