// Cookieless usage events. The contract is docs/analytics-events.md (canonical copy: quran-web). Keep this file
// byte-identical in quran-web, quran-landing and quran-learn. Nothing here may store an identifier: the user agent
// only drops bots and picks a device and browser class, then is thrown away.
export type Site = 'read' | 'home' | 'learn'

// Minimal local shape so the module compiles without the Workers types (Nuxt).
interface AnalyticsEngineDataset {
  writeDataPoint(point: { indexes?: string[]; blobs?: string[]; doubles?: number[] }): void
}

const PRODUCTION_HOSTS = ['read.quran.in.th', 'quran.in.th']

const ALLOWED: Record<Site, ReadonlySet<string>> = {
  read: new Set(['pageview', 'audio', 'share', 'list_add', 'pwa_install', 'vitals', 'feature', 'session']),
  home: new Set(['pageview', 'feature', 'session']),
  learn: new Set(['pageview', 'lesson_complete', 'feature', 'session']),
}

const PATHS: Record<Site, ReadonlySet<string>> = {
  read: new Set(['/', '/:surah', '/:surah/:ayah', '/page/:page', '/reader/recent']),
  home: new Set(['/']),
  learn: new Set(['/learn', '/learn/qiraati', '/learn/qiraati/start', '/learn/qiraati/levelup', '/learn/qiraati/:book', '/learn/qiraati/:book/:lesson']),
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

// Events whose d1 must be on the list; every other event except feature and session carries no d1.
const D1: Record<string, RegExp> = {
  share: /^(image|link|text)$/,
  list_add: /^(bookmark|memorise)$/,
}

const MAX_BODY = 8192
const MAX_EVENTS = 20
const MAX_STR = 64
const MAX_JOURNEY = 12
const MAX_SECONDS = 24 * 60 * 60
const GAPS = ['new', '0', '1', '2-7', '8-30', '30+']
const VISIT_KEY = /^[a-z0-9]{8,32}$/
const BOT = /\b(bot|crawler|spider|slurp)\b|googlebot|bingbot|headless|lighthouse|facebookexternalhit|preview|curl|wget|python-requests|httpclient/i

const str = (v: unknown, max = MAX_STR) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const pick = (v: unknown, list: readonly string[]) => (typeof v === 'string' && list.includes(v) ? v : '')
const flag = (v: unknown) => (v === 1 || v === true ? 1 : 0)
const amount = (v: unknown, max: number) => {
  const n = Number(v)
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), max) : 0
}

function device(ua: string) {
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return 'tablet'
  return /Mobi|iPhone|iPod|Android/i.test(ua) ? 'mobile' : 'desktop'
}

function browser(ua: string) {
  if (/\bLine\//i.test(ua)) return 'line'
  if (/FBAN|FBAV|FB_IAB|FBIOS|Instagram/i.test(ua)) return 'facebook'
  if (/Edg(e|A|iOS)?\//.test(ua)) return 'edge'
  if (/SamsungBrowser/i.test(ua)) return 'samsung'
  if (/Firefox|FxiOS/i.test(ua)) return 'firefox'
  if (/Chrome|CriOS/i.test(ua)) return 'chrome'
  return /Safari/i.test(ua) ? 'safari' : 'other'
}

// Only the site's route templates are kept, so a real surah, book or lesson number can never be stored.
function template(site: Site, v: unknown) {
  const p = str(v).split(/[?#]/)[0]!
  return PATHS[site].has(p) ? p : '/:other'
}

function referrer(v: unknown) {
  const host = str(v).toLowerCase()
  if (!/^[a-z0-9.-]+$/.test(host) || host === 'quran.in.th' || host.endsWith('.quran.in.th')) return ''
  return host
}

// Reads at most MAX_BODY bytes, with or without a content-length; null when the body is larger or missing.
async function readBody(request: Request) {
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY || !request.body) return null
  const reader = request.body.getReader()
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY) {
      await reader.cancel().catch(() => {})
      return null
    }
    text += decoder.decode(value, { stream: true })
  }
  return text + decoder.decode()
}

export async function ingest(request: Request, env: { EVENTS?: AnalyticsEngineDataset }, site: Site): Promise<Response> {
  const done = new Response(null, { status: 204 })
  try {
    const ua = request.headers.get('user-agent') ?? ''
    const fetchSite = request.headers.get('sec-fetch-site')
    if (
      request.method !== 'POST' ||
      !env.EVENTS ||
      !PRODUCTION_HOSTS.includes(new URL(request.url).hostname) ||
      request.headers.get('dnt') === '1' ||
      request.headers.get('sec-gpc') === '1' ||
      (fetchSite && fetchSite !== 'same-origin') ||
      !ua ||
      BOT.test(ua)
    ) return done

    const body = await readBody(request)
    if (!body) return done
    const batch: unknown = JSON.parse(body)
    if (!Array.isArray(batch)) return done

    const country = str((request as { cf?: { country?: unknown } }).cf?.country, 2).toUpperCase()
    const kind = device(ua)
    const family = browser(ua)
    const screens = SCREENS[site]

    for (const raw of batch.slice(0, MAX_EVENTS)) {
      if (!raw || typeof raw !== 'object') continue
      const e = raw as Record<string, unknown>
      const name = str(e.e)
      if (!ALLOWED[site].has(name)) continue

      let d1 = str(e.d1)
      let d2 = ''
      let visit = ''
      let features = ''
      let journey = ''
      if (name === 'feature') {
        if (!FEATURES[site].test(d1)) continue
      } else if (name === 'session') {
        visit = str(e.k, 32)
        if (!VISIT_KEY.test(visit)) continue
        d1 = pick(e.d1, screens)
        if (!d1) continue
        d2 = pick(e.d2, screens)
        features = [...new Set(str(e.f, 512).split(',').filter((f) => FEATURES[site].test(f)))].sort().join(',')
        journey = str(e.j, 128).split('>').filter((s) => screens.includes(s)).slice(0, MAX_JOURNEY).join('>')
      } else if (D1[name]) {
        if (!D1[name]!.test(d1)) continue
      } else d1 = ''

      const utm = str(e.utm, 64).toLowerCase()
      const session = name === 'session'
      const blobs = [
        name,
        template(site, e.p),
        d1,
        d2,
        referrer(e.ref),
        /^[a-z_-]{1,32}$/.test(utm) ? utm : '',
        country,
        kind,
        pick(e.display, ['standalone', 'browser']),
        pick(e.lang, ['th', 'en']),
        name === 'pageview' ? pick(e.gap, GAPS) : '',
        family,
      ]
      const doubles = [
        1,
        flag(e.nd),
        flag(e.nw),
        flag(e.nm),
        amount(e.v, name === 'audio' ? MAX_SECONDS : 600000),
        amount(e.v2, 600000),
        amount(e.v3, 600000),
      ]
      if (session) {
        blobs.push(visit, features, journey)
        doubles.push(amount(e.en, MAX_SECONDS), amount(e.sc, 100000), amount(e.rev, 100000))
      }
      env.EVENTS.writeDataPoint({ indexes: [site], blobs, doubles })
    }
  } catch {
    // Malformed beacons are dropped silently; the response never says why.
  }
  return done
}
