import { createFileRoute } from '@tanstack/react-router'
import { Contact, LegalPage, P, Section } from '#/components/LegalPage'
import { pageHead } from '#/lib/seo'
import { getSiteConfig } from '#/lib/site.functions'

export const Route = createFileRoute('/terms')({
  loader: () => getSiteConfig(),
  head: ({ loaderData }) =>
    pageHead({
      title: 'Terms of use | Jobmigo',
      description:
        'The terms for using Jobmigo: what the service does and does not do, your account, passes and payments, and acceptable use.',
      path: '/terms',
      publicUrl: loaderData?.publicUrl,
    }),
  component: Terms,
})

function Terms() {
  const { contactEmail } = Route.useLoaderData()
  return (
    <LegalPage
      title="Terms of use"
      updated="18 November 2026"
      contactEmail={contactEmail}
    >
      <P>
        These terms are the agreement between you and A7Studio, which runs
        Jobmigo from Kenya. By creating an account or buying a pass you agree to
        them. If you do not agree, please do not use Jobmigo.
      </P>

      <Section title="What Jobmigo does">
        <P>
          Jobmigo finds job postings from public sources, shows how well they
          seem to fit your CV and wishes, and helps you write a CV, cover letter
          and short messages from facts you confirmed. It does not apply for
          jobs, send messages or contact anyone for you. You read everything and
          send it yourself.
        </P>
      </Section>

      <Section title="No promise of a job">
        <P>
          Jobmigo does not guarantee interviews, offers or any result. Employers
          make hiring decisions. Fit scores and summaries are guidance, not a
          promise, and the AI can make mistakes. You are responsible for
          checking every CV, letter and message before you use it, and for the
          truth of what you send an employer.
        </P>
      </Section>

      <Section title="Your account">
        <P>
          Give a real email address and keep your sign-in codes to yourself. You
          are responsible for what happens under your account. You can use
          Jobmigo without an account to try it, but a guest session is temporary
          and a pass needs an account.
        </P>
      </Section>

      <Section title="Passes and payment">
        <P>
          A pass gives you a bigger allowance and downloads for the 7, 30 or 90
          days it names, from the moment your payment is confirmed. One pass
          runs at a time: buying the same one adds its days, a bigger one starts
          at once with your unused days turned into days of it by price (never
          more days than you had). A pass starts with an allowance, and a new
          one starts after each 30 days it runs. A smaller one can be bought
          after yours ends. A pass does not renew on its own and we never charge
          you again without you buying again. Prices are shown on the pricing
          page, in Kenya shillings (paid by mobile money) or US dollars (paid by
          card), and include taxes. Paystack processes the payment; we never see
          your card details or M-Pesa PIN. We may change prices for future
          passes, never for one you already bought. Refunds are covered in the
          refund policy.
        </P>
      </Section>

      <Section title="Your content">
        <P>
          Your CV, profile and everything you write stay yours. You give us
          permission to store and process them only to run Jobmigo for you,
          including sending the text to our AI provider when you ask for a task.
          You can export or delete your data from your settings at any time.
        </P>
      </Section>

      <Section title="Job postings and other people's sites">
        <P>
          Postings come from public feeds and company job boards. We link to the
          original posting, where you apply. We do not own or control those
          postings and cannot promise that a job is real, open or accurate. Be
          careful with any job that asks you for money or sensitive documents.
        </P>
      </Section>

      <Section title="Using Jobmigo fairly">
        <P>
          Do not misuse the service. That means no attempts to break it or get
          into other people&apos;s accounts, no scraping or bulk copying of what
          it shows, no resale of access, no fake or misleading CVs written to
          deceive an employer about who you are, and nothing unlawful. Support
          and the people at Jobmigo are treated with courtesy, and we may
          suspend an account that breaks these rules.
        </P>
      </Section>

      <Section title="Availability">
        <P>
          We work to keep Jobmigo running but cannot promise it will always be
          available or error-free. Features, sources and allowances can change.
          If we end the service, we will tell you and let you export your data.
        </P>
      </Section>

      <Section title="Limits on our responsibility">
        <P>
          Jobmigo is provided as it is. To the extent the law allows, A7Studio
          is not responsible for lost opportunities, decisions an employer makes
          or losses that follow from relying on the service, and our total
          responsibility to you for any claim is limited to the amount you paid
          us in the 12 months before it. Nothing here removes rights that the
          law of Kenya gives you and that cannot be removed.
        </P>
      </Section>

      <Section title="Ending your account">
        <P>
          You can delete your account from settings whenever you like, which
          also deletes your data. Deleting it ends any pass you still have, and
          we cannot refund unused time except as the refund policy says.
        </P>
      </Section>

      <Section title="Changes and the law">
        <P>
          We may update these terms. We will change the date above and, for a
          material change, tell you by email or in the app. Using Jobmigo after
          that means you accept the update. These terms follow the laws of
          Kenya, and its courts decide any dispute we cannot settle together.
        </P>
      </Section>

      <Contact
        email={contactEmail}
        lead="Questions about these terms? Write to"
      />
    </LegalPage>
  )
}
