import { createFileRoute } from '@tanstack/react-router'
import { Contact, LegalPage, P, Section } from '#/components/LegalPage'
import { pageHead } from '#/lib/seo'
import { getSiteConfig } from '#/lib/site.functions'

export const Route = createFileRoute('/refunds')({
  loader: () => getSiteConfig(),
  head: ({ loaderData }) =>
    pageHead({
      title: 'Refund policy | Jobmigo',
      description:
        'When and how Jobmigo refunds a pass bought by M-Pesa or card.',
      path: '/refunds',
      publicUrl: loaderData?.publicUrl,
    }),
  component: Refunds,
})

function Refunds() {
  const { contactEmail } = Route.useLoaderData()
  return (
    <LegalPage
      title="Refund policy"
      updated="18 November 2026"
      contactEmail={contactEmail}
    >
      <P>
        A pass is a one-time payment, and nothing renews on its own, so there is
        never a surprise charge to cancel. We want you to feel the payment was
        fair. Here is when we refund.
      </P>

      <Section title="We refund in full when">
        <ul className="list-disc pl-6 text-body">
          <li>You paid and your pass did not start, and we cannot start it.</li>
          <li>
            You were charged more than once for the same pass, or by mistake.
          </li>
          <li>
            Jobmigo was not working for you for most of the time you paid for,
            because of a fault on our side.
          </li>
        </ul>
      </Section>

      <Section title="You can also ask within 48 hours">
        <P>
          If you change your mind, write to us within 48 hours of paying and
          before you have downloaded a CV or letter made with the pass or sent a
          message you wrote with Jobmigo. We will refund the payment in full.
          Once you have used the paid allowance, it cannot be given back, so we
          cannot refund after that unless one of the cases above applies.
        </P>
      </Section>

      <Section title="What we do not refund">
        <P>
          We do not refund because you did not get an interview or a job.
          Jobmigo never promised one, and employers decide. We also cannot
          refund unused days of a pass you used, or a pass that ended because
          you deleted your account.
        </P>
      </Section>

      <Section title="How to ask">
        <P>
          Write to us with the email you signed up with and the payment
          reference from your receipt (it starts with jm_). We reply within 3
          working days.
        </P>
        <Contact email={contactEmail} lead="Refund requests:" />
      </Section>

      <Section title="How you get the money back">
        <P>
          We send the refund to the way you paid: M-Pesa or the card you used,
          through Paystack. We start it as soon as we agree, and your bank or
          M-Pesa may take some days to show it. A dollar payment is refunded in
          dollars, and your bank&apos;s exchange rate may make the amount differ
          slightly in your own currency.
        </P>
      </Section>
    </LegalPage>
  )
}
