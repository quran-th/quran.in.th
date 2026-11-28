import th from './th'
import en from './en'

export const LANGS = ['th', 'en'] as const
export type Lang = (typeof LANGS)[number]

export const SITE_URL = 'https://quran.in.th'
export const READER_URL = 'https://read.quran.in.th'
export const LISTEN_URL = 'https://listen.quran.in.th'
export const CONTRIBUTE_URL = 'https://contribute.quran.in.th'
export const GITHUB_ORG_URL = 'https://github.com/quran-th'
export const GITHUB_DATA_URL = 'https://github.com/quran-th/quran-database'
export const FACEBOOK_URL = 'https://www.facebook.com/quran.in.th'

const dictionaries = { th, en } satisfies Record<Lang, typeof th>

export function useT(lang: Lang) {
  return dictionaries[lang]
}

export function langUrl(lang: Lang) {
  return `/?lang=${lang}`
}
