import { execSync } from 'node:child_process'
import type { APIRoute } from 'astro'
import { LANGS, SITE_URL, langUrl } from '../i18n'

// The day the home page's content last changed, from git; omitted rather than guessed when git can't say,
// because a lastmod that moves on every build teaches Google to ignore it.
function contentLastmod(): string | null {
  try {
    const day = execSync('git log -1 --format=%cs -- src public', { encoding: 'utf8' }).trim()
    return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null
  } catch {
    return null
  }
}

export const GET: APIRoute = () => {
  const lastmod = contentLastmod()
  const alternates = [
    ...LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${SITE_URL}${langUrl(l)}"/>`),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE_URL}${langUrl('th')}"/>`,
  ].join('\n')

  const urls = LANGS.map(
    (l) => `  <url>
    <loc>${SITE_URL}${langUrl(l)}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}
${alternates}
  </url>`,
  ).join('\n')
  const privacy = `  <url>
    <loc>${SITE_URL}/privacy/</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ''}
  </url>`

  const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${urls}
${privacy}
</urlset>
`
  return new Response(body, { headers: { 'content-type': 'application/xml; charset=utf-8' } })
}
