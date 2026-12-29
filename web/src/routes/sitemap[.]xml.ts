import { createFileRoute } from '@tanstack/react-router'
import { catalogueUrls } from '#/lib/open-jobs'
import type { CatalogueSitemap } from '#/lib/open-jobs'
import { serverPublicUrl, sitemapXml } from '#/lib/seo'

/** The open-job pages, or none if the engine cannot be read: the rest still lists. */
async function jobPages(publicUrl: string) {
  try {
    const { readCatalogue } = await import('#/server/engine/client')
    const map = await readCatalogue<CatalogueSitemap>('/catalogue/sitemap')
    return catalogueUrls(publicUrl, map)
  } catch {
    return []
  }
}

export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: async () => {
        const publicUrl = serverPublicUrl()
        return new Response(sitemapXml(publicUrl, await jobPages(publicUrl)), {
          headers: {
            'content-type': 'application/xml; charset=utf-8',
            'cache-control': 'public, max-age=3600',
          },
        })
      },
    },
  },
})
