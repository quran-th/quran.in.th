// Cookieless usage tracking. Contract: docs/analytics-events.md. Nothing here is an identifier: the visit key lives in
// sessionStorage only and the flags never leave the device.
const ENDPOINT = '/e'
const PATH = () => '/'
const SCREEN = () => 'home'

const key = (n: string) => `qa:home:${n}`
const read = (s: Storage, k: string) => { try { return s.getItem(k) } catch { return null } }
const write = (s: Storage, k: string, v: string) => { try { s.setItem(k, v) } catch {} }

const nav = navigator as Navigator & { globalPrivacyControl?: boolean; standalone?: boolean }
const off =
  nav.webdriver || nav.doNotTrack === '1' || nav.globalPrivacyControl ||
  ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)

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
  if (read(localStorage, key(name)) === value) return 0
  write(localStorage, key(name), value)
  return 1
}

interface Visit { k: string; t: number; f: string[]; j: string[]; en: number; sc: number; rev: number }
let visit: Visit
let last = Date.now()
let queue: Record<string, unknown>[] = []

const fresh = (): Visit => ({
  k: [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''),
  t: Date.now(), f: [], j: [], en: 0, sc: 0, rev: 0,
})
const load = () => {
  try {
    const v = JSON.parse(read(sessionStorage, key('visit')) ?? '') as Visit
    if (Date.now() - v.t < IDLE) return v
  } catch {}
  return fresh()
}
const save = () => {
  visit.t = Date.now()
  write(sessionStorage, key('visit'), JSON.stringify(visit))
}

function flush() {
  while (queue.length) {
    const body = JSON.stringify(queue.splice(0, 20))
    let sent = false
    try { sent = navigator.sendBeacon(ENDPOINT, body) } catch {}
    if (!sent) fetch(ENDPOINT, { method: 'POST', body, keepalive: true }).catch(() => {})
  }
}

export function track(e: string, fields: Record<string, unknown> = {}) {
  if (off) return
  queue.push({ e, p: PATH(), ...fields })
  if (queue.length >= 20) flush()
}

/** Marks a screen in the visit's journey. Repeats collapse. */
export function screen(name: string) {
  if (off || visit.j.at(-1) === name) return
  visit.sc++
  if (visit.j.length < 12) visit.j.push(name)
  save()
}

export function feature(name: string) {
  if (off) return
  if (!visit.f.includes(name)) visit.f.push(name)
  track('feature', { d1: name })
  save()
}

export function pageview() {
  if (off) return
  const day = today()
  const prev = read(localStorage, key('day'))
  const days = prev ? Math.round((Date.parse(day) - Date.parse(prev)) / 864e5) : -1
  const ext = document.referrer && new URL(document.referrer).hostname
  track('pageview', {
    ref: ext && !/(^|\.)quran\.in\.th$/.test(ext) ? ext : '',
    utm: new URLSearchParams(location.search).get('utm_source') ?? '',
    lang: document.documentElement.lang.slice(0, 2),
    display: matchMedia('(display-mode: standalone)').matches || nav.standalone ? 'standalone' : 'browser',
    nd: prev === day ? 0 : 1,
    nm: prev?.slice(0, 7) === day.slice(0, 7) ? 0 : 1,
    gap: days < 0 ? 'new' : days <= 1 ? String(days) : days <= 7 ? '2-7' : days <= 30 ? '8-30' : '30+',
  })
  write(localStorage, key('day'), day)
}

if (!off) {
  visit = load()
  const touch = () => { last = Date.now() }
  for (const t of ['scroll', 'pointerdown', 'keydown', 'touchstart']) addEventListener(t, touch, { capture: true, passive: true })
  setInterval(() => {
    if (document.visibilityState === 'visible' && Date.now() - last < 60e3) { visit.en++; visit.t = Date.now() }
  }, 1000)
  const hide = () => {
    if (!visit.j.length) return
    visit.rev++
    queue.push({ e: 'session', p: PATH(), k: visit.k, f: visit.f.join(','), j: visit.j.join('>'), d1: visit.j[0], d2: visit.j.at(-1), en: visit.en, sc: visit.sc, rev: visit.rev })
    save()
    flush()
  }
  addEventListener('pagehide', hide)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hide()
    else if (Date.now() - visit.t >= IDLE) {
      visit = fresh()
      screen(SCREEN())
    }
  })
}

if (!off) {
  screen('home')
  pageview()
  // Main links by where they go; the resume pill is "continue" whatever it points at.
  document.addEventListener('click', (ev) => {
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
  })
}
