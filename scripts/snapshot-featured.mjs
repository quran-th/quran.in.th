// Snapshots the Thai translation (source 3, King Fahd Complex with footnotes) of each ayah listed in
// src/data/featured-refs.json into src/data/featured.json. The landing renders this file at build time
// instead of fetching live, because the live translation is still being proofread.
// Entries already in featured.json are kept as they are, so hand edits survive; delete an entry to refetch it.
// Every newly added ayah is checked three ways before it ships:
//   1. against the same King Fahd Thai on quran.com (translation 51): any wording difference is printed;
//   2. beside Sahih International, to spot meaning the Thai leaves out (quran.com shares the same digital source,
//      so a gap present in both only shows up here);
//   3. footnote markers (*n*) against the notes.
// Settle anything flagged against the printed King Fahd edition, then fix featured.json by hand.
//   node scripts/snapshot-featured.mjs                 snapshot what featured-refs.json lists
//   node scripts/snapshot-featured.mjs --preview 50:2-4  run the checks on candidates, save nothing
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const API = 'https://api.quran.in.th'
const SOURCE = 3
const SAHIH = (key) => `https://api.alquran.cloud/v1/ayah/${key}/en.sahih`
const QURAN_COM_TH = (key) => `https://api.quran.com/api/v4/quran/translations/51?verse_key=${key}`
const squash = (s) => s.replace(/\(\*\d+\*\)|<sup[^>]*>.*?<\/sup>|<[^>]+>/g, '').replace(/\s+/g, '')
// The first and last place two texts differ, with a little context: enough to find the spot in print.
const diffAt = (a, b) => {
  let i = 0
  while (i < a.length && a[i] === b[i]) i++
  let j = 0
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++
  const ctx = (s, end) => s.slice(Math.max(0, i - 8), end + 8)
  return `ours …${ctx(a, a.length - j)}…\n      qc   …${ctx(b, b.length - j)}…`
}
const refsPath = new URL('../src/data/featured-refs.json', import.meta.url)
const outPath = new URL('../src/data/featured.json', import.meta.url)

const previewAt = process.argv.indexOf('--preview')
const preview = previewAt !== -1
const refs = preview ? process.argv.slice(previewAt + 1) : JSON.parse(readFileSync(refsPath, 'utf8'))
if (preview && !refs.length) throw new Error('Usage: --preview 50:2-4 [more refs]')
const existing = existsSync(outPath) ? JSON.parse(readFileSync(outPath, 'utf8')) : []
const byRef = new Map(existing.map((e) => [e.ref, e]))
const clean = (s) => s.replace(/\s+/g, ' ').trim()

const out = []
for (const ref of refs) {
  if (!preview && byRef.has(ref)) {
    out.push(byRef.get(ref))
    continue
  }
  const m = ref.match(/^(\d{1,3}):(\d{1,3})(?:-(\d{1,3}))?$/)
  if (!m) throw new Error(`Bad ref: ${ref}`)
  const surah = Number(m[1]), from = Number(m[2]), to = Number(m[3] ?? m[2])
  const res = await fetch(`${API}/surahs/${surah}?sourceId=${SOURCE}&offset=${from - 1}&limit=${to - from + 1}`)
  if (!res.ok) throw new Error(`${res.status} for ${ref}`)
  const verses = (await res.json()).data.verses.filter((v) => v.verseNumber >= from && v.verseNumber <= to)
  if (verses.length !== to - from + 1) throw new Error(`Missing ayahs for ${ref}`)
  for (const v of verses) {
    const key = `${surah}:${v.verseNumber}`
    const en = (await (await fetch(SAHIH(key))).json()).data.text
    const qc = (await (await fetch(QURAN_COM_TH(key))).json()).translations[0].text
    const marks = new Set([...v.translation.matchAll(/\(\*(\d+)\*\)/g)].map((x) => Number(x[1])))
    const notes = new Set((v.footnotes ?? []).map((f) => f.number))
    const mismatch = [...marks].some((n) => !notes.has(n)) || [...notes].some((n) => !marks.has(n))
    console.log(`\n${key}\n  TH  ${clean(v.translation)}`)
    const ours = squash(v.translation), theirs = squash(qc)
    console.log(ours === theirs ? '  qc  same as quran.com' : `  qc  differs from quran.com:\n      ${diffAt(ours, theirs)}`)
    console.log(`  EN  ${en}`)
    if (mismatch) console.log(`  !!  footnote markers ${[...marks]} do not match notes ${[...notes]}`)
  }
  out.push({
    ref,
    ayahs: verses.map((v) => ({
      n: v.verseNumber,
      // Footnote markers stay inline as (*n*), matching notes[].n.
      text: clean(v.translation).replace(/\s*\(\*(\d+)\*\)/g, '(*$1*)'),
      notes: (v.footnotes ?? []).map((f) => ({ n: f.number, text: clean(f.text) })),
    })),
  })
  if (!preview) console.log(`added ${ref}`)
}
if (preview) {
  // Footnotes are shown too, since they often carry the context a reader needs.
  for (const e of out) for (const a of e.ayahs) for (const n of a.notes) console.log(`  note ${e.ref.split(':')[0]}:${a.n} (*${n.n}*) ${n.text}`)
} else writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n')
