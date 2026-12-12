import th from './th'
import en from './en'

export const LANGS = ['th', 'en'] as const
export type Lang = (typeof LANGS)[number]

export const SITE_URL = 'https://quran.in.th'
export const READER_URL = 'https://read.quran.in.th'
// Listening lives in the reader (reciter selectable); ?play starts recitation from Al-Fatihah.
export const LISTEN_URL = `${READER_URL}/1?play`
// Served by the quran-learn Worker, which has a route in front of this site.
export const LEARN_URL = `${SITE_URL}/learn`
export const CONTRIBUTE_URL = 'https://contribute.quran.in.th'
export const GITHUB_ORG_URL = 'https://github.com/quran-th'
export const GITHUB_DATA_URL = 'https://github.com/quran-th/quran-database'
export const FACEBOOK_URL = 'https://www.facebook.com/quran.in.th'

const dictionaries = { th, en } satisfies Record<Lang, typeof th>

export function useT(lang: Lang) {
  return dictionaries[lang]
}

// Thai is the site's language and lives at /; English has its own path, which Google handles more
// reliably than a ?lang= parameter.
export function langUrl(lang: Lang) {
  return lang === 'th' ? '/' : `/${lang}/`
}
