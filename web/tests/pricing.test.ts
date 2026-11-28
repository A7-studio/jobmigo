import { describe, expect, it } from 'vitest'
import {
  PRODUCTS,
  amountMinor,
  channelsFor,
  currencyForCountry,
  currencyForZone,
  currencyOf,
  isSmaller,
  money,
  productById,
  productsIn,
} from '#/lib/pricing'

describe('pricing by currency', () => {
  it('sells three 30-day passes in shillings and three in dollars', () => {
    expect(productsIn('KES').map((p) => [p.label, p.price, p.days])).toEqual([
      ['Starter', 149, 30],
      ['Plus', 349, 30],
      ['Pro', 699, 30],
    ])
    expect(productsIn('USD').map((p) => [p.price, p.days])).toEqual([
      [5, 7],
      [12, 30],
      [29, 90],
    ])
    expect(new Set(PRODUCTS.map((p) => p.id)).size).toBe(PRODUCTS.length)
  })

  it('asks Paystack for the smallest unit', () => {
    expect(amountMinor(productById('kepro')!)).toBe(69900)
    expect(amountMinor(productById('pro30')!)).toBe(1200)
  })

  it('knows which passes are smaller than the one held', () => {
    const [starter, plus, pro] = productsIn('KES')
    expect(isSmaller(starter, 'free')).toBe(false)
    expect(isSmaller(starter, 'starter')).toBe(false)
    expect(isSmaller(starter, 'plus')).toBe(true)
    expect(isSmaller(plus, 'week')).toBe(true)
    expect(isSmaller(pro, 'week')).toBe(false)
    expect(isSmaller(pro, 'pro')).toBe(true)
  })

  it('writes an amount in the currency it was paid in', () => {
    expect(money(699, 'KES')).toBe('KES 699')
    expect(money(1699, 'KES')).toBe('KES 1,699')
    expect(money(12, 'USD')).toBe('$12')
    // An unknown stored currency reads as shillings rather than breaking a screen.
    expect(money(5, 'XXX')).toBe('KES 5')
  })

  it('takes shillings by mobile money only and dollars by card', () => {
    expect(channelsFor('KES')).toEqual(['mobile_money'])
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
