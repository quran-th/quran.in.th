import type { APIRoute } from 'astro'
import { LANGS, SITE_URL, langUrl } from '../i18n'

const xmlEscape = (s: string) => s.replace(/&/g, '&amp;')

export const GET: APIRoute = () => {
  const lastmod = new Date().toISOString().slice(0, 10)
  const alternates = [
    ...LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${xmlEscape(SITE_URL + langUrl(l))}"/>`),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}/"/>`,
  ].join('\n')

  const urls = LANGS.map(
    (l) => `  <url>
    <loc>${xmlEscape(SITE_URL + langUrl(l))}</loc>
    <lastmod>${lastmod}</lastmod>
${alternates}
  </url>`,
  ).join('\n')

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
</urlset>
`
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8' } })
}
