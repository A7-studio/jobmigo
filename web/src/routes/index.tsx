import { createFileRoute } from '@tanstack/react-router'
import { Footer } from '#/components/home/Footer'
import { Honest } from '#/components/home/Honest'
import { Hero } from '#/components/home/Hero'
import { HowItWorks } from '#/components/home/HowItWorks'
import { Nav } from '#/components/home/Nav'
import { Discover, Evaluate, Prepare } from '#/components/home/Sections'
import { FinalCall, Pricing } from '#/components/home/Start'
import { homeJsonLd, pageHead } from '#/lib/seo'
import { getSiteConfig } from '#/lib/site.functions'

const TITLE = 'Jobmigo: find jobs you fit and apply with a CV for each one'
const DESCRIPTION =
  'Jobmigo finds jobs that match your experience in Kenya, across Africa and remote, shows honestly how well you fit, and writes a CV and cover letter for each one from facts you confirmed. Free to try, no account needed. It does not guarantee interviews or jobs.'

export const Route = createFileRoute('/')({
  loader: () => getSiteConfig(),
  head: ({ loaderData }) => {
    const publicUrl = loaderData?.publicUrl
    const head = pageHead({
      title: TITLE,
      description: DESCRIPTION,
      path: '/',
      publicUrl,
    })
    return {
      ...head,
      scripts: [
        { type: 'application/ld+json', children: homeJsonLd(publicUrl) },
      ],
    }
  },
  component: Home,
})

function Home() {
  const { contactEmail } = Route.useLoaderData()
  return (
    <div id="top" className="mx-auto max-w-[1200px] px-4 sm:px-6">
      <Nav />
      <main>
        <Hero />
        <HowItWorks />
        <Discover />
        <Evaluate />
        <Prepare />
        <Pricing />
        <Honest />
        <FinalCall />
      </main>
      <Footer contactEmail={contactEmail} />
    </div>
  )
}
