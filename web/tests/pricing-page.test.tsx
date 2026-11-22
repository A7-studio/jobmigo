import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FAQ, FaqList } from '#/components/Faq'
import { PassPrices } from '#/components/PassPrices'

describe('pricing page content', () => {
  it('shows the free plan and every pass in shillings first', () => {
    // The card buttons are router links; the text is what this checks.
    const html = renderToStaticMarkup(<PassPrices action={() => null} />)
    for (const text of [
      'Free',
      '7 days',
      '30 days',
      '90 days',
      'KES 249',
      'KES 699',
      'KES 1,699',
      'Most popular',
      'Pay by M-Pesa or card',
      'Nothing renews on its own',
    ]) {
      expect(html).toContain(text)
    }
    expect(html).not.toContain('undefined')
    expect(html).not.toContain('NaN')
  })

  it('does not promise what the product does not do', () => {
    const all = FAQ.map((f) => `${f.q} ${f.a}`)
      .join(' ')
      .toLowerCase()
    expect(all).toContain('nothing is ever sent for you')
    expect(all).toContain('do you guarantee')
    expect(all).not.toContain('auto-apply')
    expect(all).not.toContain('guaranteed')
  })

  it('renders every question as an openable block', () => {
    const html = renderToStaticMarkup(<FaqList />)
    expect(html.match(/<details/g)).toHaveLength(FAQ.length)
    for (const item of FAQ) expect(html).toContain(item.q)
  })
})
