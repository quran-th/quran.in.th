import type { APIRoute } from 'astro'
import { LEARN_URL, SITE_URL } from '../i18n'

// One sitemap to submit for the whole host: the home page here, and the lessons from the quran-learn
// Worker, which owns /learn and lists its own pages.
export const GET: APIRoute = () => {
  const body = `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <sitemap><loc>${SITE_URL}/sitemap-home.xml</loc></sitemap>
  <sitemap><loc>${LEARN_URL}/sitemap.xml</loc></sitemap>
</sitemapindex>
`
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8' } })
}
