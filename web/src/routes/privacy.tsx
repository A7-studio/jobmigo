import { Link, createFileRoute } from '@tanstack/react-router'
import { pageHead } from '#/lib/seo'
import { getSiteConfig } from '#/lib/site.functions'

export const Route = createFileRoute('/privacy')({
  loader: () => getSiteConfig(),
  head: ({ loaderData }) =>
    pageHead({
      title: 'Privacy notice | Jobmigo',
      description:
        "How Jobmigo collects, uses, stores and deletes your CV and personal data, and the rights you have under Kenya's Data Protection Act.",
      path: '/privacy',
      publicUrl: loaderData?.publicUrl,
    }),
  component: Privacy,
})

function Privacy() {
  const { contactEmail } = Route.useLoaderData()
  return (
    <main className="mx-auto flex min-h-screen max-w-2xl flex-col gap-6 px-4 py-10">
      <Link to="/" className="font-display text-2xl font-semibold text-ink">
        job<span className="text-accent-strong">migo</span>
      </Link>
      <h1 className="text-3xl font-bold">Privacy notice</h1>
      <p className="text-body">
        This notice covers the Jobmigo waitlist, your account, what happens to a
        CV if you upload one, payments and support messages. Jobmigo is a
        product of A7Studio.
      </p>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Your account and payments</h2>
        <p className="text-body">
          When you create an account we keep your email address and, if you sign
          in with Google, your name and picture. We hold no password: you sign
          in with Google or with a code we email you. We also email you
          receipts. When you buy a pass, Paystack takes the payment. We receive
          only the result, the amount, the currency and a payment reference; we
          never see your card details or M-Pesa PIN. We keep orders so we can
          show your pass, give you a receipt and answer questions about a
          payment.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Emails to your account</h2>
        <p className="text-body">
          Besides sign-in emails and receipts, we send a welcome when you join,
          a reminder before a pass ends, a daily email when the search finds new
          jobs for you, and now and then a note such as one a week after a pass
          ends. You can switch off the daily email and the notes in Me or from
          the link in each one. We keep a record of which of these we sent, so
          none is sent twice; it is deleted with your account.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Invites and promo codes</h2>
        <p className="text-body">
          If you open Jobmigo from someone&apos;s invite link, your browser
          keeps their invite code for up to 30 days. When you make an account,
          we note who invited you. If you then buy a pass, we add days to both
          passes and email the person who invited you that someone they invited
          bought a pass (not your name or email). If you use a promo code, we
          keep it with your order to show the price you paid.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Application details</h2>
        <p className="text-body">
          If you choose to add application details (phone, city, links and
          standard answers such as notice period), we keep them with your
          account, only for filling forms for you. Every value is one you typed.
          You can change or empty them at any time, and they are deleted with
          your account.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Browser extension</h2>
        <p className="text-body">
          The Jobmigo autofill extension has one purpose: filling job
          application forms from your Jobmigo profile. It runs only on the
          application pages of Greenhouse, Lever and Ashby, and only reads the
          form on the page you opened. It does not read your other tabs, your
          browsing history or any other site, and it never submits a form for
          you.
        </p>
        <p className="text-body">
          When you connect it, the extension keeps a connection key on your
          device. When you press Fill, it gets your application details and
          confirmed facts from your account. When you ask for your CV or mark a
          job as applied, it sends us the page address so we can find the job
          you saved. We count each form filled for your allowance, and keep
          nothing else from the page.
        </p>
        <p className="text-body">
          Only when you ask for a drafted answer, we send the question, the
          saved job posting and the profile facts you confirmed to our AI
          provider, OpenRouter, which returns a draft. The draft is shown to you
          to edit; we do not keep it. You can disconnect the extension from Me
          at any time, which stops it working straight away.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Support messages</h2>
        <p className="text-body">
          If you write to support, we keep your messages and our replies with
          your account so we can help you, and we may email a reply to your
          address. Please do not put sign-in codes or card numbers in a message.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">What we collect</h2>
        <ul className="list-disc pl-6 text-body">
          <li>Your email address.</li>
          <li>
            When you agreed to hear from us and which version of the wording you
            saw.
          </li>
          <li>
            Where you came from, if the link you used carried a source tag (for
            example a campaign name). We do not store your IP address ourselves.
          </li>
        </ul>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Why</h2>
        <p className="text-body">
          To send you a confirmation email, tell you when early access opens,
          and share launch updates. We do not sell or share your email for
          advertising.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Who handles it</h2>
        <p className="text-body">
          Our email provider, Resend, sends our emails for us. They process your
          address only to deliver them. The pages load fonts from Google Fonts,
          so your browser contacts Google when you visit, and Google can see
          your IP address. If you turn on Google Jobs in your job search, we
          send SerpApi, which searches Google for us, your target job titles (a
          track&apos;s name if it has none) and your preferred location, or
          Kenya if you gave none. We keep the titles we search for company
          boards without your name. Once nobody&apos;s search uses a title, we
          delete it within 30 days.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Errors and usage counts</h2>
        <p className="text-body">
          When something breaks, we send the kind of error and where in our code
          it happened to Sentry, so we can fix it. We remove error messages,
          what you typed, page details and anything that names you before it is
          sent.
        </p>
        <p className="text-body">
          To see which parts of Jobmigo help people, we send PostHog a short
          note when you do certain things, such as making an account, checking
          your fit for a job or buying a pass. Each note holds the kind of
          action, the time, your account number (not your name or email) and,
          for a purchase, the pass and amount. We do not use tracking cookies or
          follow you across pages or other sites.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">People to contact</h2>
        <p className="text-body">
          When you ask for people to contact at a company, we send only the
          company&apos;s name to Hunter, a contact-lookup service. It returns
          work email addresses it found publicly. We keep the ones you ask for
          with your job, show where each came from, and delete them with your
          job or your account. We never send a message for you.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Your CV</h2>
        <p className="text-body">
          If you upload a CV (PDF or DOCX), we keep the file in private storage
          and keep the text we read from it, both tied to your account. Only you
          can open or delete them. Deleting a CV also deletes any profile draft
          made from it.
        </p>
        <p className="text-body">
          When you add a CV, we read it for you: we send its text (not the file)
          to an AI provider, OpenRouter or Groq, which returns the draft of your
          profile. If you have no CV and tell us about your work instead, we do
          the same with what you wrote. We do not send it for any other reason
          at that point. Our usage records keep counts and costs only, never the
          text. OpenRouter passes the request to the company that runs the AI
          model. How these companies handle what they receive is covered by
          their own privacy policies.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">How long we keep it</h2>
        <p className="text-body">
          Until you unsubscribe. After that we keep a small record (your email
          address, the dates you agreed and unsubscribed, and any source tag) so
          we can make sure we never email you again. Every email has an
          unsubscribe link.
        </p>
      </section>

      <section className="flex flex-col gap-2">
        <h2 className="text-xl font-semibold">Your choices</h2>
        <p className="text-body">
          You can unsubscribe at any time from the link in any email.{' '}
          {contactEmail ? (
            <>
              To ask for your data to be deleted completely, write to{' '}
              <a
                href={`mailto:${contactEmail}`}
                className="font-bold text-accent-strong underline"
              >
                {contactEmail}
              </a>
              .
            </>
          ) : (
            'To ask for your data to be deleted completely, reply to any of our emails.'
          )}
        </p>
      </section>

      <Link
        to="/"
        className="inline-flex min-h-11 items-center self-start font-bold text-accent-strong underline"
      >
        Back to Jobmigo
      </Link>
    </main>
  )
}
