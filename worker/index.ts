import { ingest } from './analytics-ingest'

const LANGS = ['th', 'en'] as const
type Lang = (typeof LANGS)[number]

const LISTEN_ORIGIN = 'https://listen.quran.in.th'

interface Env {
  ASSETS: Fetcher
  EVENTS: AnalyticsEngineDataset
}

function isLang(value: string | null | undefined): value is Lang {
  return !!value && (LANGS as readonly string[]).includes(value)
}

function cookieLang(request: Request): Lang | null {
  const match = request.headers.get('cookie')?.match(/(?:^|;\s*)lang=([a-z]{2})/)
  return isLang(match?.[1]) ? match[1] : null
}

/** The public URL of each language: Thai is the canonical home page, English has its own path. */
function langPath(lang: Lang) {
  return lang === 'th' ? '/' : `/${lang}/`
}

async function serveHome(request: Request, env: Env, url: URL, lang: Lang): Promise<Response> {
  // AI agents that ask for Markdown get a clean text version of the same page.
  const wantsMarkdown = /\btext\/markdown\b/.test(request.headers.get('accept') ?? '')
  const assetPath = wantsMarkdown ? `/${lang}/index.md` : `/${lang}/`
  const asset = await env.ASSETS.fetch(new Request(new URL(assetPath, url), request))
  const response = new Response(asset.body, asset)
  if (wantsMarkdown) response.headers.set('content-type', 'text/markdown; charset=utf-8')
  // The .md file is noindex on its own URL; this URL is the indexable home page.
  response.headers.delete('x-robots-tag')
  response.headers.set('content-language', lang)
  response.headers.set('cache-control', 'private, no-cache')
  response.headers.set('vary', 'accept, cookie')
  response.headers.set(
    'link',
    `</${lang}/index.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"; type="text/plain"`,
  )
  return response
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)

    // Must come before the /api/ redirect below.
    if (url.pathname === '/e') return ingest(request, env, 'home')

    // quran.in.th used to be the audio site; its API moved to listen.quran.in.th.
    if (url.pathname.startsWith('/api/')) {
      return Response.redirect(`${LISTEN_ORIGIN}${url.pathname}${url.search}`, 301)
    }

    // Old URLs (/?lang=xx, /th, /en) move permanently to the one URL per language.
    const param = url.searchParams.get('lang')
    if (url.pathname === '/' && param !== null) {
      const target = new URL(isLang(param) ? langPath(param) : '/', url)
      url.searchParams.delete('lang')
      target.search = url.search
      // no-store: a cached 301 would skip the Worker next time, so the cookie below would not be set again.
      const response = new Response(null, {
        status: 301,
        headers: { location: target.toString(), 'cache-control': 'no-store' },
      })
      // An explicit ?lang= has always been remembered; without the cookie, an old /?lang=th link would bounce an English reader.
      if (isLang(param)) response.headers.append('set-cookie', `lang=${param}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`)
      return response
    }
    if (/^\/th\/?$/.test(url.pathname) || url.pathname === '/en') {
      return Response.redirect(`${url.origin}${langPath(url.pathname.startsWith('/th') ? 'th' : 'en')}${url.search}`, 301)
    }

    if (url.pathname === '/en/') return serveHome(request, env, url, 'en')

    if (url.pathname === '/') {
      // / is always Thai, so crawlers (which carry no cookie) see the canonical Thai page. Only a reader
      // who picked English on the language switch is sent on; 302 so the choice can change later.
      const remembered = cookieLang(request)
      if (remembered && remembered !== 'th') {
        const target = new URL(langPath(remembered), url)
        target.search = url.search
        return new Response(null, {
          status: 302,
          headers: { location: target.toString(), 'cache-control': 'private, no-cache', vary: 'cookie' },
        })
      }
      return serveHome(request, env, url, 'th')
    }

    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
