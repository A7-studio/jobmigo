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
      'Starter',
      'Plus',
      'KES 149',
      'KES 349',
      'KES 699',
      'Recommended',
      '2 fit checks a month',
      'Pay by M-Pesa or other mobile money',
      'Nothing renews on its own',
    ]) {
      expect(html).toContain(text)
    }
    expect(html).not.toContain('KES 249')
    const dollars = renderToStaticMarkup(
      <PassPrices currency="USD" onCurrency={() => {}} action={() => null} />,
    )
    for (const text of ['$5', '$12', '$29', 'Most popular', 'Pay by card']) {
      expect(dollars).toContain(text)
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
