// The words of `messages/`, which the server puts in every page's props: see front.blood.
export type Values = Record<string, string | number>

// translate(.., 'pages.notes.count', { count: 2 }). With a `count`, the plural form of it.
export function translate(locale: string, words: Record<string, string>, key: string, values: Values = {}): string {
  let text: string | undefined = words[key]
  if (typeof values.count === 'number') {
    const form = values.count === 0 && `${key}#zero` in words ? 'zero' : new Intl.PluralRules(locale).select(values.count)
    text = words[`${key}#${form}`] ?? words[`${key}#other`] ?? text
  }
  if (text === undefined && import.meta.env.DEV) console.warn(`i18n: no message \`${key}\``)
  return (text ?? key).replace(/\{\{|\}\}|\{(\w+)\}/g, (found, name) => {
    if (!name) return found[0]
    const value = values[name]
    if (value === undefined) return found
    return typeof value === 'number' ? value.toLocaleString(locale) : value
  })
}

export type Language = { locale: string; name: string }

// The attributes of <html> for a language: Arabic is written from right to left.
export function setLanguage(locale: string) {
  // The server wrote it itself, when it is the one that draws.
  if (typeof document === 'undefined') return
  document.documentElement.lang = locale
  document.documentElement.dir = locale.split('-')[0] === 'ar' ? 'rtl' : 'ltr'
}

// A moment in milliseconds, as a date or a date and a time. `here` is false until the browser has the
// page: the server does not know the reader's time zone, so it writes UTC and the browser its own.
export function when(ms: number, locale: string, time: boolean, here: boolean): string {
  const zone = here ? undefined : 'UTC'
  return time ? new Date(ms).toLocaleString(locale, { timeZone: zone }) : new Date(ms).toLocaleDateString(locale, { timeZone: zone })
}
