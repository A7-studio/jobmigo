import { createFileRoute } from '@tanstack/react-router'
import { Footer } from '#/components/home/Footer'
import { Hero } from '#/components/home/Hero'
import { Nav } from '#/components/home/Nav'
import { OpenNow } from '#/components/home/OpenNow'
import { Prices } from '#/components/home/Prices'
import { Questions } from '#/components/home/Questions'
import { FinalCall } from '#/components/home/Start'
import { WorthIt } from '#/components/home/WorthIt'
import { orNull } from '#/lib/home-jobs'
import { getOpenGroups, getOpenJobs } from '#/lib/open-jobs.functions'
import { homeJsonLd, pageHead } from '#/lib/seo'
import { getSiteConfig } from '#/lib/site.functions'

const TITLE = 'Jobmigo: find jobs you fit and apply with a CV for each one'
const DESCRIPTION =
  'Jobmigo finds jobs that match your experience in Kenya, across Africa and remote, shows honestly how well you fit, and writes a CV and cover letter for each one from facts you confirmed. Free to try, no account needed. It does not guarantee interviews or jobs.'

export const Route = createFileRoute('/')({
  loader: async () => {
    // The page never waits long for the jobs, and works without them.
    const [site, list, groups] = await Promise.all([
      getSiteConfig(),
      orNull(getOpenJobs({ data: {} }), 2000),
      orNull(getOpenGroups(), 2000),
    ])
    return { ...site, list, groups: groups ?? [] }
  },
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
  const { contactEmail, list, groups } = Route.useLoaderData()
  return (
    <div id="top">
      <Nav />
      <main>
        <Hero />
        {list && list.jobs.length > 0 ? (
          <OpenNow list={list} groups={groups} />
        ) : null}
        <WorthIt />
        <Prices />
        <Questions />
        <FinalCall />
      </main>
      <Footer contactEmail={contactEmail} />
    </div>
  )
}
