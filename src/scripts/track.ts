// Cookieless usage tracking. Contract: docs/analytics-events.md. Nothing here is an identifier: the visit key lives in
// sessionStorage only and the flags never leave the device. Nothing in this file may throw into the page: pages import
// it, and blocked site data makes touching storage throw.
const ENDPOINT = '/e'
const PATH = () => '/'
const SCREEN = () => 'home'

const key = (n: string) => `qa:home:${n}`
const store = (s: 'localStorage' | 'sessionStorage') => { try { return window[s] } catch { return null } }
const read = (s: 'localStorage' | 'sessionStorage', k: string) => { try { return store(s)?.getItem(k) ?? null } catch { return null } }
const write = (s: 'localStorage' | 'sessionStorage', k: string, v: string) => { try { store(s)?.setItem(k, v) } catch {} }
const safe = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => { try { fn(...a) } catch {} }

const nav = navigator as Navigator & { globalPrivacyControl?: boolean; standalone?: boolean }
const off = (() => {
  try {
    return !!(
      nav.webdriver || nav.doNotTrack === '1' || nav.globalPrivacyControl ||
      ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    )
  } catch { return true }
})()

const IDLE = 30 * 60e3
const pad = (n: number) => String(n).padStart(2, '0')
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }

export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7))
  const week = Math.ceil(((+t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7)
  return `${t.getUTCFullYear()}-${pad(week)}`
}

/** 1 the first time `value` is seen under this flag key on this device, else 0. */
export function firstSince(name: string, value: string) {
  if (off || read('localStorage', key(name)) === value) return 0
  write('localStorage', key(name), value)
  return 1
}

interface Visit { k: string; t: number; f: string[]; j: string[]; en: number; sc: number; rev: number; closed: boolean }
let visit: Visit
let last = 0
let sentSig = ''
let queue: Record<string, unknown>[] = []

const fresh = (): Visit => ({
  k: [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''),
  t: Date.now(), f: [], j: [], en: 0, sc: 0, rev: 0, closed: false,
})
// A stored visit that was not closed by pagehide belongs to another live tab (duplicated or opened from it), so it is not adopted.
const load = () => {
  try {
    const v = JSON.parse(read('sessionStorage', key('visit')) ?? '') as Visit
    if (v.closed === true && Date.now() - v.t < IDLE) return { ...v, closed: false }
  } catch {}
  return fresh()
}
const save = () => {
  visit.t = Date.now()
  write('sessionStorage', key('visit'), JSON.stringify(visit))
}

function flush() {
  while (queue.length) {
    // One event per request: Analytics Engine samples the data points of a single invocation, so batches lose rows
    const body = JSON.stringify(queue.splice(0, 1))
    let sent = false
    try { sent = navigator.sendBeacon(ENDPOINT, body) } catch {}
    if (!sent) fetch(ENDPOINT, { method: 'POST', body, keepalive: true }).catch(() => {})
  }
}

const common = () => ({
  lang: document.documentElement.lang.slice(0, 2),
  display: matchMedia('(display-mode: standalone)').matches || nav.standalone ? 'standalone' : 'browser',
})

const enqueue = (e: string, fields: Record<string, unknown>) => {
  queue.push({ e, p: PATH(), ...common(), ...fields })
  if (queue.length >= 20) flush()
}

/** Queues the visit's summary when something changed since the last one sent. */
function sendSession() {
  if (!visit.j.length) return
  const sig = [visit.k, visit.f.join(','), visit.j.join('>'), visit.en, visit.sc].join('|')
  if (sig === sentSig) return
  sentSig = sig
  visit.rev++
  enqueue('session', { k: visit.k, f: visit.f.join(','), j: visit.j.join('>'), d1: visit.j[0], d2: visit.j.at(-1), en: visit.en, sc: visit.sc, rev: visit.rev })
  save()
}

const hide = () => { sendSession(); flush() }

export const track = safe((e: string, fields: Record<string, unknown> = {}) => {
  if (off) return
  enqueue(e, fields)
})

/** Marks a screen in the visit's journey. Repeats collapse. */
export const screen = safe((name: string) => {
  if (off || visit.j.at(-1) === name) return
  visit.sc++
  if (visit.j.length < 12) visit.j.push(name)
  save()
})

export const feature = safe((name: string) => {
  if (off) return
  if (!visit.f.includes(name)) visit.f.push(name)
  enqueue('feature', { d1: name })
  save()
})

let countedDay = ''

/** `resumed` is a return to an open tab: the referrer and utm belong to the load, so they are not sent again. */
export const pageview = safe((resumed = false) => {
  if (off) return
  const day = today()
  const prev = read('localStorage', key('day'))
  const days = prev ? Math.round((Date.parse(day) - Date.parse(prev)) / 864e5) : 0
  let ext = ''
  try { ext = resumed || !document.referrer ? '' : new URL(document.referrer).hostname } catch {}
  enqueue('pageview', {
    ref: ext && !/(^|\.)quran\.in\.th$/.test(ext) ? ext : '',
    utm: resumed ? '' : new URLSearchParams(location.search).get('utm_source') ?? '',
    nd: prev === day ? 0 : 1,
    nm: prev?.slice(0, 7) === day.slice(0, 7) ? 0 : 1,
    gap: !prev ? 'new' : days <= 0 ? '0' : days <= 1 ? '1' : days <= 7 ? '2-7' : days <= 30 ? '8-30' : '30+',
  })
  write('localStorage', key('day'), day)
  countedDay = day
})

/** Back in an open tab or restored from the back/forward cache: count a new visit or a new day. */
const resume = () => {
  visit.closed = false
  const idle = Date.now() - visit.t >= IDLE
  if (idle) {
    hide()
    visit = fresh()
    screen(SCREEN())
  }
  if (idle || read('localStorage', key('day')) !== today()) pageview(true)
  countedDay = today()
  save()
}

if (!off) {
  try {
    visit = load()
    save()
    const touch = safe(() => {
      const now = Date.now()
      // Scroll fires every frame; engagement only needs one-second resolution
      if (now - last < 1000) return
      if (now - visit.t >= IDLE || today() !== countedDay) resume()
      last = now
    })
    for (const t of ['scroll', 'pointerdown', 'keydown', 'touchstart']) addEventListener(t, touch, { capture: true, passive: true })
    setInterval(safe(() => {
      if (document.visibilityState === 'visible' && Date.now() - last < 60e3) { visit.en++; visit.t = Date.now() }
    }), 1000)
    addEventListener('pagehide', safe(() => {
      hide()
      visit.closed = true
      save()
    }))
    addEventListener('pageshow', safe((e: PageTransitionEvent) => { if (e.persisted) resume() }))
    document.addEventListener('visibilitychange', safe(() => {
      if (document.visibilityState === 'hidden') hide()
      else resume()
    }))

    screen('home')
    pageview()
    // Main links by where they go; the resume pill is "continue" whatever it points at.
    document.addEventListener('click', safe((ev: MouseEvent) => {
      const a = (ev.target as Element).closest?.('a')
      if (!a) return
      let name = ''
      if (a.hasAttribute('data-resume-pill')) name = 'continue'
      else {
        const u = new URL(a.href, location.href)
        if (u.hostname === 'read.quran.in.th') name = u.search.includes('play') ? 'listen' : 'read'
        else if (u.pathname.startsWith('/learn') && /(^|\.)quran\.in\.th$/.test(u.hostname)) name = 'learn'
        else if (u.hostname === 'contribute.quran.in.th') name = 'contribute'
        else if (u.hostname === 'github.com') name = 'github'
        else if (u.hostname.endsWith('facebook.com')) name = 'facebook'
      }
      if (name) feature(`cta_${name}`)
    }))
  } catch {}
}
