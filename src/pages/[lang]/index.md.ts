import type { APIRoute } from 'astro'
import {
  FACEBOOK_URL,
  GITHUB_DATA_URL,
  LANGS,
  LEARN_URL,
  LISTEN_URL,
  READER_URL,
  SITE_URL,
  langUrl,
  useT,
  type Lang,
} from '../../i18n'
import { juzStartPages, surahs } from '../../data/surahs'

export function getStaticPaths() {
  return LANGS.map((lang) => ({ params: { lang } }))
}

export const GET: APIRoute = ({ params }) => {
  const lang = params.lang as Lang
  const t = useT(lang)
  const th = lang === 'th'

  const surahLines = surahs.map((s) => {
    const name = th ? s.nameTh : s.nameEn
    const place = s.revelation === 'makki' ? t.toc.makki : t.toc.madani
    return `${s.number}. [${name} — ${s.nameAr}](${READER_URL}/${s.number}) · ${place} · ${s.ayahs} ${t.toc.ayahs}`
  })
  const juzLines = juzStartPages.map(
    (page, i) => `- [${t.toc.juz} ${i + 1}](${READER_URL}/page/${page}) — ${t.toc.juzStarts} ${page}`,
  )

  const body = `# ${t.meta.title}

> ${t.meta.description}

- ${th ? 'อ่าน' : 'Read'}: ${READER_URL}
- ${t.footer.listen}: ${LISTEN_URL}
- ${t.contribute.data.cta}: ${GITHUB_DATA_URL}
- ${t.contribute.volunteer.cta}: ${FACEBOOK_URL}
- ${t.switchLang.label}: ${SITE_URL}${langUrl(t.switchLang.lang as Lang)}

## ${t.modes.lead}

${t.modes.sub}

- [${t.modes.buttons.verse}](${READER_URL}/1)
- [${t.modes.buttons.mushaf}](${READER_URL}/page/1)
- [${t.modes.buttons.book}](${READER_URL}/page/1)

## ${t.learn.heading.join(' ')}

- [${t.learn.eyebrow}](${LEARN_URL})

## ${t.hub.heading.join(' ')}

${t.hub.body}

${t.hub.features.map((f) => `- **${f.title}** — ${f.q} ${f.where}`).join('\n')}

## ${t.toc.heading}

${t.toc.body}

${surahLines.join('\n')}

### ${t.toc.tabs.juz}

${juzLines.join('\n')}

## ${t.contribute.heading}

${t.contribute.body.join(' ')}

### ${t.contribute.data.title.join(' ')}

${t.contribute.data.body}

${t.contribute.data.tags.map((tag) => `- ${tag}`).join('\n')}

### ${t.contribute.volunteer.title.join(' ')}

${t.contribute.volunteer.body}

---

${th ? 'แหล่งที่มา' : 'Source'}: quran.in.th (${t.meta.orgName}) — ${SITE_URL}${langUrl(lang)}
`
  return new Response(body, { headers: { 'content-type': 'text/markdown; charset=utf-8' } })
}
