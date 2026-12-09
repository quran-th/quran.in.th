import { ingest } from './analytics-ingest'

const LANGS = ['th', 'en'] as const
type Lang = (typeof LANGS)[number]

const LANG_COOKIE = 'lang'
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

// Precedence: explicit ?lang= > remembered choice > visitor country (TH → Thai, else English).
function resolveLang(request: Request, url: URL): { lang: Lang; explicit: boolean } {
  const param = url.searchParams.get('lang')
  if (isLang(param)) return { lang: param, explicit: true }
  const remembered = cookieLang(request)
  if (remembered) return { lang: remembered, explicit: false }
  const country = (request.cf as IncomingRequestCfProperties | undefined)?.country
  return { lang: country === 'TH' ? 'th' : 'en', explicit: false }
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

    // The per-language builds are an implementation detail; the public URL is /?lang=xx.
    const prefixed = url.pathname.match(/^\/(th|en)\/?$/)
    if (prefixed) {
      return Response.redirect(`${url.origin}/?lang=${prefixed[1]}`, 301)
    }

    if (url.pathname === '/') {
      const { lang, explicit } = resolveLang(request, url)
      // AI agents that ask for Markdown get a clean text version of the same page.
      const wantsMarkdown = /\btext\/markdown\b/.test(request.headers.get('accept') ?? '')
      const assetPath = wantsMarkdown ? `/${lang}/index.md` : `/${lang}/`
      const asset = await env.ASSETS.fetch(new Request(new URL(assetPath, url), request))
      const response = new Response(asset.body, asset)
      if (wantsMarkdown) response.headers.set('content-type', 'text/markdown; charset=utf-8')
      response.headers.set('content-language', lang)
      response.headers.set('cache-control', 'private, no-cache')
      response.headers.set('vary', 'accept, cookie')
      response.headers.set(
        'link',
        `</?lang=${lang}>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"; type="text/plain"`,
      )
      if (explicit) {
        response.headers.append(
          'set-cookie',
          `${LANG_COOKIE}=${lang}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`,
        )
      }
      return response
    }

    return env.ASSETS.fetch(request)
  },
} satisfies ExportedHandler<Env>
