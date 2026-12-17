import es from './locales/es.js'
import fr from './locales/fr.js'
import en from './locales/en.js'
import pt from './locales/pt.js'
import it from './locales/it.js'
import zh from './locales/zh.js'
import ja from './locales/ja.js'
import ko from './locales/ko.js'
import ar from './locales/ar.js'
import hi from './locales/hi.js'

export const languages = {
  es: { name: 'Español', messages: es },
  fr: { name: 'Français', messages: fr },
  en: { name: 'English', messages: en },
  pt: { name: 'Português', messages: pt },
  it: { name: 'Italiano', messages: it },
  zh: { name: '简体中文', messages: zh },
  ja: { name: '日本語', messages: ja },
  ko: { name: '한국어', messages: ko },
  ar: { name: 'العربية', messages: ar },
  hi: { name: 'हिन्दी', messages: hi }
}

export function preferredLanguage(saved, browserLanguages, teacher) {
  if (Object.hasOwn(languages, saved)) return saved
  if (teacher) return 'fr'
  for (const tag of browserLanguages) {
    const code = tag.toLowerCase().split('-')[0]
    if (Object.hasOwn(languages, code)) return code
  }
  return 'fr'
}

export function releaseDate(timestamp) {
  const date = new Date(timestamp).toLocaleString('fr-FR', {dateStyle:'medium',timeStyle:'short'})
  return 'Publication prévue le ' + date
}
