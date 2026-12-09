// Cookieless usage events. The contract is docs/analytics-events.md (canonical copy: quran-web). Keep this file
// identical in every repo that has it. Nothing here may store an identifier: the UA only picks device and browser.
type Site = 'read' | 'home' | 'learn'

const ALLOWED: Record<Site, ReadonlySet<string>> = {
  read: new Set(['pageview', 'audio', 'share', 'list_add', 'pwa_install', 'sign_in', 'vitals', 'feature', 'session']),
  home: new Set(['pageview', 'feature', 'session']),
  learn: new Set(['pageview', 'lesson_complete', 'feature', 'session']),
}

const FEATURES: Record<Site, RegExp> = {
  read: /^(mode_(verse|mushaf|book)|page_translation|audio|reciter_change|translation_change|settings|font_change|theme_change|share|bookmark|memorise|library|hifz|search|surah_picker|juz_list|footnote|report|tour|install|sign_in|update)$/,
  home: /^cta_[a-z]{1,16}$/,
  learn: /^(lesson|drill|profile_switch|sign_in|placement)$/,
}

const SCREENS: Record<Site, readonly string[]> = {
  read: ['home', 'surah', 'ayah', 'page', 'library', 'settings', 'other'],
  home: ['home'],
  learn: ['learn', 'course', 'lesson', 'drill', 'account', 'other'],
}

// Events that carry a d1 are dropped when it is missing or off the list.
const D1: Record<string, RegExp> = {
  share: /^(image|link|text)$/,
  list_add: /^(bookmark|memorise)$/,
}

const MAX_BODY = 8192
const MAX_EVENTS = 20
const MAX_STR = 64
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|pingdom|uptime|monitor|facebookexternalhit|preview|curl\/|wget|python|node-fetch|axios|go-http|java\/|okhttp|httpclient/i

const str = (v: unknown, max = MAX_STR) => (typeof v === 'string' ? v.slice(0, max) : '')
const pick = (v: unknown, list: readonly string[]) => (typeof v === 'string' && list.includes(v) ? v : '')
const bit = (v: unknown) => (v === 1 ? 1 : 0)
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(Math.max(v, 0), 1e7) : 0)

function device(ua: string) {
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet'
  return /Mobi|iPhone|iPod|Android/i.test(ua) ? 'mobile' : 'desktop'
}

function browser(ua: string) {
  if (/\bLine\//i.test(ua)) return 'line'
  if (/FBAN|FBAV|FB_IAB|Instagram/i.test(ua)) return 'facebook'
  if (/SamsungBrowser/i.test(ua)) return 'samsung'
  if (/Edg(e|A|iOS)?\//.test(ua)) return 'edge'
  if (/Firefox|FxiOS/.test(ua)) return 'firefox'
  if (/OPR\/|Opera/.test(ua)) return 'other'
  if (/Chrome|CriOS/.test(ua)) return 'chrome'
  return /Safari/.test(ua) ? 'safari' : 'other'
}

// Route templates only: a digit means a real surah, page, book or lesson number leaked in, so the path is blanked.
function path(v: unknown) {
  const p = str(v).split(/[?#]/)[0]!
  return /^\/[a-z:/_-]*$/i.test(p) ? p : ''
}

export async function ingest(request: Request, env: { EVENTS?: AnalyticsEngineDataset }, site: Site): Promise<Response> {
  const done = new Response(null, { status: 204 })
  try {
    const url = new URL(request.url)
    const ua = request.headers.get('user-agent') ?? ''
    if (
      request.method !== 'POST' ||
      !env.EVENTS ||
      ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ||
      request.headers.get('dnt') === '1' ||
      request.headers.get('sec-gpc') === '1' ||
      !ua ||
      BOT.test(ua) ||
      Number(request.headers.get('content-length') ?? 0) > MAX_BODY
    ) return done

    const text = await request.text()
    if (new TextEncoder().encode(text).length > MAX_BODY) return done
    const batch: unknown = JSON.parse(text)
    if (!Array.isArray(batch)) return done

    const country = str((request.cf as IncomingRequestCfProperties | undefined)?.country, 2)
    const kind = device(ua)
    const family = browser(ua)

    for (const raw of batch.slice(0, MAX_EVENTS)) {
      if (!raw || typeof raw !== 'object') continue
      const e = raw as Record<string, unknown>
      const name = str(e.e)
      if (!ALLOWED[site].has(name)) continue
      const check = D1[name]
      let d1 = str(e.d1)
      let d2 = ''
      let features = ''
      let journey = ''
      let visit = ''
      if (name === 'feature') {
        if (!FEATURES[site].test(d1)) continue
      } else if (name === 'session') {
        visit = str(e.k, 32)
        if (!/^[a-z0-9]+$/.test(visit)) continue
        const screens = SCREENS[site]
        d1 = pick(e.d1, screens)
        d2 = pick(e.d2, screens)
        features = [...new Set(str(e.f, 512).split(','))].filter((f) => FEATURES[site].test(f)).sort().join(',')
        const steps = str(e.j, 128).split('>')
        journey = steps.length <= 12 && steps.every((s) => screens.includes(s)) ? steps.join('>') : ''
      } else if (check) {
        if (!check.test(d1)) continue
      } else d1 = ''
      const ref = str(e.ref).toLowerCase()
      const utm = str(e.utm, 32).toLowerCase()
      const session = name === 'session'
      env.EVENTS.writeDataPoint({
        indexes: [site],
        blobs: [
          name,
          path(e.p),
          d1,
          d2,
          /^[a-z0-9.-]+$/.test(ref) ? ref : '',
          /^[a-z0-9_.-]*$/.test(utm) ? utm : '',
          country,
          kind,
          pick(e.display, ['standalone', 'browser']),
          pick(e.lang, ['th', 'en']),
          name === 'pageview' ? pick(e.gap, ['new', '0', '1', '2-7', '8-30', '30+']) : '',
          family,
          visit,
          features,
          journey,
        ],
        doubles: [1, bit(e.nd), bit(e.nw), bit(e.nm), num(e.v), num(e.v2), num(e.v3), session ? num(e.en) : 0, session ? num(e.sc) : 0, session ? num(e.rev) : 0],
      })
    }
  } catch {
    // Malformed beacons are dropped silently; the response never says why.
  }
  return done
}
